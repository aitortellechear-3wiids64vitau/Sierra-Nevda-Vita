#include <math.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <psp2/kernel/processmgr.h>
#include <psp2/display.h>
#include <psp2/io/fcntl.h>

#include "gfx/vita_renderer.h"
#include "world/terrain_chunk.h"
#include "world/world_gen.h"
#include "world/village_interior.h"
#include "input/vita_sensors.h"
#include "game/clue_system.h"
#include "game/survival_build.h"
#include "game/save_ux0.h"
#include "net/vita_net.h"

unsigned int sceUserMainThreadStackSize = 256 * 1024;
unsigned int _newlib_heap_size_user = 32 * 1024 * 1024;

typedef enum {
    SCREEN_TITLE = 0,
    SCREEN_PLAYING,
    SCREEN_PAUSED,
    SCREEN_JOURNAL,
    SCREEN_DRIVING,
    SCREEN_VICTORY,
    SCREEN_GAMEOVER
} GameScreenState;

typedef struct {
    float pos[3];
    float yaw;
    float pitch;
    float step_accum;
    bool  next_foot_left;
} PlayerState;

static const char *k_ach_names[ACH_COUNT] = {
    "PRIMERA LLAMA (-50% FRIO)",
    "CARPINTERO DE LA VENTISCA",
    "RESTAURADOR DEL VALLE",
    "ABRIGO COMPLETO (4 PRENDAS)",
    "MEMORIA RECUPERADA (4 PISTAS)",
    "SANGRE TEMPLADA (<15% CALOR)",
    "REFUGIO TERMICO NIVEL 3",
    "MECANICO DEL DESFILADERO",
    "ENLACE DE RADIO ACTIVO",
    "AMANECER EN LA SIERRA"
};

static const char *k_garment_names[MAX_GARMENTS] = {
    "ABRIGO TERMICO",
    "GORRO DE LANA",
    "GUANTES CORTAVIENTO",
    "BOTAS FORRADAS"
};

static void boot_log(const char *msg) {
    SceUID fd = sceIoOpen("ux0:data/SierraNocturna/boot.log",
                          SCE_O_WRONLY | SCE_O_CREAT | SCE_O_APPEND, 0777);
    if (fd >= 0) {
        sceIoWrite(fd, msg, (int)strlen(msg));
        sceIoWrite(fd, "\n", 1);
        sceIoClose(fd);
    }
}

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

static void setup_world_from_seed(uint32_t seed, GameDifficultyMode diff,
                                  ProceduralWorldSeed *proc_world, WorldStreamer *world,
                                  VillageManager *villages, ClueJournal *journal,
                                  SurvivalState *survival, PlayerState *player,
                                  VitaFlashlight *flashlight) {
    world_gen_init(proc_world, seed);
    world_streamer_free(world);
    world_streamer_init(world, proc_world);
    village_manager_init_seeded(villages, proc_world);
    clue_system_init(journal);

    float clue_pts[4][3];
    for (int i = 0; i < 4; ++i) {
        int zi = i;
        float cx = proc_world->zones[zi].x + ((i == 1) ? 1.5f : -1.5f);
        float cz = proc_world->zones[zi].z + 1.2f;
        clue_pts[i][0] = cx;
        clue_pts[i][1] = world_gen_sample_height(proc_world, cx, cz) + 0.35f;
        clue_pts[i][2] = cz;
    }
    clue_system_place_near_zones(journal, clue_pts);

    survival_init(survival);
    survival->difficulty = diff;

    player->pos[0] = 0.0f;
    player->pos[2] = 0.0f;
    player->pos[1] = world_gen_sample_height(proc_world, 0.0f, 0.0f) + 1.72f;
    player->yaw = 0.0f;
    player->pitch = -0.05f;
    player->step_accum = 0.0f;
    flashlight->enabled = true;
}

static void refresh_slot_summaries(SaveUx0Data slot_cache[SAVE_UX0_MAX_SLOTS], bool slot_valid[SAVE_UX0_MAX_SLOTS]) {
    for (int i = 0; i < SAVE_UX0_MAX_SLOTS; ++i) {
        slot_valid[i] = save_ux0_read_slot(i + 1, &slot_cache[i]);
    }
}

static void set_toast(char *toast_buf, size_t buf_sz, float *toast_timer, const char *msg) {
    snprintf(toast_buf, buf_sz, "%s", msg);
    *toast_timer = 4.0f;
}

