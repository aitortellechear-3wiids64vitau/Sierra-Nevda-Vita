#include "clue_system.h"
#include <math.h>
#include <string.h>

void clue_system_init(ClueJournal *j) {
    memset(j, 0, sizeof(ClueJournal));

    j->clue_count = 4;
    j->clues[0] = (MountainClue){
        .id = 0, .prop_type = CLUE_TYPE_RECORDER,
        .title = "Grabadora del Equipo 4",
        .front_note = "Cinta atascada por el hielo. Alguien habla de una tormenta repentina.",
        .hidden_back_note = "Etiqueta trasera: 'Frecuencia rescate: 148.6 MHz - Sector Mirador Norte'.",
        .world_pos = { -6.5f, 0.0f, -18.0f },
        .unlocks_beacon_stage = 1
    };
    j->clues[1] = (MountainClue){
        .id = 1, .prop_type = CLUE_TYPE_MAP_SCRAP,
        .title = "Carta Topográfica Rasgada",
        .front_note = "Muestra un sendero marcado en rojo hacia una cabaña forestal.",
        .hidden_back_note = "Anotación a lápiz: 'El puente colapsó. Sigue los cables hasta el repetidor'.",
        .world_pos = { 12.0f, 0.0f, -46.0f },
        .unlocks_beacon_stage = 2
    };
    j->clues[2] = (MountainClue){
        .id = 2, .prop_type = CLUE_TYPE_PHOTOGRAPH,
        .title = "Fotografía Polaroid",
        .front_note = "Tu propio rostro junto a un helicóptero de rescate antes del impacto.",
        .hidden_back_note = "Reverso: 'Si nos separamos, enciende la baliza de la cumbre oeste'.",
        .world_pos = { -4.0f, 0.0f, -74.0f },
        .unlocks_beacon_stage = 2
    };
    j->clues[3] = (MountainClue){
        .id = 3, .prop_type = CLUE_TYPE_CABIN_KEY,
        .title = "Llave de la Torre de Radio",
        .front_note = "Acero helado con un llavero naranja de emergencia.",
        .hidden_back_note = "Grabado en el metal: 'REFUGIO #07 - COMPUERTA DE EVACUACIÓN'.",
        .world_pos = { 6.0f, 0.0f, -104.0f },
        .unlocks_beacon_stage = 3
    };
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

    // El panel táctil trasero rota el objeto 3D frente a la linterna del jugador
    j->inspect_yaw   += rear_dx * 4.5f;
    j->inspect_pitch += rear_dy * 3.2f;

    // Cuando el jugador gira el objeto ~150 grados para ver el reverso, revela la pista oculta
    float norm_yaw = fabsf(fmodf(j->inspect_yaw, 6.28318f));
    if (norm_yaw > 2.4f && norm_yaw < 3.9f) {
        j->clues[j->active_clue_idx].secret_revealed = true;
    }
}

bool clue_system_can_reach_home(const ClueJournal *j) {
    return (j->collected_count >= 3 && j->beacon_stage >= 3);
}
