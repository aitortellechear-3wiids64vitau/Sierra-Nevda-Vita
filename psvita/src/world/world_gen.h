#ifndef WORLD_GEN_H
#define WORLD_GEN_H

#include <stdint.h>
#include <stdbool.h>
#include "../game/survival_build.h"

#define MAX_GENERATED_SETTLEMENTS 6
#define MAX_TRUCKS                5
#define MAX_TRUCK_PART_PICKUPS    8
#define MAX_TIMBER_PILES          14

typedef enum {
    ZONE_ABANDONED_VILLAGE = 0,
    ZONE_INHABITED_REFUGE,
    ZONE_SUPPLY_STORE,
    ZONE_RADIO_TOWER
} GeneratedZoneKind;

typedef struct {
    GeneratedZoneKind kind;
    float x;
    float z;
    float rot_y;
    float radius;
    const char *label;
} GeneratedZone;

typedef struct {
    float pos[3];
    float rot_y;
    uint8_t parts_installed; /* 0..5 piezas */
    bool repaired;
} RustedTruck;

typedef struct {
    float pos[3];
    bool collected;
} WorldPickupPoint;

typedef struct {
    float pos[3];
    GarmentKind kind;
    bool collected;
} GarmentPickup;

typedef struct {
    uint32_t seed;
    float offset_x;
    float offset_z;
    GeneratedZone zones[MAX_GENERATED_SETTLEMENTS];
    uint8_t zone_count;

    RustedTruck trucks[MAX_TRUCKS];
    float helicopter_pos[3];
    WorldPickupPoint part_pickups[MAX_TRUCK_PART_PICKUPS];
    GarmentPickup garment_pickups[MAX_GARMENTS];
    WorldPickupPoint timber_piles[MAX_TIMBER_PILES];
} ProceduralWorldSeed;

void world_gen_init(ProceduralWorldSeed *ws, uint32_t seed);
float world_gen_sample_height(const ProceduralWorldSeed *ws, float wx, float wz);
float world_gen_rand_float(uint32_t *state);

#endif
