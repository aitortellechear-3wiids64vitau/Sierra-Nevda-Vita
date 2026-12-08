#include "vita_net.h"
#include <psp2/io/fcntl.h>
#include <psp2/net/net.h>
#include <psp2/net/netctl.h>
#include <psp2/sysmodule.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint8_t g_net_mem[128 * 1024];
static bool    g_net_initialized = false;

static void ws_send_text_masked(int fd, const char *json) {
    size_t len = strlen(json);
    if (len == 0 || len > 512 || fd < 0) return;
    uint8_t frame[530];
    size_t hdr = 0;
    frame[hdr++] = 0x81; /* FIN + Text frame */
    if (len <= 125) {
        frame[hdr++] = (uint8_t)(0x80u | len);
    } else {
        frame[hdr++] = 0x80u | 126u;
        frame[hdr++] = (uint8_t)((len >> 8) & 0xFFu);
        frame[hdr++] = (uint8_t)(len & 0xFFu);
    }
    uint8_t mask[4] = { 0x12, 0x34, 0x56, 0x78 };
    memcpy(&frame[hdr], mask, 4);
    hdr += 4;
    for (size_t i = 0; i < len; ++i) {
        frame[hdr + i] = (uint8_t)json[i] ^ mask[i & 3];
    }
    sceNetSend(fd, frame, hdr + len, 0);
}

static void ws_send_pong(int fd) {
    if (fd < 0) return;
    uint8_t pong[6] = { 0x8A, 0x80, 0x11, 0x22, 0x33, 0x44 };
    sceNetSend(fd, pong, sizeof(pong), 0);
}

static bool json_get_string(const char *json, const char *key, char *out, size_t out_sz) {
    char pat[48];
    snprintf(pat, sizeof(pat), "\"%s\":\"", key);
    const char *p = strstr(json, pat);
    if (!p) return false;
    p += strlen(pat);
    size_t i = 0;
    while (*p && *p != '"' && i + 1 < out_sz) {
        if (*p == '\\' && p[1]) ++p;
        out[i++] = *p++;
    }
    out[i] = '\0';
    return true;
}

static bool json_get_float(const char *json, const char *key, float *out) {
    char pat[48];
    snprintf(pat, sizeof(pat), "\"%s\":", key);
    const char *p = strstr(json, pat);
    if (!p) return false;
    p += strlen(pat);
    *out = strtof(p, NULL);
    return true;
}

static bool json_get_uint(const char *json, const char *key, uint32_t *out) {
    char pat[48];
    snprintf(pat, sizeof(pat), "\"%s\":", key);
    const char *p = strstr(json, pat);
    if (!p) return false;
    p += strlen(pat);
    *out = (uint32_t)strtoul(p, NULL, 10);
    return true;
}

static bool json_get_bool(const char *json, const char *key, bool *out) {
    char pat[48];
    snprintf(pat, sizeof(pat), "\"%s\":", key);
    const char *p = strstr(json, pat);
    if (!p) return false;
    p += strlen(pat);
    if (strncmp(p, "true", 4) == 0) {
        *out = true;
        return true;
    }
    if (strncmp(p, "false", 5) == 0) {
        *out = false;
        return true;
    }
    return false;
}

static void upsert_remote_from_json(VitaNetClient *net, const char *obj) {
    char pid[24] = "";
    if (!json_get_string(obj, "id", pid, sizeof(pid)) || !pid[0]) return;
    if (net->self_id[0] && strcmp(pid, net->self_id) == 0) return;

    int idx = -1;
    int free_idx = -1;
    for (int i = 0; i < MAX_REMOTE_PLAYERS; ++i) {
        if (net->remotes[i].active && strcmp(net->remotes[i].id, pid) == 0) {
            idx = i;
            break;
        }
        if (!net->remotes[i].active && free_idx < 0) free_idx = i;
    }
    if (idx < 0) idx = free_idx;
    if (idx < 0) return;

    RemoteSurvivor *rp = &net->remotes[idx];
    if (!rp->active) {
        memset(rp, 0, sizeof(*rp));
        rp->active = true;
        rp->cold_bar = 100.0f;
        strncpy(rp->id, pid, sizeof(rp->id) - 1);
        strncpy(rp->name, "EXPLORADOR", sizeof(rp->name) - 1);
    }

    char tmp[24];
    if (json_get_string(obj, "name", tmp, sizeof(tmp))) {
        strncpy(rp->name, tmp, sizeof(rp->name) - 1);
    }
    if (json_get_string(obj, "platform", tmp, sizeof(tmp))) {
        rp->is_vita = (strcmp(tmp, "psvita") == 0);
    }
    json_get_float(obj, "x", &rp->pos[0]);
    json_get_float(obj, "y", &rp->pos[1]);
    json_get_float(obj, "z", &rp->pos[2]);
    float srv_yaw = 0.0f;
    if (json_get_float(obj, "yaw", &srv_yaw)) {
        /* Web usa yaw antihorario; Vita usa yaw horario */
        rp->yaw = -srv_yaw;
    }
    json_get_bool(obj, "flashlightOn", &rp->flashlight_on);
    json_get_float(obj, "coldBar", &rp->cold_bar);
    uint32_t u = 0;
    if (json_get_uint(obj, "timber", &u)) rp->timber_count = (uint16_t)u;
    if (json_get_uint(obj, "garmentsCount", &u)) rp->garments_count = (uint8_t)u;
}

