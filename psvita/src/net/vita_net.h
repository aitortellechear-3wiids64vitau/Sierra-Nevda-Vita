#ifndef VITA_NET_H
#define VITA_NET_H

#include <stdbool.h>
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
    char room_code[16];
    uint32_t world_seed;
    RemoteSurvivor remotes[MAX_REMOTE_PLAYERS];
} VitaNetClient;

bool vita_net_connect(VitaNetClient *net, const char *host, uint16_t port, const char *room_code);
void vita_net_send_move(VitaNetClient *net, const float pos[3], float yaw, bool flashlight_on,
                        float cold_bar, uint16_t timber_count, uint8_t garments_count);
void vita_net_send_build(VitaNetClient *net, const char *kind, const float pos[3], float yaw);
void vita_net_send_remodel(VitaNetClient *net, const char *building_id);
void vita_net_send_chat(VitaNetClient *net, const char *author, const char *text);
void vita_net_poll(VitaNetClient *net);
void vita_net_disconnect(VitaNetClient *net);

#endif
