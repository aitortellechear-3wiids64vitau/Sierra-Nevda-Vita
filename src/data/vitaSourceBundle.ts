import type { ClueItem } from '../types/vita';

export interface VitaSourceFile {
  path: string;
  language: 'c' | 'cmake' | 'cg' | 'yaml';
  summary: string;
  content: string;
}

export const INITIAL_CLUES: ClueItem[] = [
  {
    id: 'clue-map',
    index: 1,
    type: 'map',
    title: 'Carta Topográfica del Guarda',
    locationLabel: 'Cabaña del Guardabosques (Interior)',
    worldPos: [10.0, 0, -28.0],
    indoors: true,
    frontNote:
      'Mapa doblado sobre el escritorio polvoriento. Marca los asentamientos generados en esta semilla alrededor de la cordillera.',
    hiddenBackNote:
      'Nota a lápiz en el reverso: "Almacén El Pino al otro lado del valle. Ahí dejamos la grabadora detrás del mostrador".',
    beaconStage: 1,
    collected: false,
    secretRevealed: false,
  },
  {
    id: 'clue-recorder',
    index: 2,
    type: 'recorder',
    title: 'Grabadora del Equipo 4',
    locationLabel: 'Almacén El Pino · Detrás del mostrador',
    worldPos: [-12.2, 0, -42.3],
    indoors: true,
    frontNote:
      'Cinta magnética helada. Se escucha el impacto contra la ladera y el zumbido del viento antes de perder la señal.',
    hiddenBackNote:
      'Etiqueta naranja trasera: "Frecuencia rescate 148.6 MHz · Seguir las luces cálidas de Valle de San Elías".',
    beaconStage: 1,
    collected: false,
    secretRevealed: false,
  },
  {
    id: 'clue-photo',
    index: 3,
    type: 'photograph',
    title: 'Fotografía Polaroid',
    locationLabel: 'Desfiladero del Mirador (Exterior)',
    worldPos: [-4.5, 0, -61.0],
    indoors: false,
    frontNote:
      'Tu propio rostro junto al helicóptero accidentado momentos antes de que la ventisca cerrara la cordillera.',
    hiddenBackNote:
      'Reverso manuscrito: "Si nos separamos, busca un refugio habitado con generador y pide la llave de la torre".',
    beaconStage: 2,
    collected: false,
    secretRevealed: false,
  },
  {
    id: 'clue-key',
    index: 4,
    type: 'key',
    title: 'Llave de la Torre de Radio',
    locationLabel: 'Refugio Activo — Valle de San Elías',
    worldPos: [15.8, 0, -87.4],
    indoors: true,
    frontNote:
      'Llave de latón frío con llavero naranja entregada en el refugio. Abre el repetidor de la cresta alta.',
    hiddenBackNote:
      'Grabado en el metal: "TORRE #07 · TRANSMISIÓN DE EVACUACIÓN 148.6 MHz".',
    beaconStage: 3,
    collected: false,
    secretRevealed: false,
  },
];