static void draw_hud_and_prompts(const PlayerState *player, const SurvivalState *survival,
                                 const ClueJournal *journal, const VillageManager *villages,
                                 const ProceduralWorldSeed *proc_world, const VitaNetClient *net,
                                 const char *prompt_text, const char *toast_text, float toast_timer,
                                 uint32_t ach_mask, int active_slot, bool flashlight_on) {
    vita_ui_begin();

    /* Panel superior izquierdo: Barra de Calor + Modo + Tiempo / Camionetas */
    vita_ui_rect(18.0f, 16.0f, 310.0f, 94.0f, 0.03f, 0.05f, 0.10f, 0.78f);
    vita_ui_rect_outline(18.0f, 16.0f, 310.0f, 94.0f, 1.5f, 0.25f, 0.45f, 0.70f, 0.85f);

    float cold = survival->cold_bar;
    float cold_norm = cold / 100.0f;
    float bar_r = (cold < 30.0f) ? 0.95f : (survival->in_warm_refuge ? 1.0f : 0.25f);
    float bar_g = (cold < 30.0f) ? 0.25f : (survival->in_warm_refuge ? 0.65f : 0.78f);
    float bar_b = (cold < 30.0f) ? 0.22f : (survival->in_warm_refuge ? 0.20f : 0.98f);

    vita_ui_text(30.0f, 24.0f, 1.35f, 0.85f, 0.92f, 1.0f, 1.0f,
                 "CALOR CORPORAL: %3d%% %s", (int)cold,
                 survival->in_warm_refuge ? "[REFUGIO]" : (survival->near_campfire ? "[HOGUERA -50%]" : ""));
    vita_ui_rect(30.0f, 42.0f, 286.0f, 14.0f, 0.10f, 0.12f, 0.18f, 0.95f);
    vita_ui_rect(32.0f, 44.0f, 282.0f * cold_norm, 10.0f, bar_r, bar_g, bar_b, 1.0f);

    if (survival->difficulty == MODE_HARDCORE) {
        int secs = (int)survival->hardcore_time_left_sec;
        int mm = secs / 60;
        int ss = secs % 60;
        float dist_h = sqrtf((player->pos[0] - proc_world->helicopter_pos[0]) * (player->pos[0] - proc_world->helicopter_pos[0]) +
                             (player->pos[2] - proc_world->helicopter_pos[2]) * (player->pos[2] - proc_world->helicopter_pos[2]));
        vita_ui_text(30.0f, 64.0f, 1.3f, 1.0f, 0.45f, 0.38f, 1.0f,
                     "HARDCORE  RESCATE: %02d:%02d", mm, ss);
        vita_ui_text(30.0f, 84.0f, 1.25f, 0.75f, 0.88f, 1.0f, 0.95f,
                     "HELICOPTERO A %d M  SLOT:%d", (int)dist_h, active_slot);
    } else {
        vita_ui_text(30.0f, 64.0f, 1.3f, 0.45f, 0.95f, 0.65f, 1.0f,
                     "RELAJADO  PIEZAS EN MOCHILA: %u/5", (unsigned)survival->truck_parts_held);
        vita_ui_text(30.0f, 84.0f, 1.25f, 0.75f, 0.88f, 1.0f, 0.95f,
                     "REPARA 1 DE 5 CAMIONETAS  SLOT:%d", active_slot);
    }

    /* Panel superior derecho: Recursos, Prendas, Pistas y Logros */
    vita_ui_rect(646.0f, 16.0f, 296.0f, 94.0f, 0.03f, 0.05f, 0.10f, 0.78f);
    vita_ui_rect_outline(646.0f, 16.0f, 296.0f, 94.0f, 1.5f, 0.25f, 0.45f, 0.70f, 0.85f);

    int gcount = 0;
    for (int g = 0; g < MAX_GARMENTS; ++g) if (survival->garments_equipped[g]) gcount++;
    vita_ui_text(658.0f, 24.0f, 1.3f, 0.95f, 0.86f, 0.55f, 1.0f,
                 "MADERA: %u   CHATARRA: %u", (unsigned)survival->timber_count, (unsigned)survival->scrap_count);
    vita_ui_text(658.0f, 44.0f, 1.3f, 0.60f, 0.88f, 1.0f, 1.0f,
                 "PRENDAS: %d/4  PISTAS: %u/4", gcount, (unsigned)journal->collected_count);
    vita_ui_text(658.0f, 64.0f, 1.3f, 1.0f, 0.82f, 0.35f, 1.0f,
                 "LOGROS: %u/10  LINTERNA: %s", (unsigned)save_ux0_count_achievements(ach_mask),
                 flashlight_on ? "ON" : "OFF");
    vita_ui_text(658.0f, 84.0f, 1.15f, 0.68f, 0.75f, 0.86f, 0.9f,
                 "[SELECT] DIARIO/MAPA  [START] PAUSA");

    /* Brújula circular realista con rosa giratoria, aguja imantada, cardinales y objetivo */
    float target_x = proc_world->helicopter_pos[0];
    float target_z = proc_world->helicopter_pos[2];
    const char *target_label = "HELI";
    if (survival->difficulty == MODE_RELAXED) {
        float best_d2 = 1e9f;
        for (int t = 0; t < MAX_TRUCKS; ++t) {
            float dx = proc_world->trucks[t].pos[0] - player->pos[0];
            float dz = proc_world->trucks[t].pos[2] - player->pos[2];
            float d2 = dx*dx + dz*dz;
            if (d2 < best_d2) {
                best_d2 = d2;
                target_x = proc_world->trucks[t].pos[0];
                target_z = proc_world->trucks[t].pos[2];
            }
        }
        target_label = "CAMIONETA";
    }
    float ang_to_obj = atan2f(target_x - player->pos[0], -(target_z - player->pos[2]));
    float rel_obj = ang_to_obj - player->yaw;
    float obj_dist = sqrtf((target_x - player->pos[0])*(target_x - player->pos[0]) +
                           (target_z - player->pos[2])*(target_z - player->pos[2]));

    const float comp_cx = 480.0f;
    const float comp_cy = 58.0f;
    const float comp_r  = 39.0f;

    /* Bisel metálico y esfera interior oscura */
    vita_ui_circle_filled(comp_cx, comp_cy, comp_r + 3.0f, 32, 0.22f, 0.19f, 0.13f, 0.94f);
    vita_ui_circle_outline(comp_cx, comp_cy, comp_r + 3.0f, 1.8f, 32, 0.72f, 0.58f, 0.34f, 0.95f);
    vita_ui_circle_filled(comp_cx, comp_cy, comp_r - 1.5f, 32, 0.03f, 0.05f, 0.10f, 0.96f);
    vita_ui_circle_outline(comp_cx, comp_cy, comp_r - 1.5f, 1.0f, 32, 0.28f, 0.40f, 0.56f, 0.75f);

    /* Marcas de grados rotando según orientación */
    for (int t = 0; t < 24; ++t) {
        float ang = (float)t * (6.2831853f / 24.0f) - player->yaw;
        float r0 = (t % 6 == 0) ? (comp_r - 9.0f) : ((t % 2 == 0) ? (comp_r - 6.5f) : (comp_r - 4.5f));
        float r1 = comp_r - 2.0f;
        float s = sinf(ang), c = cosf(ang);
        float bright = (t == 0) ? 0.95f : ((t % 6 == 0) ? 0.78f : 0.42f);
        vita_ui_line(comp_cx + s * r0, comp_cy - c * r0,
                     comp_cx + s * r1, comp_cy - c * r1,
                     (t % 6 == 0) ? 1.5f : 1.0f,
                     (t == 0) ? 0.95f : bright,
                     (t == 0) ? 0.30f : bright,
                     (t == 0) ? 0.25f : (bright + 0.12f), 0.92f);
    }

    /* Puntos cardinales giratorios N / E / S / O */
    const char *cards[4] = { "N", "E", "S", "O" };
    const float card_angles[4] = { 0.0f, 1.5707963f, 3.1415926f, -1.5707963f };
    for (int k = 0; k < 4; ++k) {
        float ca = card_angles[k] - player->yaw;
        float lx = comp_cx + sinf(ca) * (comp_r - 14.0f) - 4.0f;
        float ly = comp_cy - cosf(ca) * (comp_r - 14.0f) - 4.5f;
        if (k == 0) {
            vita_ui_text(lx, ly, 1.15f, 1.0f, 0.36f, 0.30f, 1.0f, "%s", cards[k]);
        } else {
            vita_ui_text(lx, ly, 1.0f, 0.80f, 0.88f, 0.98f, 0.92f, "%s", cards[k]);
        }
    }

    /* Compañeros online en la esfera */
    if (net && net->connected) {
        for (int i = 0; i < MAX_REMOTE_PLAYERS; ++i) {
            if (!net->remotes[i].active) continue;
            float r_ang = atan2f(net->remotes[i].pos[0] - player->pos[0],
                                 -(net->remotes[i].pos[2] - player->pos[2])) - player->yaw;
            float px = comp_cx + sinf(r_ang) * (comp_r - 11.0f);
            float py = comp_cy - cosf(r_ang) * (comp_r - 11.0f);
            if (net->remotes[i].is_vita) {
                vita_ui_circle_filled(px, py, 2.8f, 8, 0.35f, 0.78f, 1.0f, 1.0f);
            } else {
                vita_ui_circle_filled(px, py, 2.8f, 8, 0.35f, 0.95f, 0.65f, 1.0f);
            }
        }
    }

    /* Aguja imantada dual: punta roja hacia el Norte real + cola plateada al Sur */
    float needle_a = -player->yaw;
    float ns = sinf(needle_a), nc = cosf(needle_a);
    float ps = cosf(needle_a), pc = sinf(needle_a); /* perpendicular (+90 deg) */
    vita_ui_tri(comp_cx + ns * 21.0f, comp_cy - nc * 21.0f,
                comp_cx + ps * 4.2f,  comp_cy + pc * 4.2f,
                comp_cx - ps * 4.2f,  comp_cy - pc * 4.2f,
                0.94f, 0.24f, 0.22f, 0.98f);
    vita_ui_tri(comp_cx - ns * 19.0f, comp_cy + nc * 19.0f,
                comp_cx - ps * 3.8f,  comp_cy - pc * 3.8f,
                comp_cx + ps * 3.8f,  comp_cy + pc * 3.8f,
                0.74f, 0.80f, 0.90f, 0.94f);
    vita_ui_circle_filled(comp_cx, comp_cy, 3.4f, 12, 0.88f, 0.72f, 0.36f, 1.0f);

    /* Triángulo ámbar del objetivo (helicóptero / camioneta) en el aro exterior */
    float os = sinf(rel_obj), oc = cosf(rel_obj);
    float ops = cosf(rel_obj), opc = sinf(rel_obj);
    vita_ui_tri(comp_cx + os * (comp_r - 4.0f), comp_cy - oc * (comp_r - 4.0f),
                comp_cx + os * (comp_r + 5.0f) + ops * 4.5f, comp_cy - oc * (comp_r + 5.0f) + opc * 4.5f,
                comp_cx + os * (comp_r + 5.0f) - ops * 4.5f, comp_cy - oc * (comp_r + 5.0f) - opc * 4.5f,
                1.0f, 0.74f, 0.18f, 1.0f);

    /* Línea fija superior (marca de fe / lubber line) */
    vita_ui_tri(comp_cx, comp_cy - comp_r + 1.0f,
                comp_cx - 4.0f, comp_cy - comp_r - 6.0f,
                comp_cx + 4.0f, comp_cy - comp_r - 6.0f,
                0.96f, 0.98f, 1.0f, 0.95f);

    /* Lectura digital bajo la brújula */
    float deg_f = fmodf(player->yaw * 57.29578f, 360.0f);
    if (deg_f < 0.0f) deg_f += 360.0f;
    int heading_deg = ((int)(deg_f + 0.5f)) % 360;
    const char *dirs[8] = { "N", "NE", "E", "SE", "S", "SO", "O", "NO" };
    const char *dir_lbl = dirs[((heading_deg + 22) / 45) % 8];

    vita_ui_rect(384.0f, 102.0f, 192.0f, 18.0f, 0.03f, 0.05f, 0.10f, 0.84f);
    vita_ui_text(392.0f, 106.0f, 1.15f, 0.92f, 0.96f, 1.0f, 1.0f,
                 "%03d %s · %s %dM", heading_deg, dir_lbl, target_label, (int)obj_dist);

    if (net && net->connected) {
        int r_count = 0;
        for (int i = 0; i < MAX_REMOTE_PLAYERS; ++i) {
            if (net->remotes[i].active) r_count++;
        }
        vita_ui_rect(18.0f, 114.0f, 224.0f, 20.0f, 0.03f, 0.09f, 0.14f, 0.82f);
        vita_ui_text(26.0f, 119.0f, 1.1f, 0.42f, 0.95f, 0.72f, 1.0f,
                     "ONLINE %s (%d)", net->room_code, r_count + 1);
        if (net->chat_timer > 0.0f && net->last_chat_text[0]) {
            vita_ui_rect(180.0f, 402.0f, 600.0f, 26.0f, 0.03f, 0.07f, 0.13f, 0.86f);
            vita_ui_text(192.0f, 409.0f, 1.15f, 0.65f, 0.90f, 1.0f, 1.0f,
                         "[%s] %s", net->last_chat_author, net->last_chat_text);
        }
    }

    /* Retícula central discreta */
    vita_ui_rect(478.0f, 270.0f, 4.0f, 4.0f, 1.0f, 1.0f, 1.0f, 0.65f);

    /* Aviso contextual de interacción / diálogo */
    if (prompt_text && prompt_text[0]) {
        vita_ui_rect(190.0f, 434.0f, 580.0f, 34.0f, 0.04f, 0.08f, 0.16f, 0.88f);
        vita_ui_rect_outline(190.0f, 434.0f, 580.0f, 34.0f, 1.5f, 1.0f, 0.78f, 0.28f, 0.95f);
        vita_ui_text(206.0f, 444.0f, 1.35f, 1.0f, 0.90f, 0.55f, 1.0f, "%s", prompt_text);
    }

    if (toast_timer > 0.0f && toast_text && toast_text[0]) {
        vita_ui_rect(180.0f, 126.0f, 600.0f, 32.0f, 0.08f, 0.16f, 0.28f, 0.90f);
        vita_ui_rect_outline(180.0f, 126.0f, 600.0f, 32.0f, 1.5f, 0.45f, 0.85f, 1.0f, 0.95f);
        vita_ui_text(196.0f, 136.0f, 1.3f, 0.95f, 0.98f, 1.0f, 1.0f, "%s", toast_text);
    }

    /* Barra inferior de controles PS Vita */
    vita_ui_rect(18.0f, 488.0f, 924.0f, 40.0f, 0.02f, 0.04f, 0.08f, 0.82f);
    vita_ui_text(30.0f, 496.0f, 1.25f, 0.78f, 0.88f, 0.98f, 1.0f,
                 "[X] INTERACTUAR   [CUAD] HOGUERA (2 MAD)   [O] REFUGIO (4/2 MAD)   [TRI] LINTERNA");
    vita_ui_text(30.0f, 513.0f, 1.15f, 0.62f, 0.74f, 0.88f, 0.95f,
                 "[R] CORRER   [DPAD ABAJO] DEMOLER   [DPAD IZQ/DER] SLOT UX0:%d   %s",
                 active_slot, villages->player_indoors ? "INTERIOR SEGURO" : "EXTERIOR VENTISCA");

    /* Modal de inspección de pista 3D */
    if (journal->inspecting) {
        const MountainClue *cl = &journal->clues[journal->active_clue_idx];
        vita_ui_rect(140.0f, 140.0f, 680.0f, 264.0f, 0.02f, 0.04f, 0.09f, 0.94f);
        vita_ui_rect_outline(140.0f, 140.0f, 680.0f, 264.0f, 2.0f, 1.0f, 0.76f, 0.28f, 1.0f);
        vita_ui_text(164.0f, 158.0f, 1.7f, 1.0f, 0.82f, 0.36f, 1.0f, "PISTA: %s", cl->title);
        vita_ui_text(164.0f, 198.0f, 1.3f, 0.88f, 0.92f, 1.0f, 1.0f, "%s", cl->front_note);
        if (cl->secret_revealed) {
            vita_ui_rect(164.0f, 248.0f, 632.0f, 62.0f, 0.14f, 0.10f, 0.03f, 0.95f);
            vita_ui_text(176.0f, 266.0f, 1.3f, 1.0f, 0.85f, 0.35f, 1.0f, "%s", cl->hidden_back_note);
        } else {
            vita_ui_text(164.0f, 264.0f, 1.35f, 0.50f, 0.85f, 1.0f, 1.0f,
                         "DESLIZA EL PANEL TRASERO (O STICK DER) PARA GIRAR 180 GRADOS...");
        }
        vita_ui_text(164.0f, 368.0f, 1.35f, 0.80f, 0.96f, 0.75f, 1.0f,
                     "ROTACION: %d DEG     PULSA [X] PARA GUARDAR EN DIARIO",
                     (int)(fabsf(fmodf(journal->inspect_yaw, 6.28318f)) * 57.2958f));
    }

    vita_ui_end();
}

