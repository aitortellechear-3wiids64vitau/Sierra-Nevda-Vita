#ifndef CLUE_SYSTEM_H
#define CLUE_SYSTEM_H

#include <stdbool.h>
#include <stdint.h>

#define MAX_CLUES 16

typedef enum {
    CLUE_TYPE_RECORDER = 0,
    CLUE_TYPE_MAP_SCRAP,
    CLUE_TYPE_CABIN_KEY,
    CLUE_TYPE_PHOTOGRAPH
} CluePropType;

typedef struct {
    uint8_t      id;
    CluePropType prop_type;
    const char  *title;
    const char  *front_note;
    const char  *hidden_back_note;
    float        world_pos[3];
    bool         collected;
    bool         secret_revealed;
    uint8_t      unlocks_beacon_stage;
} MountainClue;

typedef struct {
    MountainClue clues[MAX_CLUES];
    uint8_t      clue_count;
    uint8_t      collected_count;
    uint8_t      beacon_stage;
    bool         inspecting;
    uint8_t      active_clue_idx;
    float        inspect_yaw;
    float        inspect_pitch;
} ClueJournal;

void clue_system_init(ClueJournal *j);
void clue_system_place_near_zones(ClueJournal *j, const float zone_positions[4][3]);
int  clue_system_try_pickup(ClueJournal *j, const float player_pos[3], float radius);
void clue_system_update_inspection(ClueJournal *j, float rear_dx, float rear_dy, float dt);
bool clue_system_can_reach_home(const ClueJournal *j);

#endif
