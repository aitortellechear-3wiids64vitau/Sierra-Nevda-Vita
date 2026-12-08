#ifndef VILLAGE_INTERIOR_H
#define VILLAGE_INTERIOR_H

#include <stdbool.h>
#include <stdint.h>
#include "../gfx/vita_renderer.h"
#include "../game/survival_build.h"
#include "../game/clue_system.h"
#include "../net/vita_net.h"
#include "world_gen.h"

#define MAX_POINT_LIGHTS_ACTIVE 8
#define MAX_INTERIOR_PROPS      16
#define MAX_BUILDINGS           5
#define MAX_NPCS                4

typedef enum {
    SURFACE_DEEP_SNOW = 0,
    SURFACE_PACKED_ROAD,
    SURFACE_WOOD_FLOOR
} GroundSurfaceType;

typedef enum {
    IPROP_SHELF_CANS = 0,
    IPROP_WOOD_COUNTER,
    IPROP_CASH_REGISTER,
    IPROP_WOOD_STOVE,
    IPROP_UNMADE_BED,
    IPROP_WALL_MAP,
    IPROP_TILTED_FRAME,
    IPROP_RUSTED_TRUCK
} InteriorPropKind;

typedef struct {
    float pos[3];
    float color[3];
    float intensity;
    float radius;
    bool  flicker;
} VitaPointLight;

typedef struct {
    InteriorPropKind kind;
    float pos[3];
    float rot_y;
    float bound_radius;
} InteriorProp;

typedef struct {
    float min_x, max_x;
    float min_z, max_z;
    float floor_y;
    bool  is_inhabited;
    bool  is_abandoned_remodelable;
    bool  remodeled;
    const char *name;
    InteriorProp props[MAX_INTERIOR_PROPS];
    uint8_t prop_count;
} BuildingInterior;

typedef struct {
    const char *name;
    float world_pos[3];
    const char *dialogue_lines[3];
    uint8_t line_count;
    uint8_t current_line;
    bool    gives_clue_hint;
} VillageNPC;

typedef struct {
    BuildingInterior interiors[MAX_BUILDINGS];
    uint8_t interior_count;
    VillageNPC npcs[MAX_NPCS];
    uint8_t npc_count;
    VitaPointLight active_lights[MAX_POINT_LIGHTS_ACTIVE];
    uint8_t light_count;
    bool player_indoors;
    float indoor_muffle;
} VillageManager;

void village_manager_init(VillageManager *vm);
void village_manager_init_seeded(VillageManager *vm, const ProceduralWorldSeed *ws);
void village_manager_apply_remodel_mask(VillageManager *vm, uint32_t mask);
GroundSurfaceType village_check_player_surface(VillageManager *vm, float px, float pz, float *out_floor_y);
bool village_check_collision(const VillageManager *vm, float nx, float nz, float radius);
void village_resolve_collision(const VillageManager *vm, const SurvivalState *surv,
                               const ProceduralWorldSeed *ws,
                               float *px, float *pz, float radius);
int  village_try_talk_npc(VillageManager *vm, const float player_pos[3], float max_dist);
int  village_find_remodelable_cabin(const VillageManager *vm, const float player_pos[3], float max_dist);

void village_gather_scene_lights(const VillageManager *vm, const SurvivalState *surv,
                                 const ProceduralWorldSeed *ws,
                                 const float player_pos[3], float time_sec,
                                 VitaDynamicLight out_lights[MAX_SCENE_LIGHTS],
                                 uint8_t *out_count);

void village_render_scene(const VillageManager *vm, const SurvivalState *surv,
                          const ProceduralWorldSeed *ws, const ClueJournal *journal,
                          const VitaNetClient *net,
                          const float cam_pos[3], float time_sec);

#endif
