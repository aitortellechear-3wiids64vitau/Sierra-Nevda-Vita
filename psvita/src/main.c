#include <math.h>
#include <stdbool.h>
#include <psp2/kernel/processmgr.h>
#include <psp2/display.h>

#include "gfx/vita_renderer.h"
#include "world/terrain_chunk.h"
#include "world/world_gen.h"
#include "world/village_interior.h"
#include "input/vita_sensors.h"
#include "game/clue_system.h"
#include "game/survival_build.h"
#include "game/save_ux0.h"
#include "net/vita_net.h"

typedef struct {
    float pos[3];
    float yaw;
    float pitch;
    float step_accum;
    bool  next_foot_left;
} PlayerState;

static void build_perspective(float m[16], float fov_deg, float aspect, float zn, float zf) {
    float f = 1.0f / tanf(fov_deg * 0.5f * 0.0174532925f);
    for (int i = 0; i < 16; ++i) m[i] = 0.0f;
    m[0]  = f / aspect;
    m[5]  = f;
    m[10] = (zf + zn) / (zn - zf);
    m[11] = -1.0f;
    m[14] = (2.0f * zf * zn) / (zn - zf);
}

static void build_camera_view(float m[16], const float pos[3], float yaw, float pitch) {
    float cy = cosf(yaw), sy = sinf(yaw);
    float cp = cosf(pitch), sp = sinf(pitch);

    float fx = sy * cp, fy = sp, fz = -cy * cp;
    float rx = cy, ry = 0.0f, rz = sy;
    float ux = ry * fz - rz * fy;
    float uy = rz * fx - rx * fz;
    float uz = rx * fy - ry * fx;

    m[0] = rx; m[4] = ry; m[8]  = rz; m[12] = -(rx*pos[0] + ry*pos[1] + rz*pos[2]);
    m[1] = ux; m[5] = uy; m[9]  = uz; m[13] = -(ux*pos[0] + uy*pos[1] + uz*pos[2]);
    m[2] = -fx;m[6] = -fy;m[10] = -fz;m[14] = (fx*pos[0] + fy*pos[1] + fz*pos[2]);
    m[3] = 0;  m[7] = 0;  m[11] = 0;  m[15] = 1.0f;
}

#include <stdlib.h>
#include <string.h>
#include <psp2/io/fcntl.h>

unsigned int sceUserMainThreadStackSize = 1024 * 1024;
unsigned int _newlib_heap_size_user = 64 * 1024 * 1024;

static void boot_log(const char *msg) {
    SceUID fd = sceIoOpen("ux0:data/SierraNocturna/boot.log",
                          SCE_O_WRONLY | SCE_O_CREAT | SCE_O_APPEND, 0777);
    if (fd >= 0) {
        sceIoWrite(fd, msg, (int)strlen(msg));
        sceIoWrite(fd, "\n", 1);
        sceIoClose(fd);
    }
}

