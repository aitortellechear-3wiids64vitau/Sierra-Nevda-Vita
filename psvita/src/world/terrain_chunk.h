#ifndef TERRAIN_CHUNK_H
#define TERRAIN_CHUNK_H

#include "../gfx/vita_renderer.h"

#define CHUNK_SIZE_METERS  128.0f
#define CHUNK_GRID_RES     65      // 64x64 quads por chunk (LOD 0)
#define ACTIVE_CHUNK_RADIUS 1      // Malla activa 3x3 alrededor del jugador (9 chunks)
#define MAX_ACTIVE_CHUNKS  9
#define MAX_PROPS_PER_CHUNK 96
#define MAX_FOOTPRINTS     256

typedef enum {
    PROP_PINE_TREE = 0,
    PROP_GRANITE_ROCK,
    PROP_WOOD_FENCE,
    PROP_CABIN_ABANDONED,
    PROP_TRAIL_SIGN
} WorldPropType;

typedef struct {
    WorldPropType type;
    float model_mat[16];
    float bound_center[3];
    float bound_radius;
} WorldPropInstance;

typedef struct {
    int32_t cx, cz;
    bool    loaded;
    VitaMesh terrain_mesh;
    WorldPropInstance props[MAX_PROPS_PER_CHUNK];
    uint16_t prop_count;
} TerrainChunk;

typedef struct {
    float x, y, z;
    float yaw;
    float age_sec;
    bool  is_left;
} SnowFootprint;

typedef struct {
    TerrainChunk chunks[MAX_ACTIVE_CHUNKS];
    SnowFootprint footprints[MAX_FOOTPRINTS];
    uint16_t footprint_head;
    int32_t center_cx, center_cz;
} WorldStreamer;

void world_streamer_init(WorldStreamer *ws);
void world_streamer_update(WorldStreamer *ws, float player_x, float player_z, float dt);
float world_sample_height(float world_x, float world_z);
void world_add_footprint(WorldStreamer *ws, float x, float z, float yaw, bool is_left);
void world_streamer_render(const WorldStreamer *ws, const VitaFrustum *frustum,
                           const float cam_pos[3]);

#endif
