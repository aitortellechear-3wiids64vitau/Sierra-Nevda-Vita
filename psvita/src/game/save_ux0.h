#ifndef SAVE_UX0_H
#define SAVE_UX0_H

#include <stdbool.h>
#include <stdint.h>
#include "survival_build.h"
#include "clue_system.h"

#define SAVE_UX0_DIR      "ux0:data/SierraNocturna"
#define SAVE_UX0_MAGIC    0x534E4F43u /* 'SNOC' */
#define SAVE_UX0_VERSION  1u
#define SAVE_UX0_MAX_SLOTS 3
#define ACH_COUNT         10

typedef enum {
    ACH_FIRST_FIRE = 0,       /* Primera Llama (-50% frío) */
    ACH_FIRST_SHELTER,        /* Carpintero de la Ventisca */
    ACH_REMODEL_CABIN,        /* Restaurador del Valle */
    ACH_FULL_GEAR,            /* Abrigo Completo (4 prendas) */
    ACH_FOUR_CLUES,           /* Memoria Recuperada (4 pistas) */
    ACH_FROST_SURVIVOR,       /* Sangre Templada (<15% y recuperado) */
    ACH_FORTRESS_LV3,         /* Refugio Térmico Lv3 */
    ACH_TRUCK_MECHANIC,       /* Mecánico del Desfiladero */
    ACH_SQUAD_COMMS,          /* Enlace de Radio (Chat/Online) */
    ACH_ESCAPE_MOUNTAIN       /* Amanecer en la Sierra */
} VitaAchievementId;

typedef struct {
    uint32_t magic;
    uint32_t version;
    uint32_t world_seed;
    uint8_t  difficulty;       /* GameDifficultyMode */
    uint8_t  flashlight_on;
    uint8_t  reserved[2];
    float    player_pos[3];
    float    yaw;
    float    pitch;
    float    cold_bar;
    float    hardcore_time_left_sec;
    uint16_t timber_count;
    uint16_t scrap_count;
    uint8_t  truck_parts_held;
    uint8_t  garments_equipped[MAX_GARMENTS];
    uint8_t  truck_parts_installed[5];
    uint16_t clues_collected_mask;
    uint16_t clues_secret_mask;
    uint32_t remodeled_buildings_mask;
    uint32_t achievements_mask;       /* Logros vinculados exclusivamente a esta partida */
    uint32_t achievement_count;
    uint32_t saved_playtime_sec;
    uint8_t  structure_count;
    BuiltStructure structures[MAX_BUILT_STRUCTURES];
} SaveUx0Data;

void save_ux0_ensure_dir(void);
void save_ux0_build_path(int slot_idx, char *out_path, uint32_t out_size);
bool save_ux0_write_slot(int slot_idx,
                         uint32_t world_seed,
                         const float player_pos[3],
                         float yaw,
                         float pitch,
                         bool flashlight_on,
                         const SurvivalState *survival,
                         const ClueJournal *journal,
                         uint32_t remodeled_mask,
                         uint32_t achievements_mask,
                         uint32_t playtime_sec);
bool save_ux0_read_slot(int slot_idx, SaveUx0Data *out_data);
bool save_ux0_load_into_game(int slot_idx,
                             uint32_t *out_seed,
                             float out_pos[3],
                             float *out_yaw,
                             float *out_pitch,
                             bool *out_flashlight,
                             SurvivalState *survival,
                             ClueJournal *journal,
                             uint32_t *out_remodeled_mask,
                             uint32_t *out_achievements_mask,
                             uint32_t *out_playtime_sec);
bool save_ux0_unlock_achievement(uint32_t *achievements_mask, VitaAchievementId ach);
bool save_ux0_has_achievement(uint32_t achievements_mask, VitaAchievementId ach);
uint8_t save_ux0_count_achievements(uint32_t achievements_mask);

#endif
