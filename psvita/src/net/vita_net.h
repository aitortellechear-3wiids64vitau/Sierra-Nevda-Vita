#ifndef VITA_NET_H
#define VITA_NET_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define MAX_REMOTE_PLAYERS 8

typedef struct {
    char  id[24];
    char  name[24];
    float pos[3];
    float yaw;
    float cold_bar;
    uint16_t timber_count;
    uint8_t garments_count;
    bool  flashlight_on;
    bool  is_vita;
    bool  active;
} RemoteSurvivor;

typedef struct {
    int  sock_fd;
    bool connected;
    bool handshake_done;
    char room_code[18];
    char self_id[24];
    char difficulty[12];
    uint32_t world_seed;
    bool seed_synced;
    uint8_t truck_parts[5];
    bool trucks_dirty;
    char last_chat_author[24];
    char last_chat_text[96];
    float chat_timer;
    uint8_t recv_buf[8192];
    int  recv_len;
    RemoteSurvivor remotes[MAX_REMOTE_PLAYERS];
} VitaNetClient;

void vita_net_load_config(char *host, size_t host_sz, uint16_t *port, char *room, size_t room_sz);
bool vita_net_connect(VitaNetClient *net, const char *host, uint16_t port,
                      const char *room_code, uint32_t seed, const char *difficulty);
void vita_net_send_move(VitaNetClient *net, const float pos[3], float yaw, bool flashlight_on,
                        float cold_bar, uint16_t timber_count, uint8_t garments_count);
void vita_net_send_build(VitaNetClient *net, const char *kind, const float pos[3], float yaw);
void vita_net_send_remodel(VitaNetClient *net, const char *building_id);
void vita_net_send_truck_install(VitaNetClient *net, int truck_idx, uint8_t parts_installed);
void vita_net_send_chat(VitaNetClient *net, const char *author, const char *text);
void vita_net_poll(VitaNetClient *net, float dt);
void vita_net_disconnect(VitaNetClient *net);

#endif