static void handle_ws_message(VitaNetClient *net, const char *msg) {
    char mtype[32] = "";
    if (!json_get_string(msg, "type", mtype, sizeof(mtype))) return;

    if (strcmp(mtype, "room:init") == 0) {
        json_get_string(msg, "selfId", net->self_id, sizeof(net->self_id));
        uint32_t s = 0;
        if (json_get_uint(msg, "seed", &s) && s > 0) {
            net->world_seed = s;
            net->seed_synced = true;
        }
        char diff[12] = "";
        if (json_get_string(msg, "difficulty", diff, sizeof(diff))) {
            strncpy(net->difficulty, diff, sizeof(net->difficulty) - 1);
        }
        const char *players_arr = strstr(msg, "\"players\":[");
        if (players_arr) {
            const char *arr_end = strchr(players_arr, ']');
            const char *cur = players_arr;
            while ((cur = strstr(cur, "{\"id\":")) != NULL) {
                if (arr_end && cur >= arr_end) break;
                upsert_remote_from_json(net, cur);
                cur += 6;
            }
        }
        for (int t = 0; t < 5; ++t) {
            char tk[16];
            snprintf(tk, sizeof(tk), "truck-%d", t + 1);
            uint32_t cnt = 0;
            if (json_get_uint(msg, tk, &cnt)) {
                if (cnt > 5u) cnt = 5u;
                net->truck_parts[t] = (uint8_t)cnt;
                net->trucks_dirty = true;
            }
        }
    } else if (strcmp(mtype, "player:joined") == 0 || strcmp(mtype, "player:moved") == 0) {
        const char *pobj = strstr(msg, "\"player\":{");
        if (pobj) upsert_remote_from_json(net, pobj + 9);
    } else if (strcmp(mtype, "player:left") == 0) {
        char pid[24] = "";
        if (json_get_string(msg, "playerId", pid, sizeof(pid))) {
            for (int i = 0; i < MAX_REMOTE_PLAYERS; ++i) {
                if (net->remotes[i].active && strcmp(net->remotes[i].id, pid) == 0) {
                    net->remotes[i].active = false;
                }
            }
        }
    } else if (strcmp(mtype, "truck:updated") == 0) {
        char tid[16] = "";
        uint32_t cnt = 0;
        if (json_get_string(msg, "truckId", tid, sizeof(tid)) && json_get_uint(msg, "partsInstalled", &cnt)) {
            if (strncmp(tid, "truck-", 6) == 0 && tid[6] >= '1' && tid[6] <= '5') {
                int ti = tid[6] - '1';
                if (cnt > 5u) cnt = 5u;
                net->truck_parts[ti] = (uint8_t)cnt;
                net->trucks_dirty = true;
            }
        }
    } else if (strcmp(mtype, "chat:message") == 0) {
        const char *mobj = strstr(msg, "\"message\":{");
        const char *src = mobj ? (mobj + 10) : msg;
        if (!json_get_string(src, "senderName", net->last_chat_author, sizeof(net->last_chat_author))) {
            strncpy(net->last_chat_author, "RADIO", sizeof(net->last_chat_author) - 1);
        }
        if (json_get_string(src, "text", net->last_chat_text, sizeof(net->last_chat_text))) {
            net->chat_timer = 7.0f;
        }
    }
}

