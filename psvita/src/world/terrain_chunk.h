#ifndef TERRAIN_CHUNK_H
#define TERRAIN_CHUNK_H

#include "../gfx/vita_renderer.h"
#include "world_gen.h"

#define CHUNK_SIZE_METERS   112.0f
#define CHUNK_GRID_RES      33      /* 32x32 quads por chunk: rápido y fluido en Cortex-A9 */
#define CHUNK_VERT_COUNT    (CHUNK_GRID_RES * CHUNK_GRID_RES)
#define ACTIVE_CHUNK_RADIUS 1       /* Malla 3x3 alrededor del jugador */
#define MAX_ACTIVE_CHUNKS   9
#define MAX_PROPS_PER_CHUNK 56
#define MAX_FOOTPRINTS      160

typedef enum {
    PROP_PINE_TREE = 0,
    PROP_GRANITE_ROCK
} WorldPropType;

typedef struct {
    WorldPropType type;
    float pos[3];
    float scale;
    float rot_y;
    float bound_radius;
} WorldPropInstance;

typedef struct {
    int32_t cx, cz;
    bool    loaded;
    VitaSimpleVert *cpu_verts;
    float   normals[CHUNK_VERT_COUNT][3];
    GLuint  vbo[3];
    GLuint  ibo;
    uint32_t index_count;
    float   bound_center[3];
    float   bound_radius;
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
    const ProceduralWorldSeed *seed_world;
    uint8_t build_cursor;
    bool build_pending;
} WorldStreamer;

void world_streamer_init(WorldStreamer *ws, const ProceduralWorldSeed *seed_world);
void world_streamer_free(WorldStreamer *ws);
void world_streamer_update(WorldStreamer *ws, float player_x, float player_z, float dt);
float world_sample_height(float world_x, float world_z);
void world_add_footprint(WorldStreamer *ws, float x, float z, float yaw, bool is_left);
void world_resolve_prop_collision(const WorldStreamer *ws, float *px, float *pz, float radius);
void world_streamer_render(const WorldStreamer *ws, const VitaFrustum *frustum,
                           const float cam_pos[3], float time_sec);

#endif
