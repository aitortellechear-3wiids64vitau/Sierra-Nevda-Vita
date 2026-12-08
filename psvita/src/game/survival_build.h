#ifndef SURVIVAL_BUILD_H
#define SURVIVAL_BUILD_H

#include <stdbool.h>
#include <stdint.h>

#define MAX_BUILT_STRUCTURES 48
#define MAX_GARMENTS         4

typedef enum {
    GARMENT_THERMAL_COAT = 0, // Abrigo térmico (-28% frío)
    GARMENT_WOOL_BEANIE,      // Gorro y bufanda (-16% frío)
    GARMENT_WIND_GLOVES,      // Guantes cortavientos (-14% frío)
    GARMENT_INSULATED_BOOTS   // Botas forradas (-17% frío)
} GarmentKind;

typedef enum {
    MODE_HARDCORE = 0, // Límite 15:00 min para llegar al helicóptero
    MODE_RELAXED       // Sin límite de tiempo: reparar 1 de 5 camionetas oxidadas y salir por el desfiladero
} GameDifficultyMode;

typedef enum {
    BUILD_CAMPFIRE = 0, // Reduce el frío en un 50% en su radio
    BUILD_SHELTER       // Refugio modular (Niveles 1 -> 3 al remodelar)
} BuiltKind;

typedef struct {
    uint32_t id;
    BuiltKind kind;
    uint8_t   level; // 1: básico, 2: reforzado, 3: térmico con estufa
    float     pos[3];
    float     yaw;
    bool      active;
} BuiltStructure;

typedef struct {
    GameDifficultyMode difficulty;
    float   cold_bar; // 100.0 = calor óptimo, 0.0 = hipotermia crítica
    float   hardcore_time_left_sec; // 900.0 s (15 min) en Hardcore
    bool    garments_equipped[MAX_GARMENTS];
    uint16_t timber_count;
    uint16_t scrap_count;
    uint8_t truck_parts_held;
    int8_t  active_truck_idx; // 0..4 camionetas del valle
    uint8_t truck_parts_installed[5]; // 0..5 piezas por camioneta
    BuiltStructure structures[MAX_BUILT_STRUCTURES];
    uint8_t structure_count;
    bool    near_campfire;
    bool    in_warm_refuge;
} SurvivalState;

void survival_init(SurvivalState *s);
void survival_update_cold(SurvivalState *s, float dt, bool in_inhabited_refuge, const float player_pos[3]);
bool survival_equip_garment(SurvivalState *s, GarmentKind g);
int  survival_build(SurvivalState *s, BuiltKind kind, const float pos[3], float yaw);
bool survival_remodel_abandoned(SurvivalState *s, bool *already_remodeled);
bool survival_remodel_nearest(SurvivalState *s, const float pos[3], float radius);
bool survival_demolish_nearest(SurvivalState *s, const float pos[3], float radius);

#endif