void vita_net_load_config(char *host, size_t host_sz, uint16_t *port, char *room, size_t room_sz) {
    snprintf(host, host_sz, "192.168.1.100");
    *port = 3000;
    snprintf(room, room_sz, "SIERRA-01");

    SceUID fd = sceIoOpen("ux0:data/SierraNocturna/online.cfg", SCE_O_RDONLY, 0777);
    if (fd >= 0) {
        char cfg[192];
        int rd = sceIoRead(fd, cfg, sizeof(cfg) - 1);
        sceIoClose(fd);
        if (rd > 0) {
            cfg[rd] = '\0';
            char h[64] = "", r[18] = "";
            unsigned p = 3000;
            int n = sscanf(cfg, "%63s %u %17s", h, &p, r);
            if (n >= 1 && h[0]) snprintf(host, host_sz, "%s", h);
            if (n >= 2 && p > 0 && p < 65535u) *port = (uint16_t)p;
            if (n >= 3 && r[0]) snprintf(room, room_sz, "%s", r);
        }
    } else {
        SceUID wfd = sceIoOpen("ux0:data/SierraNocturna/online.cfg",
                               SCE_O_WRONLY | SCE_O_CREAT | SCE_O_TRUNC, 0777);
        if (wfd >= 0) {
            const char *sample = "192.168.1.100 3000 SIERRA-01\n";
            sceIoWrite(wfd, sample, (int)strlen(sample));
            sceIoClose(wfd);
        }
    }
}

bool vita_net_connect(VitaNetClient *net, const char *host, uint16_t port,
                      const char *room_code, uint32_t seed, const char *difficulty) {
    memset(net, 0, sizeof(VitaNetClient));
    net->sock_fd = -1;
    net->world_seed = seed;
    snprintf(net->room_code, sizeof(net->room_code), "%s", (room_code && room_code[0]) ? room_code : "SIERRA-01");
    snprintf(net->difficulty, sizeof(net->difficulty), "%s", (difficulty && difficulty[0]) ? difficulty : "hardcore");

    if (!g_net_initialized) {
        sceSysmoduleLoadModule(SCE_SYSMODULE_NET);
        SceNetInitParam param = { .memory = g_net_mem, .size = sizeof(g_net_mem), .flags = 0 };
        sceNetInit(&param);
        sceNetCtlInit();
        g_net_initialized = true;
    }

    net->sock_fd = sceNetSocket("SierraCrossPlay", SCE_NET_AF_INET, SCE_NET_SOCK_STREAM, 0);
    if (net->sock_fd < 0) return false;

    SceNetSockaddrIn addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_len = sizeof(addr);
    addr.sin_family = SCE_NET_AF_INET;
    addr.sin_port = sceNetHtons(port);
    if (sceNetInetPton(SCE_NET_AF_INET, host, &addr.sin_addr) <= 0) {
        int rid = sceNetResolverCreate("SierraDns", NULL, 0);
        int ok = -1;
        if (rid >= 0) {
            ok = sceNetResolverStartNtoa(rid, host, &addr.sin_addr, 0, 0, 0);
            sceNetResolverDestroy(rid);
        }
        if (ok < 0) {
            sceNetSocketClose(net->sock_fd);
            net->sock_fd = -1;
            return false;
        }
    }

    if (sceNetConnect(net->sock_fd, (SceNetSockaddr *)&addr, sizeof(addr)) < 0) {
        sceNetSocketClose(net->sock_fd);
        net->sock_fd = -1;
        return false;
    }

    int nonblock = 1;
    sceNetSetsockopt(net->sock_fd, SCE_NET_SOL_SOCKET, SCE_NET_SO_NBIO, &nonblock, sizeof(nonblock));

    char req[512];
    snprintf(req, sizeof(req),
             "GET /ws HTTP/1.1\r\n"
             "Host: %s:%u\r\n"
             "Upgrade: websocket\r\n"
             "Connection: Upgrade\r\n"
             "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
             "Sec-WebSocket-Version: 13\r\n\r\n",
             host, (unsigned)port);
    sceNetSend(net->sock_fd, req, strlen(req), 0);

    net->connected = true;
    net->handshake_done = false;
    return true;
}

