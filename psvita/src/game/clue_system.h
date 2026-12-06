#ifndef CLUE_SYSTEM_H
#define CLUE_SYSTEM_H

#include <stdbool.h>
#include <stdint.h>

#define MAX_CLUES 16

typedef enum {
    CLUE_TYPE_RECORDER = 0, // Grabadora magnética congelada
    CLUE_TYPE_MAP_SCRAP,    // Fragmento de mapa topográfico
    CLUE_TYPE_CABIN_KEY,    // Llave oxidada de la torre de radio
    CLUE_TYPE_PHOTOGRAPH    // Fotografía con inscripción en el reverso
} CluePropType;

typedef struct {
    uint8_t      id;
    CluePropType prop_type;
    const char  *title;
    const char  *front_note;
    const char  *hidden_back_note; // Se revela al rotar 180° con el panel trasero
    float        world_pos[3];
    bool         collected;
    bool         secret_revealed;
    uint8_t      unlocks_beacon_stage;
} MountainClue;

typedef struct {
    MountainClue clues[MAX_CLUES];
    uint8_t      clue_count;
    uint8_t      collected_count;
    uint8_t      beacon_stage; // 0: Perdido, 1: Sendero Norte, 2: Cabaña, 3: Torre de Rescate
    bool         inspecting;
    uint8_t      active_clue_idx;
    float        inspect_yaw;
    float        inspect_pitch;
} ClueJournal;

void clue_system_init(ClueJournal *j);
int  clue_system_try_pickup(ClueJournal *j, const float player_pos[3], float radius);
void clue_system_update_inspection(ClueJournal *j, float rear_dx, float rear_dy, float dt);
bool clue_system_can_reach_home(const ClueJournal *j);

#endif
