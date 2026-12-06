#include "vita_net.h"
#include <psp2/net/net.h>
#include <psp2/net/netctl.h>
#include <psp2/sysmodule.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

static uint8_t g_net_mem[128 * 1024];
static bool    g_net_initialized = false;

bool vita_net_connect(VitaNetClient *net, const char *host, uint16_t port, const char *room_code) {
    memset(net, 0, sizeof(VitaNetClient));
    net->sock_fd = -1;
    strncpy(net->room_code, room_code, sizeof(net->room_code) - 1);

    if (!g_net_initialized) {
        sceSysmoduleLoadModule(SCE_SYSMODULE_NET);
        SceNetInitParam param = { .memory = g_net_mem, .size = sizeof(g_net_mem), .flags = 0 };
        sceNetInit(&param);
        sceNetCtlInit();
        g_net_initialized = true;
    }

    net->sock_fd = sceNetSocket("SierraCrossPlay", SCE_NET_AF_INET, SCE_NET_SOCK_STREAM, 0);
    if (net->sock_fd < 0) return false;

    // En producción: resolver DNS con sceNetResolverStartNtoa y enviar HTTP Upgrade a /ws
    SceNetSockaddrIn addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_len = sizeof(addr);
    addr.sin_family = SCE_NET_AF_INET;
    addr.sin_port = sceNetHtons(port);
    sceNetInetPton(SCE_NET_AF_INET, host, &addr.sin_addr);

    if (sceNetConnect(net->sock_fd, (SceNetSockaddr *)&addr, sizeof(addr)) < 0) {
        sceNetSocketClose(net->sock_fd);
        net->sock_fd = -1;
        return false;
    }

    int nonblock = 1;
    sceNetSetsockopt(net->sock_fd, SCE_NET_SOL_SOCKET, SCE_NET_SO_NBIO, &nonblock, sizeof(nonblock));

    // Handshake WebSocket hacia /ws del servidor Node/Express compartido con la Web
    char req[512];
    snprintf(req, sizeof(req),
             "GET /ws HTTP/1.1\r\n"
             "Host: %s:%u\r\n"
             "Upgrade: websocket\r\n"
             "Connection: Upgrade\r\n"
             "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
             "Sec-WebSocket-Version: 13\r\n\r\n",
             host, port);
    sceNetSend(net->sock_fd, req, strlen(req), 0);

    net->connected = true;
    return true;
}

static void ws_send_text_masked(int fd, const char *json) {
    size_t len = strlen(json);
    if (len == 0 || len > 384 || fd < 0) return;
    uint8_t frame[400];
    size_t hdr = 0;
    frame[hdr++] = 0x81; // FIN + Text frame
    if (len <= 125) {
        frame[hdr++] = 0x80 | (uint8_t)len;
    } else {
        frame[hdr++] = 0x80 | 126;
        frame[hdr++] = (uint8_t)((len >> 8) & 0xFF);
        frame[hdr++] = (uint8_t)(len & 0xFF);
    }
    uint8_t mask[4] = { 0x12, 0x34, 0x56, 0x78 };
    memcpy(&frame[hdr], mask, 4);
    hdr += 4;
    for (size_t i = 0; i < len; ++i) {
        frame[hdr + i] = (uint8_t)json[i] ^ mask[i & 3];
    }
    sceNetSend(fd, frame, hdr + len, 0);
}

void vita_net_send_move(VitaNetClient *net, const float pos[3], float yaw, bool flashlight_on,
                        float cold_bar, uint16_t timber_count, uint8_t garments_count) {
    if (!net->connected) return;
    char msg[224];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"player:move\",\"x\":%.2f,\"y\":%.2f,\"z\":%.2f,\"yaw\":%.2f,"
             "\"flashlightOn\":%s,\"coldBar\":%.1f,\"timber\":%u,\"garmentsCount\":%u}",
             pos[0], pos[1], pos[2], yaw, flashlight_on ? "true" : "false",
             cold_bar, (unsigned)timber_count, (unsigned)garments_count);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_build(VitaNetClient *net, const char *kind, const float pos[3], float yaw) {
    if (!net->connected) return;
    char msg[128];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"structure:build\",\"kind\":\"%s\",\"x\":%.2f,\"y\":%.2f,\"z\":%.2f,\"yaw\":%.2f}",
             kind, pos[0], pos[1], pos[2], yaw);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_remodel(VitaNetClient *net, const char *building_id) {
    if (!net->connected || !building_id) return;
    char msg[128];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"building:remodel\",\"buildingId\":\"%.48s\"}",
             building_id);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_chat(VitaNetClient *net, const char *author, const char *text) {
    if (!net->connected || !text || !text[0]) return;
    char msg[320];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"chat:send\",\"author\":\"%.20s\",\"text\":\"%.200s\"}",
             author ? author : "PS Vita", text);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_poll(VitaNetClient *net) {
    if (!net->connected) return;
    uint8_t buf[512];
    int n = sceNetRecv(net->sock_fd, buf, sizeof(buf) - 1, 0);
    if (n > 0) {
        buf[n] = '\0';
        // Aquí se parsean room:init, player:moved, structure:built, building:remodeled y chat:message
    }
}

void vita_net_disconnect(VitaNetClient *net) {
    if (net && net->sock_fd >= 0) {
        sceNetSocketClose(net->sock_fd);
        net->sock_fd = -1;
    }
    if (net) net->connected = false;
    if (g_net_initialized) {
        sceNetCtlTerm();
        sceNetTerm();
        g_net_initialized = false;
    }
}
