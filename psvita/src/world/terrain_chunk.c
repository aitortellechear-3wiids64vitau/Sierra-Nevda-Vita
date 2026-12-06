#include "terrain_chunk.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

// Ruido determinista 2D rápido para altura de montaña, senderos y valles
static float hash2d(int ix, int iz) {
    int n = ix * 374761393 + iz * 668265263;
    n = (n ^ (n >> 13)) * 1274126177;
    return (float)(n & 0x7fffffff) / 2147483647.0f;
}

static float value_noise(float x, float z) {
    int ix = (int)floorf(x);
    int iz = (int)floorf(z);
    float fx = x - (float)ix;
    float fz = z - (float)iz;
    float ux = fx * fx * (3.0f - 2.0f * fx);
    float uz = fz * fz * (3.0f - 2.0f * fz);

    float a = hash2d(ix, iz);
    float b = hash2d(ix + 1, iz);
    float c = hash2d(ix, iz + 1);
    float d = hash2d(ix + 1, iz + 1);

    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

float world_sample_height(float wx, float wz) {
    // Montaña escalonada con 3 octavas + sendero serpenteante hacia la cima
    float ridge = value_noise(wx * 0.012f, wz * 0.012f) * 26.0f;
    float hills = value_noise(wx * 0.045f + 11.3f, wz * 0.045f - 7.1f) * 6.5f;
    float drift = value_noise(wx * 0.16f, wz * 0.16f) * 1.1f;

    float path_center_x = sinf(wz * 0.025f) * 18.0f;
    float dist_to_path  = fabsf(wx - path_center_x);
    float path_carve    = expf(-(dist_to_path * dist_to_path) / 42.0f);

    float base = ridge + hills + drift;
    return base * (1.0f - 0.35f * path_carve) + (wz * -0.055f);
}

static void build_chunk_geometry(TerrainChunk *chunk, int32_t cx, int32_t cz) {
    chunk->cx = cx;
    chunk->cz = cz;
    chunk->loaded = true;
    chunk->prop_count = 0;

    const int N = CHUNK_GRID_RES;
    const float step = CHUNK_SIZE_METERS / (float)(N - 1);
    const float origin_x = cx * CHUNK_SIZE_METERS;
    const float origin_z = cz * CHUNK_SIZE_METERS;

    uint32_t v_count = N * N;
    uint32_t i_count = (N - 1) * (N - 1) * 6;
    VitaVertex *verts = (VitaVertex *)malloc(v_count * sizeof(VitaVertex));
    uint16_t   *inds  = (uint16_t *)malloc(i_count * sizeof(uint16_t));

    for (int z = 0; z < N; ++z) {
        for (int x = 0; x < N; ++x) {
            float wx = origin_x + x * step;
            float wz = origin_z + z * step;
            float wy = world_sample_height(wx, wz);

            float hL = world_sample_height(wx - 0.8f, wz);
            float hR = world_sample_height(wx + 0.8f, wz);
            float hD = world_sample_height(wx, wz - 0.8f);
            float hU = world_sample_height(wx, wz + 0.8f);

            float nx = hL - hR, ny = 1.6f, nz = hD - hU;
            float inv = 1.0f / sqrtf(nx * nx + ny * ny + nz * nz);

            VitaVertex *v = &verts[z * N + x];
            v->pos[0] = wx; v->pos[1] = wy; v->pos[2] = wz;
            v->normal[0] = nx * inv; v->normal[1] = ny * inv; v->normal[2] = nz * inv;
            v->tangent[0] = 1.0f; v->tangent[1] = 0.0f; v->tangent[2] = 0.0f; v->tangent[3] = 1.0f;
            v->uv[0] = (float)x * 0.25f;
            v->uv[1] = (float)z * 0.25f;
        }
    }

    uint32_t idx = 0;
    for (int z = 0; z < N - 1; ++z) {
        for (int x = 0; x < N - 1; ++x) {
            uint16_t tl = z * N + x;
            uint16_t tr = tl + 1;
            uint16_t bl = (z + 1) * N + x;
            uint16_t br = bl + 1;
            inds[idx++] = tl; inds[idx++] = bl; inds[idx++] = tr;
            inds[idx++] = tr; inds[idx++] = bl; inds[idx++] = br;
        }
    }

    chunk->terrain_mesh.lod_count = 1;
    chunk->terrain_mesh.lods[0].switch_distance = 0.0f;
    chunk->terrain_mesh.lods[0].index_count = i_count;
    chunk->terrain_mesh.bound_center[0] = origin_x + CHUNK_SIZE_METERS * 0.5f;
    chunk->terrain_mesh.bound_center[1] = world_sample_height(chunk->terrain_mesh.bound_center[0],
                                                              origin_z + CHUNK_SIZE_METERS * 0.5f);
    chunk->terrain_mesh.bound_center[2] = origin_z + CHUNK_SIZE_METERS * 0.5f;
    chunk->terrain_mesh.bound_radius = CHUNK_SIZE_METERS * 0.85f;

    glGenBuffers(1, &chunk->terrain_mesh.lods[0].vbo);
    glBindBuffer(GL_ARRAY_BUFFER, chunk->terrain_mesh.lods[0].vbo);
    glBufferData(GL_ARRAY_BUFFER, v_count * sizeof(VitaVertex), verts, GL_STATIC_DRAW);

    glGenBuffers(1, &chunk->terrain_mesh.lods[0].ibo);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, chunk->terrain_mesh.lods[0].ibo);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, i_count * sizeof(uint16_t), inds, GL_STATIC_DRAW);

    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);

    free(verts);
    free(inds);
}

