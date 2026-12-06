#include "clue_system.h"
#include <math.h>
#include <string.h>

void clue_system_init(ClueJournal *j) {
    memset(j, 0, sizeof(ClueJournal));

    j->clue_count = 4;
    j->clues[0] = (MountainClue){
        .id = 0, .prop_type = CLUE_TYPE_RECORDER,
        .title = "GRABADORA EQUIPO 4",
        .front_note = "CINTA ATASCADA POR EL HIELO. HABLAN DE UNA VENTISCA SUBITA.",
        .hidden_back_note = "REVERSO: FRECUENCIA RESCATE 148.6 MHZ - TORRE NORTE.",
        .world_pos = { -6.5f, 0.0f, -14.0f },
        .unlocks_beacon_stage = 1
    };
    j->clues[1] = (MountainClue){
        .id = 1, .prop_type = CLUE_TYPE_MAP_SCRAP,
        .title = "CARTA TOPOGRAFICA",
        .front_note = "MARCA EL ALMACEN EL PINO Y LA RUTA AL REFUGIO HABITADO.",
        .hidden_back_note = "A LAPIZ: EL PUENTE COLAPSO. SIGUE LAS LUCES AMBAR.",
        .world_pos = { 10.0f, 0.0f, -26.0f },
        .unlocks_beacon_stage = 2
    };
    j->clues[2] = (MountainClue){
        .id = 2, .prop_type = CLUE_TYPE_PHOTOGRAPH,
        .title = "POLAROID DEL VALLE",
        .front_note = "TU ROSTRO JUNTO AL HELICOPTERO ANTES DEL IMPACTO NOCTURNO.",
        .hidden_back_note = "REVERSO: LAS CAMIONETAS TIENEN PIEZAS EN LAS CABANAS.",
        .world_pos = { -4.0f, 0.0f, -44.0f },
        .unlocks_beacon_stage = 2
    };
    j->clues[3] = (MountainClue){
        .id = 3, .prop_type = CLUE_TYPE_CABIN_KEY,
        .title = "LLAVE DE LA TORRE",
        .front_note = "LLAVE HELADA CON LLAVERO NARANJA DE EMERGENCIA.",
        .hidden_back_note = "GRABADO: REFUGIO #07 - COMPUERTA DE EVACUACION.",
        .world_pos = { 6.0f, 0.0f, -64.0f },
        .unlocks_beacon_stage = 3
    };
}

void clue_system_place_near_zones(ClueJournal *j, const float zone_positions[4][3]) {
    if (!j || !zone_positions) return;
    for (uint8_t i = 0; i < 4 && i < j->clue_count; ++i) {
        j->clues[i].world_pos[0] = zone_positions[i][0];
        j->clues[i].world_pos[1] = zone_positions[i][1];
        j->clues[i].world_pos[2] = zone_positions[i][2];
    }
}

int clue_system_try_pickup(ClueJournal *j, const float player_pos[3], float radius) {
    float r2 = radius * radius;
    for (uint8_t i = 0; i < j->clue_count; ++i) {
        if (j->clues[i].collected) continue;
        float dx = player_pos[0] - j->clues[i].world_pos[0];
        float dz = player_pos[2] - j->clues[i].world_pos[2];
        if ((dx * dx + dz * dz) <= r2) {
            j->clues[i].collected = true;
            j->collected_count++;
            if (j->clues[i].unlocks_beacon_stage > j->beacon_stage) {
                j->beacon_stage = j->clues[i].unlocks_beacon_stage;
            }
            j->inspecting = true;
            j->active_clue_idx = i;
            j->inspect_yaw = 0.0f;
            j->inspect_pitch = 0.0f;
            return i;
        }
    }
    return -1;
}

void clue_system_update_inspection(ClueJournal *j, float rear_dx, float rear_dy, float dt) {
    if (!j->inspecting) return;
    (void)dt;

    j->inspect_yaw   += rear_dx * 4.5f;
    j->inspect_pitch += rear_dy * 3.2f;

    float norm_yaw = fabsf(fmodf(j->inspect_yaw, 6.28318f));
    if (norm_yaw > 2.2f && norm_yaw < 4.1f) {
        j->clues[j->active_clue_idx].secret_revealed = true;
    }
}

bool clue_system_can_reach_home(const ClueJournal *j) {
    return (j->collected_count >= 3 && j->beacon_stage >= 3);
}
