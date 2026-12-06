#ifndef WORLD_GEN_H
#define WORLD_GEN_H

#include <stdint.h>
#include <stdbool.h>

#define MAX_GENERATED_SETTLEMENTS 8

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
    uint32_t seed;
    float offset_x;
    float offset_z;
    GeneratedZone zones[MAX_GENERATED_SETTLEMENTS];
    uint8_t zone_count;
} ProceduralWorldSeed;

void world_gen_init(ProceduralWorldSeed *ws, uint32_t seed);
float world_gen_sample_height(const ProceduralWorldSeed *ws, float wx, float wz);
float world_gen_rand_float(uint32_t *state);

#endif