void world_streamer_init(WorldStreamer *ws) {
    memset(ws, 0, sizeof(WorldStreamer));
    ws->center_cx = 99999;
    ws->center_cz = 99999;
}

void world_streamer_update(WorldStreamer *ws, float player_x, float player_z, float dt) {
    int32_t new_cx = (int32_t)floorf(player_x / CHUNK_SIZE_METERS);
    int32_t new_cz = (int32_t)floorf(player_z / CHUNK_SIZE_METERS);

    if (new_cx != ws->center_cx || new_cz != ws->center_cz) {
        ws->center_cx = new_cx;
        ws->center_cz = new_cz;

        int slot = 0;
        for (int dz = -ACTIVE_CHUNK_RADIUS; dz <= ACTIVE_CHUNK_RADIUS; ++dz) {
            for (int dx = -ACTIVE_CHUNK_RADIUS; dx <= ACTIVE_CHUNK_RADIUS; ++dx) {
                TerrainChunk *c = &ws->chunks[slot++];
                if (c->loaded) vita_mesh_free(&c->terrain_mesh);
                build_chunk_geometry(c, new_cx + dx, new_cz + dz);
            }
        }
    }

    // Desvanecimiento gradual de huellas antiguas por ventisca
    for (int i = 0; i < MAX_FOOTPRINTS; ++i) {
        if (ws->footprints[i].age_sec >= 0.0f) {
            ws->footprints[i].age_sec += dt;
        }
    }
}

void world_add_footprint(WorldStreamer *ws, float x, float z, float yaw, bool is_left) {
    SnowFootprint *fp = &ws->footprints[ws->footprint_head];
    fp->x = x;
    fp->z = z;
    fp->y = world_sample_height(x, z) + 0.02f;
    fp->yaw = yaw;
    fp->age_sec = 0.0f;
    fp->is_left = is_left;
    ws->footprint_head = (ws->footprint_head + 1) % MAX_FOOTPRINTS;
}

void world_streamer_render(const WorldStreamer *ws, const VitaFrustum *frustum,
                           const float cam_pos[3]) {
    static const float identity[16] = {
        1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1
    };

    for (int i = 0; i < MAX_ACTIVE_CHUNKS; ++i) {
        const TerrainChunk *c = &ws->chunks[i];
        if (!c->loaded) continue;
        if (!vita_frustum_sphere_visible(frustum, c->terrain_mesh.bound_center,
                                         c->terrain_mesh.bound_radius)) {
            continue;
        }
        float dx = c->terrain_mesh.bound_center[0] - cam_pos[0];
        float dz = c->terrain_mesh.bound_center[2] - cam_pos[2];
        float dist = sqrtf(dx * dx + dz * dz);
        vita_renderer_draw_mesh(&c->terrain_mesh, identity, NULL, NULL, dist);
    }
}