int main(void) {
    save_ux0_ensure_dir();
    SceUID clr = sceIoOpen("ux0:data/SierraNocturna/boot.log",
                           SCE_O_WRONLY | SCE_O_CREAT | SCE_O_TRUNC, 0777);
    if (clr >= 0) sceIoClose(clr);

    boot_log("1: init renderer");
    if (!vita_renderer_init()) {
        boot_log("1b: vita_renderer_init FAILED");
        sceKernelExitProcess(-1);
        return -1;
    }

    boot_log("2: init sensors");
    vita_sensors_init();

    ProceduralWorldSeed *proc_world = (ProceduralWorldSeed *)calloc(1, sizeof(ProceduralWorldSeed));
    WorldStreamer *world            = (WorldStreamer *)calloc(1, sizeof(WorldStreamer));
    VillageManager *villages        = (VillageManager *)calloc(1, sizeof(VillageManager));
    ClueJournal *journal            = (ClueJournal *)calloc(1, sizeof(ClueJournal));
    SurvivalState *survival         = (SurvivalState *)calloc(1, sizeof(SurvivalState));
    VitaNetClient *net              = (VitaNetClient *)calloc(1, sizeof(VitaNetClient));

    if (!proc_world || !world || !villages || !journal || !survival || !net) {
        boot_log("2b: OOM calloc");
        sceKernelExitProcess(-1);
        return -1;
    }

    net->sock_fd = -1;
    uint32_t seed = (uint32_t)(sceKernelGetProcessTimeWide() & 0xFFFFFFFFu);
    if (seed == 0) seed = 42019u;

    PlayerState player;
    memset(&player, 0, sizeof(player));
    VitaFlashlight flashlight = {
        .color = { 1.0f, 0.86f, 0.64f },
        .intensity = 2.9f,
        .inner_cos = cosf(13.0f * 0.0174533f),
        .outer_cos = cosf(26.0f * 0.0174533f),
        .range = 34.0f,
        .enabled = true
    };
    setup_world_from_seed(seed, MODE_HARDCORE, proc_world, world, villages, journal, survival, &player, &flashlight);

    VitaAtmosphere atmo = {
        .fog_color   = { 0.004f, 0.007f, 0.014f },
        .fog_density = 0.072f,
        .frost_level = 0.2f,
        .time_sec    = 0.0f,
        .dawn_mix    = 0.0f
    };

    float proj[16], view[16], vp[16];
    build_perspective(proj, 64.0f, (float)VITA_SCREEN_W / (float)VITA_SCREEN_H, 0.12f, 48.0f);

    SaveUx0Data slot_cache[SAVE_UX0_MAX_SLOTS];
    bool slot_valid[SAVE_UX0_MAX_SLOTS];
    refresh_slot_summaries(slot_cache, slot_valid);

    char net_host[64];
    uint16_t net_port = 3000;
    char net_room[18];
    vita_net_load_config(net_host, sizeof(net_host), &net_port, net_room, sizeof(net_room));
    GameDifficultyMode online_diff = MODE_HARDCORE;
    uint32_t applied_net_seed = 0u;
    float net_sync_accum = 0.0f;

    GameScreenState screen = SCREEN_TITLE;
    int title_cursor = 0; /* 0: Hardcore, 1: Relajado, 2: Online Cross-Play, 3..5: Cargar Slot 1..3 */
    int pause_cursor = 0; /* 0: Reanudar, 1: Guardar ux0:data, 2: Volver al titulo */
    int active_save_slot = 1;
    uint32_t remodeled_mask = 0u;
    uint32_t achievements_mask = 0u;
    uint32_t playtime_sec = 0u;
    float play_accum = 0.0f;
    float autosave_timer = 0.0f;
    float toast_timer = 0.0f;
    bool dipped_below_15 = false;
    char toast_text[128] = "";
    char prompt_text[128] = "";
    const char *end_reason = "";

    /* Variables del minijuego final de conducción en Modo Relajado */
    float drive_x = 0.0f;
    float drive_progress = 0.0f;
    float drive_obs_x[10];
    float drive_obs_z[10];

    boot_log("3: entering loop");
    bool first_frame_logged = false;
    uint64_t prev_tick = sceKernelGetProcessTimeWide();

    while (true) {
        uint64_t now_tick = sceKernelGetProcessTimeWide();
        float dt = (float)(now_tick - prev_tick) / 1000000.0f;
        if (dt > 0.05f) dt = 0.05f;
        if (dt < 0.001f) dt = 0.001f;
        prev_tick = now_tick;
        atmo.time_sec += dt;
        if (toast_timer > 0.0f) toast_timer -= dt;

        VitaInputState input;
        vita_sensors_poll(&input, dt);
        prompt_text[0] = '\0';

        /* ================== LÓGICA POR PANTALLA ================== */
        if (screen == SCREEN_TITLE) {
            atmo.dawn_mix = 0.0f;
            player.yaw += dt * 0.16f;
            world_streamer_update(world, player.pos[0], player.pos[2], dt);

            if (input.btn_dpad_up) {
                title_cursor = (title_cursor + 5) % 6;
            }
            if (input.btn_dpad_down) {
                title_cursor = (title_cursor + 1) % 6;
            }
            if (title_cursor == 2 && (input.btn_dpad_left || input.btn_dpad_right)) {
                online_diff = (online_diff == MODE_HARDCORE) ? MODE_RELAXED : MODE_HARDCORE;
            }
            if (input.btn_interact) {
                if (title_cursor == 0 || title_cursor == 1) {
                    vita_net_disconnect(net);
                    seed = (uint32_t)(sceKernelGetProcessTimeWide() & 0xFFFFFFFFu) ^ 0xA531u;
                    remodeled_mask = 0u;
                    achievements_mask = 0u;
                    playtime_sec = 0u;
                    dipped_below_15 = false;
                    setup_world_from_seed(seed, (title_cursor == 0) ? MODE_HARDCORE : MODE_RELAXED,
                                          proc_world, world, villages, journal, survival, &player, &flashlight);
                    screen = SCREEN_PLAYING;
                    set_toast(toast_text, sizeof(toast_text), &toast_timer,
                              (title_cursor == 0) ? "MODO HARDCORE: 15:00 PARA LLEGAR AL HELICOPTERO!"
                                                  : "MODO RELAJADO: ENCUENTRA 5 PIEZAS Y REPARA 1 CAMIONETA");
                } else if (title_cursor == 2) {
                    vita_net_load_config(net_host, sizeof(net_host), &net_port, net_room, sizeof(net_room));
                    seed = (uint32_t)(sceKernelGetProcessTimeWide() & 0xFFFFFFFFu) ^ 0xC419u;
                    remodeled_mask = 0u;
                    achievements_mask = 0u;
                    playtime_sec = 0u;
                    dipped_below_15 = false;
                    applied_net_seed = seed;
                    net_sync_accum = 0.0f;
                    setup_world_from_seed(seed, online_diff, proc_world, world, villages, journal, survival, &player, &flashlight);
                    if (vita_net_connect(net, net_host, net_port, net_room, seed,
                                         online_diff == MODE_RELAXED ? "relaxed" : "hardcore")) {
                        screen = SCREEN_PLAYING;
                        set_toast(toast_text, sizeof(toast_text), &toast_timer,
                                  "CONECTANDO CROSS-PLAY CON WEB Y PS VITA...");
                    } else {
                        set_toast(toast_text, sizeof(toast_text), &toast_timer,
                                  "ERROR RED: REVISA UX0:DATA/SIERRANOCTURNA/ONLINE.CFG");
                    }
                } else {
                    vita_net_disconnect(net);
                    int s_idx = title_cursor - 2; /* 1..3 */
                    uint32_t loaded_seed = seed;
                    if (save_ux0_load_into_game(s_idx, &loaded_seed, player.pos, &player.yaw, &player.pitch,
                                                &flashlight.enabled, survival, journal,
                                                &remodeled_mask, &achievements_mask, &playtime_sec)) {
                        active_save_slot = s_idx;
                        seed = loaded_seed;
                        world_gen_init(proc_world, seed);
                        world_streamer_free(world);
                        world_streamer_init(world, proc_world);
                        village_manager_init_seeded(villages, proc_world);
                        village_manager_apply_remodel_mask(villages, remodeled_mask);
                        for (int t = 0; t < MAX_TRUCKS; ++t) {
                            proc_world->trucks[t].parts_installed = survival->truck_parts_installed[t];
                            proc_world->trucks[t].repaired = (proc_world->trucks[t].parts_installed >= 5);
                        }
                        screen = SCREEN_PLAYING;
                        set_toast(toast_text, sizeof(toast_text), &toast_timer, "PARTIDA CARGADA DESDE UX0:DATA");
                    } else {
                        set_toast(toast_text, sizeof(toast_text), &toast_timer, "RANURA VACIA EN UX0:DATA");
                    }
                }
            }
        } else if (screen == SCREEN_PLAYING) {
            play_accum += dt;
            if (play_accum >= 1.0f) {
                playtime_sec += 1u;
                play_accum -= 1.0f;
            }

            if (net->connected) {
                vita_net_poll(net, dt);
                if (net->seed_synced) {
                    net->seed_synced = false;
                    GameDifficultyMode srv_diff = (strcmp(net->difficulty, "relaxed") == 0) ? MODE_RELAXED : MODE_HARDCORE;
                    if (net->world_seed > 0u && (net->world_seed != applied_net_seed || survival->difficulty != srv_diff)) {
                        seed = net->world_seed;
                        applied_net_seed = seed;
                        setup_world_from_seed(seed, srv_diff, proc_world, world, villages, journal, survival, &player, &flashlight);
                    }
                    save_ux0_unlock_achievement(&achievements_mask, ACH_SQUAD_COMMS);
                    set_toast(toast_text, sizeof(toast_text), &toast_timer, "SALA CROSS-PLAY SINCRONIZADA");
                }
                if (net->trucks_dirty) {
                    net->trucks_dirty = false;
                    for (int t = 0; t < MAX_TRUCKS; ++t) {
                        proc_world->trucks[t].parts_installed = net->truck_parts[t];
                        proc_world->trucks[t].repaired = (net->truck_parts[t] >= 5);
                        survival->truck_parts_installed[t] = net->truck_parts[t];
                    }
                }
            }

            if (input.btn_pause) {
                pause_cursor = 0;
                screen = SCREEN_PAUSED;
            } else if (input.btn_journal) {
                screen = SCREEN_JOURNAL;
            } else {
                if (input.btn_dpad_left)  active_save_slot = (active_save_slot == 1) ? 3 : active_save_slot - 1;
                if (input.btn_dpad_right) active_save_slot = (active_save_slot % 3) + 1;
                if (input.btn_flashlight) flashlight.enabled = !flashlight.enabled;

                /* Giroscopio SixAxis + Stick derecho */
                float look_mul = input.btn_aim_slow ? 0.5f : 1.0f;
                player.yaw   += (input.look_x * 2.1f * look_mul + input.gyro_yaw_vel * 0.30f) * dt;
                player.pitch -= (input.look_y * 1.6f * look_mul + input.gyro_pitch_vel * 0.25f) * dt;
                if (player.pitch > 1.18f)  player.pitch = 1.18f;
                if (player.pitch < -1.18f) player.pitch = -1.18f;

                /* Hoguera con Cuadrado (2 madera, -50% frío) */
                if (input.btn_campfire && !journal->inspecting) {
                    float fx = player.pos[0] + sinf(player.yaw) * 2.4f;
                    float fz = player.pos[2] - cosf(player.yaw) * 2.4f;
                    float fp[3] = { fx, world_gen_sample_height(proc_world, fx, fz), fz };
                    if (survival_build(survival, BUILD_CAMPFIRE, fp, player.yaw) >= 0) {
                        if (net->connected) vita_net_send_build(net, "campfire", fp, player.yaw);
                        if (save_ux0_unlock_achievement(&achievements_mask, ACH_FIRST_FIRE)) {
                            set_toast(toast_text, sizeof(toast_text), &toast_timer, "LOGRO: PRIMERA LLAMA (-50% FRIO)");
                        } else {
                            set_toast(toast_text, sizeof(toast_text), &toast_timer, "HOGUERA ENCENDIDA (-50% FRIO)");
                        }
                    } else {
                        set_toast(toast_text, sizeof(toast_text), &toast_timer, "NECESITAS 2 DE MADERA PARA HOGUERA");
                    }
                }

                /* Construir o mejorar Refugio con Círculo (4 madera / 2 mejora) */
                if (input.btn_shelter && !journal->inspecting) {
                    if (survival_remodel_nearest(survival, player.pos, 4.5f)) {
                        uint8_t max_lvl = 1;
                        for (uint8_t i = 0; i < survival->structure_count; ++i) {
                            if (survival->structures[i].active && survival->structures[i].level > max_lvl)
                                max_lvl = survival->structures[i].level;
                        }
                        if (max_lvl >= 3) save_ux0_unlock_achievement(&achievements_mask, ACH_FORTRESS_LV3);
                        set_toast(toast_text, sizeof(toast_text), &toast_timer, "REFUGIO MEJORADO (+CALOR)");
                    } else {
                        float fx = player.pos[0] + sinf(player.yaw) * 3.8f;
                        float fz = player.pos[2] - cosf(player.yaw) * 3.8f;
                        float fp[3] = { fx, world_gen_sample_height(proc_world, fx, fz), fz };
                        if (survival_build(survival, BUILD_SHELTER, fp, player.yaw) >= 0) {
                            if (net->connected) vita_net_send_build(net, "shelter", fp, player.yaw);
                            save_ux0_unlock_achievement(&achievements_mask, ACH_FIRST_SHELTER);
                            set_toast(toast_text, sizeof(toast_text), &toast_timer, "REFUGIO CONSTRUIDO (NV1)");
                        } else {
                            set_toast(toast_text, sizeof(toast_text), &toast_timer, "NECESITAS 4 DE MADERA PARA REFUGIO");
                        }
                    }
                }

                /* Demoler estructura propia con D-Pad Abajo */
                if (input.btn_dpad_down && !journal->inspecting) {
                    if (survival_demolish_nearest(survival, player.pos, 4.2f)) {
                        set_toast(toast_text, sizeof(toast_text), &toast_timer, "ESTRUCTURA DEMOLIDA (+MADERA)");
                    }
                }

                if (journal->inspecting) {
                    clue_system_update_inspection(journal,
                                                  input.rear_touching ? input.rear_delta_x : input.look_x * dt * 0.8f,
                                                  input.rear_touching ? input.rear_delta_y : input.look_y * dt * 0.8f,
                                                  dt);
                    if (input.btn_interact) journal->inspecting = false;
                } else {
                    float floor_y = 0.0f;
                    GroundSurfaceType surf = village_check_player_surface(villages, player.pos[0], player.pos[2], &floor_y);
                    float base_speed = (surf == SURFACE_WOOD_FLOOR) ? 4.2f : 3.25f;
                    float speed = input.btn_sprint ? base_speed * 1.55f : base_speed;

                    float fwd_x = sinf(player.yaw),  fwd_z = -cosf(player.yaw);
                    float rgt_x = cosf(player.yaw),  rgt_z =  sinf(player.yaw);

                    float nx = player.pos[0] + (fwd_x * -input.move_y + rgt_x * input.move_x) * speed * dt;
                    float nz = player.pos[2] + (fwd_z * -input.move_y + rgt_z * input.move_x) * speed * dt;

                    village_resolve_collision(villages, survival, proc_world, &nx, &nz, 0.38f);
                    world_resolve_prop_collision(world, &nx, &nz, 0.38f);

                    float moved = sqrtf((nx - player.pos[0])*(nx - player.pos[0]) +
                                        (nz - player.pos[2])*(nz - player.pos[2]));
                    player.pos[0] = nx;
                    player.pos[2] = nz;
                    surf = village_check_player_surface(villages, nx, nz, &floor_y);
                    player.pos[1] = ((surf == SURFACE_WOOD_FLOOR)
                                     ? floor_y
                                     : world_gen_sample_height(proc_world, nx, nz)) + 1.72f;

                    if (surf == SURFACE_DEEP_SNOW) {
                        player.step_accum += moved;
                        if (player.step_accum >= 0.85f) {
                            player.step_accum = 0.0f;
                            world_add_footprint(world, nx, nz, player.yaw, player.next_foot_left);
                            player.next_foot_left = !player.next_foot_left;
                        }
                    }

                    /* Detectar calor en refugio habitado o cabaña remodelada */
                    bool in_warm = false;
                    for (uint8_t b = 0; b < villages->interior_count; ++b) {
                        const BuildingInterior *bi = &villages->interiors[b];
                        if ((bi->is_inhabited || bi->remodeled) &&
                            nx >= bi->min_x && nx <= bi->max_x && nz >= bi->min_z && nz <= bi->max_z) {
                            in_warm = true;
                        }
                    }
                    survival_update_cold(survival, dt, in_warm, player.pos);
                    if (survival->cold_bar <= 15.0f) dipped_below_15 = true;
                    if (dipped_below_15 && survival->cold_bar >= 80.0f) {
                        save_ux0_unlock_achievement(&achievements_mask, ACH_FROST_SURVIVOR);
                    }
                    if (survival->cold_bar <= 0.0f) {
                        end_reason = "HIPOTERMIA EN LA SIERRA";
                        screen = SCREEN_GAMEOVER;
                    }
                    if (survival->difficulty == MODE_HARDCORE && survival->hardcore_time_left_sec <= 0.0f) {
                        end_reason = "EL HELICOPTERO DESPEGO SIN TI (15:00)";
                        screen = SCREEN_GAMEOVER;
                    }

                    /* Detectar prompts cercanos e interacción con [X] */
                    int near_clue = -1;
                    for (uint8_t c = 0; c < journal->clue_count; ++c) {
                        if (journal->clues[c].collected) continue;
                        float dx = player.pos[0] - journal->clues[c].world_pos[0];
                        float dz = player.pos[2] - journal->clues[c].world_pos[2];
                        if (dx*dx + dz*dz <= 9.0f) { near_clue = c; break; }
                    }
                    int near_garm = -1;
                    for (int g = 0; g < MAX_GARMENTS; ++g) {
                        if (proc_world->garment_pickups[g].collected) continue;
                        float dx = player.pos[0] - proc_world->garment_pickups[g].pos[0];
                        float dz = player.pos[2] - proc_world->garment_pickups[g].pos[2];
                        if (dx*dx + dz*dz <= 9.0f) { near_garm = g; break; }
                    }
                    int near_part = -1;
                    for (int p = 0; p < MAX_TRUCK_PART_PICKUPS; ++p) {
                        if (proc_world->part_pickups[p].collected) continue;
                        float dx = player.pos[0] - proc_world->part_pickups[p].pos[0];
                        float dz = player.pos[2] - proc_world->part_pickups[p].pos[2];
                        if (dx*dx + dz*dz <= 9.0f) { near_part = p; break; }
                    }
                    int near_wood = -1;
                    for (int w = 0; w < MAX_TIMBER_PILES; ++w) {
                        if (proc_world->timber_piles[w].collected) continue;
                        float dx = player.pos[0] - proc_world->timber_piles[w].pos[0];
                        float dz = player.pos[2] - proc_world->timber_piles[w].pos[2];
                        if (dx*dx + dz*dz <= 9.0f) { near_wood = w; break; }
                    }
                    int near_truck = -1;
                    for (int t = 0; t < MAX_TRUCKS; ++t) {
                        float dx = player.pos[0] - proc_world->trucks[t].pos[0];
                        float dz = player.pos[2] - proc_world->trucks[t].pos[2];
                        if (dx*dx + dz*dz <= 16.0f) { near_truck = t; break; }
                    }
                    int near_remodel = village_find_remodelable_cabin(villages, player.pos, 6.2f);
                    float hdx = player.pos[0] - proc_world->helicopter_pos[0];
                    float hdz = player.pos[2] - proc_world->helicopter_pos[2];
                    bool near_heli = (hdx*hdx + hdz*hdz <= 25.0f);

                    if (near_heli && survival->difficulty == MODE_HARDCORE) {
                        snprintf(prompt_text, sizeof(prompt_text), "[X] SUBIR AL HELICOPTERO Y ESCAPAR");
                    } else if (near_truck >= 0 && survival->difficulty == MODE_RELAXED) {
                        if (proc_world->trucks[near_truck].repaired) {
                            snprintf(prompt_text, sizeof(prompt_text), "[X] CONDUCIR CAMIONETA %d HACIA EL PASO", near_truck + 1);
                        } else {
                            snprintf(prompt_text, sizeof(prompt_text), "[X] INSTALAR PIEZA EN CAMIONETA %d (%u/5)",
                                     near_truck + 1, (unsigned)proc_world->trucks[near_truck].parts_installed);
                        }
                    } else if (near_clue >= 0) {
                        snprintf(prompt_text, sizeof(prompt_text), "[X] RECOGER PISTA: %s", journal->clues[near_clue].title);
                    } else if (near_garm >= 0) {
                        snprintf(prompt_text, sizeof(prompt_text), "[X] EQUIPAR %s", k_garment_names[near_garm]);
                    } else if (near_part >= 0) {
                        snprintf(prompt_text, sizeof(prompt_text), "[X] RECOGER PIEZA MECANICA DE CAMIONETA");
                    } else if (near_wood >= 0) {
                        snprintf(prompt_text, sizeof(prompt_text), "[X] RECOGER MADERA (+4)");
                    } else if (near_remodel >= 0) {
                        snprintf(prompt_text, sizeof(prompt_text), "[X] REMODELAR %s (2 MADERA)", villages->interiors[near_remodel].name);
                    }

                    if (input.btn_interact) {
                        if (near_heli && survival->difficulty == MODE_HARDCORE) {
                            save_ux0_unlock_achievement(&achievements_mask, ACH_ESCAPE_MOUNTAIN);
                            save_ux0_write_slot(active_save_slot, seed, player.pos, player.yaw, player.pitch,
                                                flashlight.enabled, survival, journal,
                                                remodeled_mask, achievements_mask, playtime_sec);
                            end_reason = "EVACUACION EN HELICOPTERO COMPLETADA";
                            screen = SCREEN_VICTORY;
                        } else if (near_truck >= 0 && survival->difficulty == MODE_RELAXED) {
                            RustedTruck *tr = &proc_world->trucks[near_truck];
                            if (tr->repaired) {
                                /* Iniciar tramo final de conducción hacia el amanecer */
                                drive_x = 0.0f;
                                drive_progress = 0.0f;
                                for (int o = 0; o < 10; ++o) {
                                    drive_obs_x[o] = ((o % 3) - 1) * 2.2f;
                                    drive_obs_z[o] = 14.0f + (float)o * 9.5f;
                                }
                                screen = SCREEN_DRIVING;
                            } else if (survival->truck_parts_held > 0) {
                                survival->truck_parts_held--;
                                tr->parts_installed++;
                                survival->truck_parts_installed[near_truck] = tr->parts_installed;
                                if (net->connected) {
                                    vita_net_send_truck_install(net, near_truck, tr->parts_installed);
                                }
                                if (tr->parts_installed >= 5) {
                                    tr->repaired = true;
                                    save_ux0_unlock_achievement(&achievements_mask, ACH_TRUCK_MECHANIC);
                                    set_toast(toast_text, sizeof(toast_text), &toast_timer,
                                              "CAMIONETA REPARADA 5/5! PULSA [X] PARA CONDUCIR");
                                } else {
                                    set_toast(toast_text, sizeof(toast_text), &toast_timer, "PIEZA INSTALADA EN LA CAMIONETA");
                                }
                            } else {
                                set_toast(toast_text, sizeof(toast_text), &toast_timer,
                                          "NECESITAS PIEZAS DE CAMIONETA (CAJAS NARANJAS)");
                            }
                        } else if (near_clue >= 0 && clue_system_try_pickup(journal, player.pos, 3.2f) >= 0) {
                            if (journal->collected_count >= 4) {
                                save_ux0_unlock_achievement(&achievements_mask, ACH_FOUR_CLUES);
                            }
                        } else if (near_garm >= 0) {
                            proc_world->garment_pickups[near_garm].collected = true;
                            survival_equip_garment(survival, proc_world->garment_pickups[near_garm].kind);
                            int g_eq = 0;
                            for (int g = 0; g < MAX_GARMENTS; ++g) if (survival->garments_equipped[g]) g_eq++;
                            if (g_eq >= MAX_GARMENTS) save_ux0_unlock_achievement(&achievements_mask, ACH_FULL_GEAR);
                            set_toast(toast_text, sizeof(toast_text), &toast_timer, "PRENDA TERMICA EQUIPADA (-FRIO)");
                        } else if (near_part >= 0) {
                            proc_world->part_pickups[near_part].collected = true;
                            survival->truck_parts_held++;
                            set_toast(toast_text, sizeof(toast_text), &toast_timer, "PIEZA DE CAMIONETA RECOGIDA!");
                        } else if (near_wood >= 0) {
                            proc_world->timber_piles[near_wood].collected = true;
                            survival->timber_count += 4;
                            set_toast(toast_text, sizeof(toast_text), &toast_timer, "+4 MADERA ANADIDA");
                        } else if (near_remodel >= 0) {
                            bool dummy = false;
                            if (survival_remodel_abandoned(survival, &dummy)) {
                                villages->interiors[near_remodel].remodeled = true;
                                villages->interiors[near_remodel].is_inhabited = true;
                                remodeled_mask |= (1u << (uint32_t)near_remodel);
                                if (net->connected) {
                                    char bid[32];
                                    snprintf(bid, sizeof(bid), "cabin-%d", near_remodel);
                                    vita_net_send_remodel(net, bid);
                                }
                                save_ux0_unlock_achievement(&achievements_mask, ACH_REMODEL_CABIN);
                                set_toast(toast_text, sizeof(toast_text), &toast_timer,
                                          "CABANA REMODELADA: AHORA TIENE ESTUFA Y LUZ!");
                            } else {
                                set_toast(toast_text, sizeof(toast_text), &toast_timer,
                                          "NECESITAS 2 DE MADERA PARA REMODELAR");
                            }
                        } else {
                            int npc_idx = village_try_talk_npc(villages, player.pos, 3.2f);
                            if (npc_idx >= 0) {
                                const VillageNPC *npc = &villages->npcs[npc_idx];
                                set_toast(toast_text, sizeof(toast_text), &toast_timer,
                                          npc->dialogue_lines[npc->current_line]);
                            }
                        }
                    }
                }

                if (net->connected) {
                    net_sync_accum += dt;
                    if (net_sync_accum >= 0.085f) {
                        net_sync_accum = 0.0f;
                        uint8_t g_eq = 0;
                        for (int g = 0; g < MAX_GARMENTS; ++g) if (survival->garments_equipped[g]) g_eq++;
                        vita_net_send_move(net, player.pos, player.yaw, flashlight.enabled,
                                           survival->cold_bar, survival->timber_count, g_eq);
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
            }
        } else if (screen == SCREEN_PAUSED) {
            if (input.btn_pause || input.btn_shelter) {
                screen = SCREEN_PLAYING;
            }
            if (input.btn_dpad_up)   pause_cursor = (pause_cursor + 2) % 3;
            if (input.btn_dpad_down) pause_cursor = (pause_cursor + 1) % 3;
            if (input.btn_dpad_left)  active_save_slot = (active_save_slot == 1) ? 3 : active_save_slot - 1;
            if (input.btn_dpad_right) active_save_slot = (active_save_slot % 3) + 1;
            if (input.btn_interact) {
                if (pause_cursor == 0) {
                    screen = SCREEN_PLAYING;
                } else if (pause_cursor == 1) {
                    if (save_ux0_write_slot(active_save_slot, seed, player.pos, player.yaw, player.pitch,
                                            flashlight.enabled, survival, journal,
                                            remodeled_mask, achievements_mask, playtime_sec)) {
                        refresh_slot_summaries(slot_cache, slot_valid);
                        set_toast(toast_text, sizeof(toast_text), &toast_timer, "PARTIDA Y LOGROS GUARDADOS EN UX0:DATA");
                    } else {
                        set_toast(toast_text, sizeof(toast_text), &toast_timer, "ERROR AL ESCRIBIR UX0:DATA");
                    }
                } else {
                    vita_net_disconnect(net);
                    refresh_slot_summaries(slot_cache, slot_valid);
                    screen = SCREEN_TITLE;
                }
            }
        } else if (screen == SCREEN_JOURNAL) {
            if (input.btn_journal || input.btn_shelter || input.btn_pause) {
                screen = SCREEN_PLAYING;
            }
        } else if (screen == SCREEN_DRIVING) {
            /* Paso de montaña conduciendo camioneta reparada hacia el amanecer soleado (FIN) */
            float speed = 9.5f;
            drive_x += input.move_x * 6.0f * dt;
            if (drive_x < -4.0f) drive_x = -4.0f;
            if (drive_x >  4.0f) drive_x =  4.0f;
            drive_progress += dt / 24.0f;
            atmo.dawn_mix = fminf(1.0f, drive_progress);

            player.pos[0] = drive_x;
            player.pos[2] -= speed * dt;
            player.pos[1] = 2.0f;
            player.yaw = 0.0f;
            player.pitch = -0.08f;

            for (int o = 0; o < 10; ++o) {
                drive_obs_z[o] -= speed * dt;
                if (drive_obs_z[o] < -2.0f) {
                    drive_obs_z[o] += 95.0f;
                    drive_obs_x[o] = sinf(atmo.time_sec * 3.1f + (float)o) * 3.3f;
                }
                if (drive_obs_z[o] > 0.0f && drive_obs_z[o] < 1.8f &&
                    fabsf(drive_obs_x[o] - drive_x) < 1.15f) {
                    drive_progress = fmaxf(0.0f, drive_progress - 0.12f);
                    drive_obs_z[o] += 35.0f;
                    set_toast(toast_text, sizeof(toast_text), &toast_timer, "GOLPE CONTRA ROCA! ESQUIVA CON EL STICK");
                }
            }

            if (drive_progress >= 1.0f) {
                save_ux0_unlock_achievement(&achievements_mask, ACH_ESCAPE_MOUNTAIN);
                save_ux0_write_slot(active_save_slot, seed, player.pos, player.yaw, player.pitch,
                                    flashlight.enabled, survival, journal,
                                    remodeled_mask, achievements_mask, playtime_sec);
                end_reason = "FIN - SALISTE DEL VALLE AL AMANECER SOLEADO!";
                screen = SCREEN_VICTORY;
            }
        } else if (screen == SCREEN_VICTORY || screen == SCREEN_GAMEOVER) {
            if (input.btn_interact || input.btn_pause) {
                vita_net_disconnect(net);
                atmo.dawn_mix = 0.0f;
                refresh_slot_summaries(slot_cache, slot_valid);
                screen = SCREEN_TITLE;
            }
        }

        /* ================== RENDERIZADO 3D + HUD ================== */
        flashlight.pos[0] = player.pos[0] + cosf(player.yaw) * 0.24f;
        flashlight.pos[1] = player.pos[1] - 0.18f;
        flashlight.pos[2] = player.pos[2] + sinf(player.yaw) * 0.24f;
        flashlight.dir[0] = sinf(player.yaw) * cosf(player.pitch);
        flashlight.dir[1] = sinf(player.pitch);
        flashlight.dir[2] = -cosf(player.yaw) * cosf(player.pitch);

        village_gather_scene_lights(villages, survival, proc_world, player.pos, atmo.time_sec,
                                    atmo.point_lights, &atmo.point_light_count);
        build_camera_view(view, player.pos, player.yaw, player.pitch);

        VitaFrustum frustum;
        for (int c = 0; c < 4; ++c)
            for (int r = 0; r < 4; ++r)
                vp[c*4+r] = proj[0*4+r]*view[c*4+0] + proj[1*4+r]*view[c*4+1] +
                            proj[2*4+r]*view[c*4+2] + proj[3*4+r]*view[c*4+3];
        vita_frustum_extract(&frustum, vp);

        if (!first_frame_logged) boot_log("4: begin_frame");
        vita_renderer_set_lighting(&flashlight, &atmo);
        vita_renderer_begin_frame(view, proj);

        if (screen == SCREEN_DRIVING) {
            /* Dibujar paso nevado + rocas a esquivar + capó de la camioneta */
            vita_renderer_draw_box(player.pos[0], 0.0f, player.pos[2] - 25.0f, 12.0f, 0.2f, 80.0f, 0.0f,
                                   VITA_MAT_SNOW, 0.72f, 0.78f, 0.88f, 0.0f);
            for (int o = 0; o < 10; ++o) {
                vita_renderer_draw_box(drive_obs_x[o], 0.75f, player.pos[2] - drive_obs_z[o],
                                       1.5f, 1.4f, 1.5f, (float)o, VITA_MAT_METAL, 0.48f, 0.48f, 0.54f, 0.0f);
            }
            vita_renderer_draw_box(drive_x, 1.15f, player.pos[2] - 1.4f, 1.8f, 0.45f, 1.5f, 0.0f,
                                   VITA_MAT_METAL, 0.30f, 0.56f, 0.34f, 0.12f);
        } else {
            if (!first_frame_logged) boot_log("5: world_streamer_render");
            world_streamer_render(world, &frustum, player.pos, atmo.time_sec);
            if (!first_frame_logged) boot_log("6: village_render_scene");
            village_render_scene(villages, survival, proc_world, journal, net, player.pos, atmo.time_sec);
        }

        /* Overlays 2D según pantalla */
        if (screen == SCREEN_TITLE) {
            vita_ui_begin();
            vita_ui_rect(0.0f, 0.0f, 960.0f, 544.0f, 0.01f, 0.02f, 0.06f, 0.62f);
            vita_ui_rect(120.0f, 44.0f, 720.0f, 456.0f, 0.03f, 0.05f, 0.11f, 0.90f);
            vita_ui_rect_outline(120.0f, 44.0f, 720.0f, 456.0f, 2.0f, 0.35f, 0.65f, 0.95f, 0.95f);

            vita_ui_text(160.0f, 64.0f, 2.3f, 0.92f, 0.96f, 1.0f, 1.0f, "SIERRA NOCTURNA");
            vita_ui_text(162.0f, 98.0f, 1.2f, 0.55f, 0.80f, 1.0f, 1.0f,
                         "SUPERVIVENCIA EN VENTISCA - EDICION NATIVA PLAYSTATION VITA");

            char online_opt[96];
            snprintf(online_opt, sizeof(online_opt),
                     "ONLINE CROSS-PLAY (WEB/VITA): %s:%u [%s] (%s)",
                     net_host, (unsigned)net_port, net_room,
                     online_diff == MODE_RELAXED ? "RELAJADO" : "HARDCORE");

            const char *opts[3] = {
                "NUEVA PARTIDA OFFLINE: HARDCORE (15:00 HELICOPTERO)",
                "NUEVA PARTIDA OFFLINE: RELAJADO (5 PIEZAS / CAMIONETA)",
                online_opt
            };
            for (int i = 0; i < 3; ++i) {
                float y = 132.0f + (float)i * 40.0f;
                bool sel = (title_cursor == i);
                vita_ui_rect(155.0f, y, 650.0f, 34.0f,
                             sel ? 0.14f : 0.06f, sel ? 0.28f : 0.10f, sel ? 0.48f : 0.18f, 0.95f);
                if (sel) vita_ui_rect_outline(155.0f, y, 650.0f, 34.0f, 2.0f,
                                              (i == 2) ? 0.35f : 1.0f, (i == 2) ? 0.92f : 0.78f, (i == 2) ? 0.65f : 0.25f, 1.0f);
                vita_ui_text(170.0f, y + 10.0f, 1.28f,
                             (i == 2 && sel) ? 0.55f : 1.0f,
                             sel ? 0.95f : 0.82f,
                             (i == 2) ? 0.78f : (sel ? 0.50f : 0.92f), 1.0f,
                             "%s %s", sel ? ">" : " ", opts[i]);
            }

            vita_ui_text(160.0f, 262.0f, 1.25f, 0.65f, 0.85f, 1.0f, 1.0f,
                         "PARTIDAS GUARDADAS EN UX0:DATA/SIERRANOCTURNA/:");

            for (int s = 0; s < SAVE_UX0_MAX_SLOTS; ++s) {
                float y = 286.0f + (float)s * 40.0f;
                bool sel = (title_cursor == (3 + s));
                vita_ui_rect(155.0f, y, 650.0f, 34.0f,
                             sel ? 0.14f : 0.05f, sel ? 0.26f : 0.08f, sel ? 0.44f : 0.14f, 0.95f);
                if (sel) vita_ui_rect_outline(155.0f, y, 650.0f, 34.0f, 1.5f, 1.0f, 0.78f, 0.25f, 1.0f);
                if (slot_valid[s]) {
                    unsigned c_cnt = 0;
                    for (unsigned b = 0; b < 4; ++b) {
                        if ((slot_cache[s].clues_collected_mask >> b) & 1u) c_cnt++;
                    }
                    vita_ui_text(172.0f, y + 10.0f, 1.25f, 0.90f, 0.96f, 0.85f, 1.0f,
                                 "%s SLOT %d | %s | PISTAS:%u/4 | LOGROS:%u/10 | %us",
                                 sel ? ">" : " ", s + 1,
                                 slot_cache[s].difficulty == MODE_HARDCORE ? "HARDCORE" : "RELAJADO",
                                 c_cnt,
                                 (unsigned)slot_cache[s].achievement_count,
                                 (unsigned)slot_cache[s].saved_playtime_sec);
                } else {
                    vita_ui_text(172.0f, y + 10.0f, 1.25f, 0.55f, 0.62f, 0.75f, 0.9f,
                                 "%s SLOT %d | [RANURA VACIA EN UX0:DATA]", sel ? ">" : " ", s + 1);
                }
            }

            if (toast_timer > 0.0f) {
                vita_ui_text(160.0f, 424.0f, 1.25f, 1.0f, 0.55f, 0.35f, 1.0f, "%s", toast_text);
            }
            vita_ui_text(160.0f, 450.0f, 1.15f, 0.75f, 0.88f, 1.0f, 1.0f,
                         "[DPAD ARRIBA/ABAJO] ELEGIR  [IZQ/DER] MODO ONLINE  [CRUZ X] EMPEZAR");
            vita_ui_end();
        } else if (screen == SCREEN_PLAYING) {
            draw_hud_and_prompts(&player, survival, journal, villages, proc_world, net,
                                 prompt_text, toast_text, toast_timer,
                                 achievements_mask, active_save_slot, flashlight.enabled);
        } else if (screen == SCREEN_PAUSED) {
            vita_ui_begin();
            vita_ui_rect(0.0f, 0.0f, 960.0f, 544.0f, 0.01f, 0.02f, 0.05f, 0.78f);
            vita_ui_rect(140.0f, 68.0f, 680.0f, 412.0f, 0.03f, 0.06f, 0.12f, 0.95f);
            vita_ui_rect_outline(140.0f, 68.0f, 680.0f, 412.0f, 2.0f, 0.4f, 0.72f, 1.0f, 1.0f);
            vita_ui_text(172.0f, 90.0f, 2.0f, 0.95f, 0.98f, 1.0f, 1.0f, "PAUSA - PARTIDA INTACTA");
            vita_ui_text(172.0f, 128.0f, 1.25f, 0.70f, 0.88f, 1.0f, 1.0f,
                         "RANURA ACTIVA UX0:DATA/SIERRANOCTURNA/SLOT%d.SAV  [DPAD IZQ/DER]", active_save_slot);

            const char *popts[3] = {
                "REANUDAR PARTIDA",
                "GUARDAR PARTIDA Y LOGROS EN UX0:DATA",
                "VOLVER AL MENU PRINCIPAL"
            };
            for (int i = 0; i < 3; ++i) {
                float y = 160.0f + (float)i * 42.0f;
                bool sel = (pause_cursor == i);
                vita_ui_rect(170.0f, y, 620.0f, 34.0f,
                             sel ? 0.15f : 0.06f, sel ? 0.30f : 0.10f, sel ? 0.50f : 0.18f, 0.95f);
                vita_ui_text(186.0f, y + 9.0f, 1.35f, 1.0f, sel ? 0.90f : 0.85f, sel ? 0.45f : 0.95f, 1.0f,
                             "%s %s", sel ? ">" : " ", popts[i]);
            }

            vita_ui_text(172.0f, 298.0f, 1.25f, 1.0f, 0.82f, 0.35f, 1.0f,
                         "LOGROS VINCULADOS A ESTA PARTIDA (%u/10):", (unsigned)save_ux0_count_achievements(achievements_mask));
            for (int a = 0; a < ACH_COUNT; ++a) {
                bool ok = save_ux0_has_achievement(achievements_mask, (VitaAchievementId)a);
                float ax = (a < 5) ? 172.0f : 488.0f;
                float ay = 324.0f + (float)(a % 5) * 24.0f;
                vita_ui_text(ax, ay, 1.05f, ok ? 0.45f : 0.52f, ok ? 0.98f : 0.58f, ok ? 0.55f : 0.68f, 1.0f,
                             "%s %s", ok ? "[OK]" : "[  ]", k_ach_names[a]);
            }
            if (toast_timer > 0.0f) {
                vita_ui_text(172.0f, 452.0f, 1.25f, 0.45f, 0.95f, 0.65f, 1.0f, "%s", toast_text);
            }
            vita_ui_end();
        } else if (screen == SCREEN_JOURNAL) {
            vita_ui_begin();
            vita_ui_rect(80.0f, 48.0f, 800.0f, 448.0f, 0.03f, 0.05f, 0.11f, 0.94f);
            vita_ui_rect_outline(80.0f, 48.0f, 800.0f, 448.0f, 2.0f, 1.0f, 0.78f, 0.30f, 1.0f);
            vita_ui_text(106.0f, 68.0f, 1.8f, 1.0f, 0.85f, 0.38f, 1.0f, "DIARIO DE PISTAS Y ZONAS (SEMILLA %u)", (unsigned)seed);

            for (uint8_t c = 0; c < journal->clue_count; ++c) {
                float y = 110.0f + (float)c * 58.0f;
                const MountainClue *cl = &journal->clues[c];
                vita_ui_rect(104.0f, y, 752.0f, 48.0f, 0.06f, 0.10f, 0.18f, 0.9f);
                if (cl->collected) {
                    vita_ui_text(118.0f, y + 6.0f, 1.25f, 0.45f, 0.95f, 0.65f, 1.0f, "[ENCONTRADA] %s", cl->title);
                    vita_ui_text(118.0f, y + 25.0f, 1.1f, 0.85f, 0.92f, 1.0f, 1.0f,
                                 "%s", cl->secret_revealed ? cl->hidden_back_note : cl->front_note);
                } else {
                    float d = sqrtf((cl->world_pos[0]-player.pos[0])*(cl->world_pos[0]-player.pos[0]) +
                                    (cl->world_pos[2]-player.pos[2])*(cl->world_pos[2]-player.pos[2]));
                    vita_ui_text(118.0f, y + 14.0f, 1.25f, 0.70f, 0.76f, 0.88f, 1.0f,
                                 "[PENDIENTE] %s  -  DISTANCIA APROX: %d M", cl->title, (int)d);
                }
            }
            vita_ui_text(106.0f, 360.0f, 1.2f, 0.65f, 0.85f, 1.0f, 1.0f,
                         "ZONAS: EL PINO (%dM) | SAN ELIAS (%dM) | TORRE/HELICOPTERO (%dM)",
                         (int)sqrtf((proc_world->zones[1].x-player.pos[0])*(proc_world->zones[1].x-player.pos[0])+(proc_world->zones[1].z-player.pos[2])*(proc_world->zones[1].z-player.pos[2])),
                         (int)sqrtf((proc_world->zones[2].x-player.pos[0])*(proc_world->zones[2].x-player.pos[0])+(proc_world->zones[2].z-player.pos[2])*(proc_world->zones[2].z-player.pos[2])),
                         (int)sqrtf((proc_world->helicopter_pos[0]-player.pos[0])*(proc_world->helicopter_pos[0]-player.pos[0])+(proc_world->helicopter_pos[2]-player.pos[2])*(proc_world->helicopter_pos[2]-player.pos[2])));
            vita_ui_text(106.0f, 456.0f, 1.35f, 1.0f, 0.88f, 0.50f, 1.0f, "PULSA [SELECT] O [O] PARA CERRAR EL DIARIO");
            vita_ui_end();
        } else if (screen == SCREEN_DRIVING) {
            vita_ui_begin();
            vita_ui_rect(220.0f, 20.0f, 520.0f, 54.0f, 0.04f, 0.08f, 0.14f, 0.82f);
            vita_ui_text(240.0f, 28.0f, 1.4f, 1.0f, 0.90f, 0.45f, 1.0f,
                         "PASO DE MONTANA - ESQUIVA ROCAS CON STICK IZQ (%d%%)", (int)(drive_progress * 100.0f));
            vita_ui_rect(240.0f, 54.0f, 480.0f, 10.0f, 0.12f, 0.16f, 0.22f, 1.0f);
            vita_ui_rect(240.0f, 54.0f, 480.0f * drive_progress, 10.0f, 1.0f, 0.78f, 0.24f, 1.0f);
            if (toast_timer > 0.0f) {
                vita_ui_text(250.0f, 480.0f, 1.4f, 1.0f, 0.40f, 0.35f, 1.0f, "%s", toast_text);
            }
            vita_ui_end();
        } else if (screen == SCREEN_VICTORY || screen == SCREEN_GAMEOVER) {
            bool win = (screen == SCREEN_VICTORY);
            vita_ui_begin();
            vita_ui_rect(140.0f, 110.0f, 680.0f, 320.0f, 0.03f, 0.05f, 0.10f, 0.94f);
            vita_ui_rect_outline(140.0f, 110.0f, 680.0f, 320.0f, 2.5f,
                                 win ? 1.0f : 0.95f, win ? 0.80f : 0.28f, win ? 0.25f : 0.28f, 1.0f);
            vita_ui_text(180.0f, 145.0f, 2.2f, win ? 1.0f : 0.95f, win ? 0.85f : 0.32f, win ? 0.32f : 0.32f, 1.0f,
                         win ? "FIN - SUPERVIVENCIA COMPLETADA!" : "HAS CAIDO EN LA VENTISCA");
            vita_ui_text(180.0f, 205.0f, 1.45f, 0.90f, 0.95f, 1.0f, 1.0f, "%s", end_reason);
            vita_ui_text(180.0f, 255.0f, 1.35f, 0.75f, 0.90f, 1.0f, 1.0f,
                         "PISTAS: %u/4   LOGROS EN ESTA PARTIDA: %u/10   TIEMPO: %us",
                         (unsigned)journal->collected_count,
                         (unsigned)save_ux0_count_achievements(achievements_mask),
                         (unsigned)playtime_sec);
            vita_ui_text(180.0f, 375.0f, 1.45f, 1.0f, 0.88f, 0.45f, 1.0f,
                         "PULSA [CRUZ X] PARA VOLVER AL MENU PRINCIPAL");
            vita_ui_end();
        }

        if (!first_frame_logged) boot_log("7: end_frame");
        vita_renderer_end_frame();
        if (!first_frame_logged) {
            boot_log("8: frame 1 OK");
            first_frame_logged = true;
        }
    }

    vita_net_disconnect(net);
    world_streamer_free(world);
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