export const VITA_SOURCE_FILES: VitaSourceFile[] = [
  {
    path: '.github/workflows/build-psvita.yml',
    language: 'yaml',
    summary: 'Workflow GitHub Actions oficial con vitasdk/vitasdk:latest para compilar SierraNocturna.vpk.',
    content: `name: Build PlayStation Vita VPK

on:
  push:
    branches: [ main, master ]
  pull_request:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build-vpk:
    runs-on: ubuntu-latest
    container:
      image: vitasdk/vitasdk:latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Configure CMake with VitaSDK toolchain
        run: |
          mkdir -p psvita/build
          cd psvita/build
          cmake .. -DCMAKE_BUILD_TYPE=Release

      - name: Compile ELF, SELF and VPK package
        run: |
          cd psvita/build
          make -j$(nproc)

      - name: Upload SierraNocturna.vpk artifact
        uses: actions/upload-artifact@v4
        with:
          name: SierraNocturna-PSVita-VPK
          path: psvita/build/SierraNocturna.vpk
          if-no-files-found: error`,
  },
  {
    path: 'psvita/CMakeLists.txt',
    language: 'cmake',
    summary: 'Configuración VitaSDK con NEON/hard-float, SceNet Cross-Play y empaquetado VPK sin errores.',
    content: `cmake_minimum_required(VERSION 3.10)
project(SierraNocturna LANGUAGES C CXX)
include("\${VITASDK}/share/vita.cmake" REQUIRED)

set(VITA_APP_NAME "Sierra Nocturna")
set(VITA_TITLEID  "SNOC00001")
set(CMAKE_C_FLAGS "\${CMAKE_C_FLAGS} -O3 -mfloat-abi=hard -mfpu=neon -ffast-math -Wall")

add_executable(\${PROJECT_NAME}
  src/main.c
  src/gfx/vita_renderer.c
  src/world/terrain_chunk.c
  src/world/world_gen.c
  src/world/village_interior.c
  src/input/vita_sensors.c
  src/game/clue_system.c
  src/game/survival_build.c
  src/game/save_ux0.c
  src/net/vita_net.c
)

set_target_properties(\${PROJECT_NAME} PROPERTIES LINKER_LANGUAGE CXX)

target_link_libraries(\${PROJECT_NAME}
  vitaGL vitashark SceShaccCgExt SceShaccCg_stub taihen_stub
  SceGxm_stub SceDisplay_stub SceCtrl_stub SceTouch_stub
  SceMotion_stub SceNet_stub SceNetCtl_stub SceAudio_stub
  SceAppMgr_stub SceCommonDialog_stub ScePower_stub
  SceSysmodule_stub SceKernelDmacMgr_stub mathneon stdc++ m
)

vita_create_self(\${PROJECT_NAME}.self \${PROJECT_NAME} UNSAFE)
vita_create_vpk(\${PROJECT_NAME}.vpk \${VITA_TITLEID} \${PROJECT_NAME}.self
  VERSION 01.00 NAME \${VITA_APP_NAME}
  FILE \${CMAKE_CURRENT_SOURCE_DIR}/assets/shaders/snow_terrain.cg assets/shaders/snow_terrain.cg
)`,
  },
  {
    path: 'psvita/src/main.c',
    language: 'c',
    summary: 'Bucle principal: guardado ux0:data/SierraNocturna/, logros por partida, colisión sólida y Cross-Play.',
    content: `#include <math.h>
#include <psp2/kernel/processmgr.h>
#include "gfx/vita_renderer.h"
#include "world/terrain_chunk.h"
#include "world/world_gen.h"
#include "world/village_interior.h"
#include "input/vita_sensors.h"
#include "game/clue_system.h"
#include "game/survival_build.h"
#include "game/save_ux0.h"
#include "net/vita_net.h"

int main(void) {
    vita_renderer_init();
    vita_sensors_init();
    save_ux0_ensure_dir();

    uint32_t seed = (uint32_t)(sceKernelGetProcessTimeWide() & 0xFFFFFFFFu);
    ProceduralWorldSeed proc_world;
    WorldStreamer world;     world_streamer_init(&world);
    VillageManager villages; village_manager_init(&villages);
    ClueJournal journal;     clue_system_init(&journal);
    SurvivalState survival;  survival_init(&survival);
    VitaNetClient net = { .sock_fd = -1, .connected = false };

    float pos[3] = { 0.0f, 0.0f, 0.0f }, yaw = 0.0f, pitch = -0.05f;
    bool flash_on = true;
    uint32_t remodeled_mask = 0u, achievements_mask = 0u, playtime_sec = 0u;

    if (!save_ux0_load_into_game(1, &seed, pos, &yaw, &pitch, &flash_on,
                                 &survival, &journal, &remodeled_mask, &achievements_mask, &playtime_sec)) {
        world_gen_init(&proc_world, seed);
        pos[1] = world_gen_sample_height(&proc_world, 0.0f, 0.0f) + 1.72f;
    } else {
        world_gen_init(&proc_world, seed);
    }

    while (1) {
        // ... delta time e input ...
        if (!journal.inspecting) {
            float floor_y = 0.0f;
            GroundSurfaceType surf = village_check_player_surface(&villages, pos[0], pos[2], &floor_y);
            float spd = ((surf == SURFACE_WOOD_FLOOR) ? 3.5f : 2.55f);
            float nx = pos[0] + (sinf(yaw) * -input.move_y + cosf(yaw) * input.move_x) * spd * dt;
            float nz = pos[2] + (-cosf(yaw) * -input.move_y + sinf(yaw) * input.move_x) * spd * dt;
            village_resolve_collision(&villages, &survival, &nx, &nz, 0.38f);
            pos[0] = nx; pos[2] = nz;
            surf = village_check_player_surface(&villages, nx, nz, &floor_y);
            pos[1] = (surf == SURFACE_WOOD_FLOOR ? floor_y : world_gen_sample_height(&proc_world, nx, nz)) + 1.72f;
            survival_update_cold(&survival, dt, villages.player_indoors, pos);
        }
        if (net.connected) {
            vita_net_send_move(&net, pos, yaw, flash_on, survival.cold_bar, survival.timber_count, 0);
            vita_net_poll(&net, dt);
        }
        vita_renderer_end_frame();
    }
}`,
  },
  {
    path: 'psvita/src/game/save_ux0.c',
    language: 'c',
    summary: 'Guardado nativo en ux0:data/SierraNocturna/slot%d.sav con máscara de logros vinculados a cada partida.',
    content: `#include "save_ux0.h"
#include <psp2/io/fcntl.h>
#include <psp2/io/stat.h>

void save_ux0_ensure_dir(void) {
    sceIoMkdir("ux0:data", 0777);
    sceIoMkdir(SAVE_UX0_DIR, 0777);
}

bool save_ux0_write_slot(int slot_idx, uint32_t world_seed, const float player_pos[3],
                         float yaw, float pitch, bool flashlight_on,
                         const SurvivalState *survival, const ClueJournal *journal,
                         uint32_t remodeled_mask, uint32_t achievements_mask, uint32_t playtime_sec) {
    save_ux0_ensure_dir();
    SaveUx0Data data = {0};
    data.magic = SAVE_UX0_MAGIC;
    data.version = SAVE_UX0_VERSION;
    data.world_seed = world_seed;
    data.cold_bar = survival->cold_bar;
    data.timber_count = survival->timber_count;
    data.remodeled_buildings_mask = remodeled_mask;
    data.achievements_mask = achievements_mask; // Logros aislados por partida guardada
    data.saved_playtime_sec = playtime_sec;
    // ... copia estructuras, prendas, pistas y piezas de camioneta ...

    char path[128];
    save_ux0_build_path(slot_idx, path, sizeof(path));
    SceUID fd = sceIoOpen(path, SCE_O_WRONLY | SCE_O_CREAT | SCE_O_TRUNC, 0777);
    if (fd < 0) return false;
    int written = sceIoWrite(fd, &data, sizeof(data));
    sceIoClose(fd);
    return written == (int)sizeof(data);
}`,
  },
  {
    path: 'psvita/src/world/village_interior.c',
    language: 'c',
    summary: 'Colisiones sólidas con push-out AABB/OBB en paredes de refugios, puertas abiertas, mobiliario y construcciones.',
    content: `void village_resolve_collision(const VillageManager *vm, const SurvivalState *surv,
                               float *px, float *pz, float radius) {
    for (int pass = 0; pass < 2; ++pass) {
        for (uint8_t i = 0; i < vm->interior_count; ++i) {
            collide_building_interior(&vm->interiors[i], px, pz, radius, true);
        }
        if (surv) {
            for (uint8_t i = 0; i < surv->structure_count; ++i) {
                const BuiltStructure *st = &surv->structures[i];
                if (!st->active) continue;
                if (st->kind == BUILD_CAMPFIRE)
                    test_push_circle(px, pz, radius, st->pos[0], st->pos[2], 0.56f, true);
                else if (st->kind == BUILD_SHELTER)
                    collide_built_shelter(st, px, pz, radius, true);
            }
        }
    }
}`,
  },
  {
    path: 'psvita/src/world/world_gen.c',
    language: 'c',
    summary: 'Generador procedural 360° por semilla xorshift32 con mesetas niveladas para cada asentamiento.',
    content: `void world_gen_init(ProceduralWorldSeed *ws, uint32_t seed) {
    memset(ws, 0, sizeof(ProceduralWorldSeed));
    ws->seed = seed ? seed : 133742u;
    uint32_t rng = ws->seed;
    ws->offset_x = (world_gen_rand_float(&rng) - 0.5f) * 800.0f;
    ws->offset_z = (world_gen_rand_float(&rng) - 0.5f) * 800.0f;

    const GeneratedZoneKind kinds[6] = {
        ZONE_ABANDONED_VILLAGE, ZONE_SUPPLY_STORE, ZONE_INHABITED_REFUGE,
        ZONE_ABANDONED_VILLAGE, ZONE_INHABITED_REFUGE, ZONE_RADIO_TOWER
    };
    ws->zone_count = 6;
    for (uint8_t i = 0; i < 6; ++i) {
        float angle = ((float)i / 6.0f) * 6.28318f + (world_gen_rand_float(&rng) - 0.5f) * 0.65f;
        float dist  = (i == 5) ? (125.0f + world_gen_rand_float(&rng) * 35.0f)
                               : (38.0f + world_gen_rand_float(&rng) * 95.0f);
        ws->zones[i].kind  = kinds[i];
        ws->zones[i].x     = cosf(angle) * dist;
        ws->zones[i].z     = sinf(angle) * dist;
        ws->zones[i].rot_y = world_gen_rand_float(&rng) * 6.28318f;
    }
}`,
  },
  {
    path: 'psvita/src/game/survival_build.c',
    language: 'c',
    summary: 'Barra de frío, modos Hardcore/Relaxed, 4 prendas, hogueras (-50%) y remodelación barata de cabañas abandonadas.',
    content: `void survival_update_cold(SurvivalState *s, float dt, bool in_inhabited_refuge, const float player_pos[3]) {
    if (s->difficulty == MODE_HARDCORE && s->hardcore_time_left_sec > 0.0f)
        s->hardcore_time_left_sec = fmaxf(0.0f, s->hardcore_time_left_sec - dt);
    s->in_warm_refuge = in_inhabited_refuge;
    s->near_campfire = false;
    bool inside_built_shelter = false;
    uint8_t shelter_lvl = 0;

    for (uint8_t i = 0; i < s->structure_count; ++i) {
        const BuiltStructure *st = &s->structures[i];
        if (!st->active) continue;
        float dx = player_pos[0] - st->pos[0], dz = player_pos[2] - st->pos[2];
        float d2 = dx * dx + dz * dz;
        if (st->kind == BUILD_CAMPFIRE && d2 <= 49.0f) s->near_campfire = true;
        else if (st->kind == BUILD_SHELTER && d2 <= 12.25f) {
            inside_built_shelter = true;
            if (st->level > shelter_lvl) shelter_lvl = st->level;
        }
    }

    if (in_inhabited_refuge || (inside_built_shelter && shelter_lvl >= 3)) {
        s->cold_bar = fminf(100.0f, s->cold_bar + dt * 6.5f);
        return;
    }

    float drain = 1.65f;
    if (s->garments_equipped[GARMENT_THERMAL_COAT])    drain *= 0.72f;
    if (s->garments_equipped[GARMENT_WOOL_BEANIE])     drain *= 0.84f;
    if (s->garments_equipped[GARMENT_WIND_GLOVES])     drain *= 0.86f;
    if (s->garments_equipped[GARMENT_INSULATED_BOOTS]) drain *= 0.83f;
    if (inside_built_shelter) drain *= (shelter_lvl >= 2) ? 0.45f : 0.65f;
    if (s->near_campfire) drain *= 0.50f; // Reducción exacta del 50%

    s->cold_bar = fmaxf(0.0f, s->cold_bar - drain * dt);
}

bool survival_remodel_abandoned(SurvivalState *s, bool *already_remodeled) {
    if (!already_remodeled || *already_remodeled || s->timber_count < 2) return false;
    s->timber_count -= 2; // Cuesta la mitad que construir un refugio desde cero (4 mad.)
    *already_remodeled = true;
    return true;
}`,
  },
  {
    path: 'psvita/src/net/vita_net.c',
    language: 'c',
    summary: 'Cliente WebSocket SceNet para Cross-Play PS Vita ↔ Web con sincronización de sala, 5 piezas de camioneta, chat, estructuras y remodelación.',
    content: `void vita_net_send_move(VitaNetClient *net, const float pos[3], float yaw, bool flashlight_on,
                        float cold_bar, uint16_t timber_count, uint8_t garments_count) {
    if (!net->connected) return;
    char msg[224];
    snprintf(msg, sizeof(msg),
             "{\\"type\\":\\"player:move\\",\\"x\\":%.2f,\\"y\\":%.2f,\\"z\\":%.2f,\\"yaw\\":%.2f,"
             "\\"flashlightOn\\":%s,\\"coldBar\\":%.1f,\\"timber\\":%u,\\"garmentsCount\\":%u}",
             pos[0], pos[1], pos[2], yaw, flashlight_on ? "true" : "false",
             cold_bar, (unsigned)timber_count, (unsigned)garments_count);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_remodel(VitaNetClient *net, const char *building_id) {
    if (!net->connected || !building_id) return;
    char msg[128];
    snprintf(msg, sizeof(msg), "{\\"type\\":\\"building:remodel\\",\\"buildingId\\":\\"%.48s\\"}", building_id);
    ws_send_text_masked(net->sock_fd, msg);
}

void vita_net_send_chat(VitaNetClient *net, const char *author, const char *text) {
    if (!net->connected || !text || !text[0]) return;
    char msg[320];
    snprintf(msg, sizeof(msg), "{\\"type\\":\\"chat:send\\",\\"author\\":\\"%.20s\\",\\"text\\":\\"%.200s\\"}",
             author ? author : "PS Vita", text);
    ws_send_text_masked(net->sock_fd, msg);
}`,
  },
  {
    path: 'psvita/assets/shaders/snow_terrain.cg',
    language: 'cg',
    summary: 'Shader Cg en penumbra extrema (0.002 ambiente), linterna cónica, 4 luces cálidas y niebla Exp2.',
    content: `half4 main_fs(VSOut IN) : COLOR {
    half4 albedo = (half4)tex2D(u_AlbedoMap, IN.uv);
    half3 nSample = (half3)tex2D(u_NormalMap, IN.uv).xyz * 2.0h - 1.0h;
    half3 N = normalize(IN.worldT * nSample.x + IN.worldB * nSample.y + IN.worldN * nSample.z);

    // Oscuridad nocturna casi total sin linterna ni hogueras
    half3 color = half3(0.002h, 0.004h, 0.008h) * albedo.rgb;
    half3 V = normalize((half3)(u_CamPos - IN.worldPos));

    float3 toFrag = IN.worldPos - u_FlashPos;
    float dist = length(toFrag);
    half3 L = (half3)(-toFrag / max(dist, 0.001));
    half spot = smoothstep((half)u_FlashParams.z, (half)u_FlashParams.y, dot(-L, normalize((half3)u_FlashDir)));
    half atten = saturate(1.0h - (half)(dist / u_FlashParams.w));
    atten *= atten;
    color += half3(1.0h, 0.84h, 0.62h) * (half)u_FlashParams.x *
             (albedo.rgb * max(dot(N, L), 0.0h) + pow(max(dot(N, normalize(L + V)), 0.0h), 46.0h) * 0.6h) * spot * atten;

    float camDist = length(u_CamPos - IN.worldPos);
    half fogFac = 1.0h - exp(-(half)(camDist * camDist * u_FogDensity * u_FogDensity));
    return half4(lerp(color, (half3)u_FogColor, saturate(fogFac)), 1.0h);
}`,
  },
];