void vita_net_send_move(VitaNetClient *net, const float pos[3], float yaw, bool flashlight_on,
                        float cold_bar, uint16_t timber_count, uint8_t garments_count) {
    if (!net || !net->connected || !net->handshake_done) return;
    char msg[240];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"player:move\",\"x\":%.2f,\"y\":%.2f,\"z\":%.2f,\"yaw\":%.2f,"
             "\"flashlightOn\":%s,\"coldBar\":%.1f,\"timber\":%u,\"garmentsCount\":%u}",
             pos[0], pos[1], pos[2], -yaw, flashlight_on ? "true" : "false",
             cold_bar, (unsigned)timber_count, (unsigned)garments_count);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_build(VitaNetClient *net, const char *kind, const float pos[3], float yaw) {
    if (!net || !net->connected || !net->handshake_done || !kind) return;
    char msg[160];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"structure:build\",\"kind\":\"%s\",\"x\":%.2f,\"y\":%.2f,\"z\":%.2f,\"yaw\":%.2f}",
             kind, pos[0], pos[1], pos[2], -yaw);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_remodel(VitaNetClient *net, const char *building_id) {
    if (!net || !net->connected || !net->handshake_done || !building_id) return;
    char msg[128];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"building:remodel\",\"buildingId\":\"%.48s\"}",
             building_id);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_truck_install(VitaNetClient *net, int truck_idx, uint8_t parts_installed) {
    if (!net || !net->connected || !net->handshake_done || truck_idx < 0 || truck_idx > 4) return;
    char msg[128];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"truck:install\",\"truckId\":\"truck-%d\",\"partsInstalled\":%u}",
             truck_idx + 1, (unsigned)parts_installed);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_chat(VitaNetClient *net, const char *author, const char *text) {
    if (!net || !net->connected || !net->handshake_done || !text || !text[0]) return;
    char msg[320];
    snprintf(msg, sizeof(msg),
             "{\"type\":\"chat:send\",\"author\":\"%.20s\",\"text\":\"%.200s\"}",
             author ? author : "PS Vita", text);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_poll(VitaNetClient *net, float dt) {
    if (!net) return;
    if (net->chat_timer > 0.0f) {
        net->chat_timer -= dt;
        if (net->chat_timer < 0.0f) net->chat_timer = 0.0f;
    }
    if (!net->connected || net->sock_fd < 0) return;

    int space = (int)sizeof(net->recv_buf) - 1 - net->recv_len;
    if (space > 0) {
        int n = sceNetRecv(net->sock_fd, net->recv_buf + net->recv_len, space, 0);
        if (n > 0) {
            net->recv_len += n;
            net->recv_buf[net->recv_len] = '\0';
        } else if (n == 0) {
            sceNetSocketClose(net->sock_fd);
            net->sock_fd = -1;
            net->connected = false;
            return;
        }
    }

    if (!net->handshake_done) {
        char *hdr_end = strstr((char *)net->recv_buf, "\r\n\r\n");
        if (!hdr_end) return;
        int consumed = (int)((hdr_end + 4) - (char *)net->recv_buf);
        int rem = net->recv_len - consumed;
        if (rem > 0) memmove(net->recv_buf, net->recv_buf + consumed, (size_t)rem);
        net->recv_len = rem;
        net->handshake_done = true;

        char join_msg[256];
        snprintf(join_msg, sizeof(join_msg),
                 "{\"type\":\"room:join\",\"roomCode\":\"%.16s\",\"seed\":%u,"
                 "\"difficulty\":\"%.10s\",\"name\":\"PS Vita\",\"platform\":\"psvita\","
                 "\"x\":0,\"y\":1.72,\"z\":0,\"yaw\":0,\"flashlightOn\":true,"
                 "\"coldBar\":100,\"timber\":10,\"garmentsCount\":0}",
                 net->room_code, (unsigned)net->world_seed, net->difficulty);
        ws_send_text_masked(net->sock_fd, join_msg);
    }

    while (net->recv_len >= 2) {
        uint8_t b0 = net->recv_buf[0];
        uint8_t b1 = net->recv_buf[1];
        uint8_t opcode = b0 & 0x0Fu;
        bool masked = (b1 & 0x80u) != 0;
        uint32_t plen = b1 & 0x7Fu;
        int hdr_len = 2;

        if (plen == 126u) {
            if (net->recv_len < 4) break;
            plen = ((uint32_t)net->recv_buf[2] << 8) | (uint32_t)net->recv_buf[3];
            hdr_len = 4;
        } else if (plen == 127u) {
            /* Saltar frames enormes no soportados */
            net->recv_len = 0;
            break;
        }
        if (masked) hdr_len += 4;
        if (plen > sizeof(net->recv_buf) - 16u) {
            net->recv_len = 0;
            break;
        }
        if (net->recv_len < hdr_len + (int)plen) break;

        if (opcode == 0x08u) {
            sceNetSocketClose(net->sock_fd);
            net->sock_fd = -1;
            net->connected = false;
            return;
        } else if (opcode == 0x09u) {
            ws_send_pong(net->sock_fd);
        } else if (opcode == 0x01u && plen > 0u) {
            char msg[sizeof(net->recv_buf)];
            memcpy(msg, net->recv_buf + hdr_len, plen);
            msg[plen] = '\0';
            handle_ws_message(net, msg);
        }

        int total = hdr_len + (int)plen;
        int rem = net->recv_len - total;
        if (rem > 0) memmove(net->recv_buf, net->recv_buf + total, (size_t)rem);
        net->recv_len = rem;
    }
}

void vita_net_disconnect(VitaNetClient *net) {
    if (net && net->sock_fd >= 0) {
        sceNetSocketClose(net->sock_fd);
        net->sock_fd = -1;
    }
    if (net) {
        net->connected = false;
        net->handshake_done = false;
    }
    if (g_net_initialized) {
        sceNetCtlTerm();
        sceNetTerm();
        g_net_initialized = false;
    }
}