int main(void) {
    save_ux0_ensure_dir();
    SceUID clr = sceIoOpen("ux0:data/SierraNocturna/boot.log",
                           SCE_O_WRONLY | SCE_O_CREAT | SCE_O_TRUNC, 0777);
    if (clr >= 0) sceIoClose(clr);

    boot_log("1: checking ur0:data/libshacccg.suprx");
    SceUID shacc = sceIoOpen("ur0:data/libshacccg.suprx", SCE_O_RDONLY, 0);
    if (shacc >= 0) {
        sceIoClose(shacc);
        boot_log("1b: libshacccg.suprx found");
    } else {
        boot_log("1b: WARNING libshacccg.suprx missing in ur0:data/");
    }

    boot_log("2: calling vita_renderer_init");
    if (!vita_renderer_init()) {
        boot_log("2b: vita_renderer_init FAILED");
        sceKernelExitProcess(-1);
        return -1;
    }
    boot_log("3: vita_sensors_init");
    vita_sensors_init();

    boot_log("4: allocating game state on heap");
    // Semilla aleatoria única por partida usando el reloj de hardware de PS Vita
    uint32_t seed = (uint32_t)(sceKernelGetProcessTimeWide() & 0xFFFFFFFFu);
    ProceduralWorldSeed *proc_world = (ProceduralWorldSeed *)calloc(1, sizeof(ProceduralWorldSeed));
    WorldStreamer *world = (WorldStreamer *)calloc(1, sizeof(WorldStreamer));
    VillageManager *villages = (VillageManager *)calloc(1, sizeof(VillageManager));
    ClueJournal *journal = (ClueJournal *)calloc(1, sizeof(ClueJournal));
    SurvivalState *survival = (SurvivalState *)calloc(1, sizeof(SurvivalState));
    VitaNetClient *net = (VitaNetClient *)calloc(1, sizeof(VitaNetClient));

    if (!proc_world || !world || !villages || !journal || !survival || !net) {
        boot_log("4b: heap allocation FAILED");
        sceKernelExitProcess(-1);
        return -1;
    }

    world_streamer_init(world);
    village_manager_init(villages);
    clue_system_init(journal);
    survival_init(survival);
    net->connected = false;
    net->sock_fd = -1;

    PlayerState player = {
        .pos = { 0.0f, 0.0f, 0.0f },
        .yaw = 0.0f,
        .pitch = -0.05f
    };

    VitaFlashlight flashlight = {
        .color = { 1.0f, 0.84f, 0.62f },
        .intensity = 2.8f,
        .inner_cos = cosf(11.0f * 0.0174533f),
        .outer_cos = cosf(22.0f * 0.0174533f),
        .range = 32.0f,
        .enabled = true
    };

    uint32_t remodeled_mask = 0u;
    uint32_t achievements_mask = 0u;
    uint32_t playtime_sec = 0u;
    int active_save_slot = 1;

    /* Si existe una partida en ux0:data/SierraNocturna/slot1.sav, se cargan también sus logros vinculados */
    if (!save_ux0_load_into_game(active_save_slot, &seed, player.pos, &player.yaw, &player.pitch,
                                 &flashlight.enabled, survival, journal,
                                 &remodeled_mask, &achievements_mask, &playtime_sec)) {
        world_gen_init(proc_world, seed);
        player.pos[1] = world_gen_sample_height(proc_world, 0.0f, 0.0f) + 1.72f;
    } else {
        world_gen_init(proc_world, seed);
    }

    // Niebla densa fija y oscuridad absoluta en distancia
    VitaAtmosphere atmo = {
        .fog_color   = { 0.003f, 0.005f, 0.010f },
        .fog_density = 0.078f,
        .frost_level = 0.25f
    };

    float proj[16], view[16], vp[16];
    build_perspective(proj, 64.0f, (float)VITA_SCREEN_W / (float)VITA_SCREEN_H, 0.12f, 44.0f);

    boot_log("5: entering main loop");
    bool logged_first_frame = false;

    uint64_t prev_tick = sceKernelGetProcessTimeWide();
    float net_timer = 0.0f;
    float autosave_timer = 0.0f;
    float play_accum = 0.0f;
    bool dipped_below_15 = false;

    while (true) {
        uint64_t now_tick = sceKernelGetProcessTimeWide();
        float dt = (float)(now_tick - prev_tick) / 1000000.0f;
        if (dt > 0.05f) dt = 0.05f;
        prev_tick = now_tick;
        atmo.time_sec += dt;
        play_accum += dt;
        if (play_accum >= 1.0f) {
            playtime_sec += 1u;
            play_accum -= 1.0f;
        }

        VitaInputState input;
        vita_sensors_poll(&input, dt);

        if (input.btn_flashlight) flashlight.enabled = !flashlight.enabled;

        // Giroscopio SixAxis + Stick derecho
        player.yaw   += (input.look_x * 2.0f + input.gyro_yaw_vel * 0.32f) * dt;
        player.pitch -= (input.look_y * 1.5f + input.gyro_pitch_vel * 0.28f) * dt;
        if (player.pitch > 1.22f)  player.pitch = 1.22f;
        if (player.pitch < -1.22f) player.pitch = -1.22f;

        // Construcción rápida en PS Vita + desbloqueo de logro en la partida actual
        if (input.btn_journal) {
            float front_pos[3] = {
                player.pos[0] + sinf(player.yaw) * 2.5f,
                world_gen_sample_height(proc_world,
                                        player.pos[0] + sinf(player.yaw) * 2.5f,
                                        player.pos[2] - cosf(player.yaw) * 2.5f),
                player.pos[2] - cosf(player.yaw) * 2.5f
            };
            if (survival_build(survival, BUILD_CAMPFIRE, front_pos, player.yaw) >= 0) {
                save_ux0_unlock_achievement(&achievements_mask, ACH_FIRST_FIRE);
                if (net->connected) {
                    vita_net_send_build(net, "campfire", front_pos, player.yaw);
                }
            }
        }

        if (!journal->inspecting) {
            float floor_y = 0.0f;
            GroundSurfaceType surf = village_check_player_surface(villages, player.pos[0], player.pos[2], &floor_y);
            float base_speed = (surf == SURFACE_WOOD_FLOOR) ? 3.5f : 2.55f;
            float speed = input.btn_sprint ? base_speed * 1.55f : base_speed;

            float fwd_x = sinf(player.yaw),  fwd_z = -cosf(player.yaw);
            float rgt_x = cosf(player.yaw),  rgt_z =  sinf(player.yaw);

            float nx = player.pos[0] + (fwd_x * -input.move_y + rgt_x * input.move_x) * speed * dt;
            float nz = player.pos[2] + (fwd_z * -input.move_y + rgt_z * input.move_x) * speed * dt;

            // Colisión sólida con deslizamiento por paredes de refugios, mobiliario y construcciones
            village_resolve_collision(villages, survival, &nx, &nz, 0.38f);
            player.pos[0] = nx;
            player.pos[2] = nz;
            surf = village_check_player_surface(villages, nx, nz, &floor_y);
            player.pos[1] = (surf == SURFACE_WOOD_FLOOR
                             ? floor_y
                             : world_gen_sample_height(proc_world, nx, nz)) + 1.72f;

            survival_update_cold(survival, dt, villages->player_indoors, player.pos);
            if (survival->cold_bar <= 15.0f) dipped_below_15 = true;
            if (dipped_below_15 && survival->cold_bar >= 80.0f) {
                save_ux0_unlock_achievement(&achievements_mask, ACH_FROST_SURVIVOR);
            }
        }

        if (input.btn_interact) {
            if (journal->inspecting) journal->inspecting = false;
            else if (clue_system_try_pickup(journal, player.pos, 2.8f) >= 0) {
                if (journal->collected_count >= 4) {
                    save_ux0_unlock_achievement(&achievements_mask, ACH_FOUR_CLUES);
                }
            } else {
                village_try_talk_npc(villages, player.pos, 3.0f);
            }
        }

        world_streamer_update(world, player.pos[0], player.pos[2], dt);

        autosave_timer += dt;
        if (autosave_timer >= 20.0f) {
            autosave_timer = 0.0f;
            save_ux0_write_slot(active_save_slot, seed, player.pos, player.yaw, player.pitch,
                                flashlight.enabled, survival, journal,
                                remodeled_mask, achievements_mask, playtime_sec);
        }

        net_timer += dt;
        if (net->connected && net_timer >= 0.08f) {
            net_timer = 0.0f;
            uint8_t garments_eq = 0;
            for (uint8_t g = 0; g < MAX_GARMENTS; ++g) {
                if (survival->garments_equipped[g]) garments_eq++;
            }
            if (garments_eq == MAX_GARMENTS) {
                save_ux0_unlock_achievement(&achievements_mask, ACH_FULL_GEAR);
            }
            vita_net_send_move(net, player.pos, player.yaw, flashlight.enabled,
                               survival->cold_bar, survival->timber_count, garments_eq);
            vita_net_poll(net);
        }

        flashlight.pos[0] = player.pos[0] + cosf(player.yaw) * 0.24f;
        flashlight.pos[1] = player.pos[1] - 0.18f;
        flashlight.pos[2] = player.pos[2] + sinf(player.yaw) * 0.24f;
        flashlight.dir[0] = sinf(player.yaw) * cosf(player.pitch);
        flashlight.dir[1] = sinf(player.pitch);
        flashlight.dir[2] = -cosf(player.yaw) * cosf(player.pitch);

        build_camera_view(view, player.pos, player.yaw, player.pitch);

        VitaFrustum frustum;
        for (int c = 0; c < 4; ++c)
            for (int r = 0; r < 4; ++r)
                vp[c*4+r] = proj[0*4+r]*view[c*4+0] + proj[1*4+r]*view[c*4+1] +
                            proj[2*4+r]*view[c*4+2] + proj[3*4+r]*view[c*4+3];
        vita_frustum_extract(&frustum, vp);

        vita_renderer_begin_frame(view, proj);
        vita_renderer_set_lighting(&flashlight, &atmo);
        world_streamer_render(world, &frustum, player.pos);
        vita_renderer_end_frame();
        if (!logged_first_frame) {
            logged_first_frame = true;
            boot_log("6: first frame rendered OK");
        }
    }

    vita_net_disconnect(net);
    free(net);
    free(survival);
    free(journal);
    free(villages);
    free(world);
    free(proc_world);
    vita_sensors_shutdown();
    vita_renderer_shutdown();
    sceKernelExitProcess(0);
    return 0;
}
