#include "terrain_chunk.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

static const ProceduralWorldSeed *g_active_seed_world = NULL;

static float hash2d_chunk(int ix, int iz, uint32_t seed) {
    uint32_t n = (uint32_t)(ix * 374761393 + iz * 668265263) ^ seed;
    n = (n ^ (n >> 13)) * 1274126177u;
    return (float)(n & 0x7fffffffu) / 2147483647.0f;
}

float world_sample_height(float wx, float wz) {
    if (g_active_seed_world) {
        return world_gen_sample_height(g_active_seed_world, wx, wz);
    }
    return 0.0f;
}

static bool is_prop_clearing(const ProceduralWorldSeed *sw, float wx, float wz) {
    if (wx * wx + wz * wz < 100.0f) return true;
    if (!sw) return false;
    for (uint8_t i = 0; i < sw->zone_count; ++i) {
        float dx = wx - sw->zones[i].x;
        float dz = wz - sw->zones[i].z;
        if (dx * dx + dz * dz < 210.0f) return true;
    }
    for (int t = 0; t < MAX_TRUCKS; ++t) {
        float dx = wx - sw->trucks[t].pos[0];
        float dz = wz - sw->trucks[t].pos[2];
        if (dx * dx + dz * dz < 49.0f) return true;
    }
    float hx = wx - sw->helicopter_pos[0];
    float hz = wz - sw->helicopter_pos[2];
    if (hx * hx + hz * hz < 144.0f) return true;
    return false;
}

static void build_chunk_geometry(TerrainChunk *chunk, int32_t cx, int32_t cz,
                                 const ProceduralWorldSeed *sw) {
    chunk->cx = cx;
    chunk->cz = cz;
    chunk->loaded = true;
    chunk->prop_count = 0;

    const int N = CHUNK_GRID_RES;
    const float step = CHUNK_SIZE_METERS / (float)(N - 1);
    const float origin_x = cx * CHUNK_SIZE_METERS;
    const float origin_z = cz * CHUNK_SIZE_METERS;

    if (!chunk->cpu_verts) {
        chunk->cpu_verts = (VitaSimpleVert *)malloc(CHUNK_VERT_COUNT * sizeof(VitaSimpleVert));
    }
    if (!chunk->cpu_verts) {
        chunk->loaded = false;
        return;
    }

    for (int z = 0; z < N; ++z) {
        for (int x = 0; x < N; ++x) {
            float wx = origin_x + x * step;
            float wz = origin_z + z * step;
            float wy = world_gen_sample_height(sw, wx, wz);

            float hL = world_gen_sample_height(sw, wx - 1.2f, wz);
            float hR = world_gen_sample_height(sw, wx + 1.2f, wz);
            float hD = world_gen_sample_height(sw, wx, wz - 1.2f);
            float hU = world_gen_sample_height(sw, wx, wz + 1.2f);

            float nx = hL - hR, ny = 2.4f, nz = hD - hU;
            float inv = 1.0f / sqrtf(nx * nx + ny * ny + nz * nz);

            int vi = z * N + x;
            VitaSimpleVert *v = &chunk->cpu_verts[vi];
            v->pos[0] = wx; v->pos[1] = wy; v->pos[2] = wz;
            v->uv[0]  = (float)x * 0.5f;
            v->uv[1]  = (float)z * 0.5f;
            v->rgba[0] = 0.05f; v->rgba[1] = 0.06f; v->rgba[2] = 0.09f; v->rgba[3] = 1.0f;

            chunk->normals[vi][0] = nx * inv;
            chunk->normals[vi][1] = ny * inv;
            chunk->normals[vi][2] = nz * inv;
        }
    }

    if (!chunk->vbo[0]) {
        glGenBuffers(3, chunk->vbo);
    }

    if (!chunk->ibo) {
        uint32_t i_count = (uint32_t)(N - 1) * (uint32_t)(N - 1) * 6u;
        uint16_t *inds = (uint16_t *)malloc(i_count * sizeof(uint16_t));
        if (inds) {
            uint32_t idx = 0;
            for (int z = 0; z < N - 1; ++z) {
                for (int x = 0; x < N - 1; ++x) {
                    uint16_t tl = (uint16_t)(z * N + x);
                    uint16_t tr = tl + 1;
                    uint16_t bl = (uint16_t)((z + 1) * N + x);
                    uint16_t br = bl + 1;
                    inds[idx++] = tl; inds[idx++] = bl; inds[idx++] = tr;
                    inds[idx++] = tr; inds[idx++] = bl; inds[idx++] = br;
                }
            }
            chunk->index_count = i_count;
            glGenBuffers(1, &chunk->ibo);
            glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, chunk->ibo);
            glBufferData(GL_ELEMENT_ARRAY_BUFFER, i_count * sizeof(uint16_t), inds, GL_STATIC_DRAW);
            glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
            free(inds);
        }
    }

    float mid_x = origin_x + CHUNK_SIZE_METERS * 0.5f;
    float mid_z = origin_z + CHUNK_SIZE_METERS * 0.5f;
    chunk->bound_center[0] = mid_x;
    chunk->bound_center[1] = world_gen_sample_height(sw, mid_x, mid_z);
    chunk->bound_center[2] = mid_z;
    chunk->bound_radius = CHUNK_SIZE_METERS * 0.85f;

    /* Pinos nevados y rocas de granito deterministas por chunk */
    uint32_t seed = sw ? sw->seed : 1337u;
    uint32_t rng = (uint32_t)(cx * 73856093 ^ cz * 19349663) ^ seed;
    for (int p = 0; p < MAX_PROPS_PER_CHUNK; ++p) {
        float rx = world_gen_rand_float(&rng);
        float rz = world_gen_rand_float(&rng);
        float rt = world_gen_rand_float(&rng);
        float wx = origin_x + 4.0f + rx * (CHUNK_SIZE_METERS - 8.0f);
        float wz = origin_z + 4.0f + rz * (CHUNK_SIZE_METERS - 8.0f);

        if (is_prop_clearing(sw, wx, wz)) continue;
        float wy = world_gen_sample_height(sw, wx, wz);

        WorldPropInstance *inst = &chunk->props[chunk->prop_count++];
        if (rt < 0.80f) {
            inst->type = PROP_PINE_TREE;
            inst->scale = 0.85f + hash2d_chunk((int)wx, (int)wz, seed) * 0.75f;
            inst->bound_radius = 0.52f;
        } else {
            inst->type = PROP_GRANITE_ROCK;
            inst->scale = 0.65f + hash2d_chunk((int)wx, (int)wz, seed ^ 0x5555u) * 0.95f;
            inst->bound_radius = 0.90f * inst->scale;
        }
        inst->pos[0] = wx;
        inst->pos[1] = wy;
        inst->pos[2] = wz;
        inst->rot_y  = rt * 6.28318f;
    }
}

void world_streamer_init(WorldStreamer *ws, const ProceduralWorldSeed *seed_world) {
    memset(ws, 0, sizeof(WorldStreamer));
    ws->center_cx = 99999;
    ws->center_cz = 99999;
    ws->seed_world = seed_world;
    g_active_seed_world = seed_world;
    for (int i = 0; i < MAX_FOOTPRINTS; ++i) {
        ws->footprints[i].age_sec = -1.0f;
    }
}

void world_streamer_free(WorldStreamer *ws) {
    if (!ws) return;
    for (int i = 0; i < MAX_ACTIVE_CHUNKS; ++i) {
        free(ws->chunks[i].cpu_verts);
        ws->chunks[i].cpu_verts = NULL;
        for (int b = 0; b < 3; ++b) {
            if (ws->chunks[i].vbo[b]) {
                glDeleteBuffers(1, &ws->chunks[i].vbo[b]);
                ws->chunks[i].vbo[b] = 0;
            }
        }
        if (ws->chunks[i].ibo) {
            glDeleteBuffers(1, &ws->chunks[i].ibo);
            ws->chunks[i].ibo = 0;
        }
    }
}

void world_streamer_update(WorldStreamer *ws, float player_x, float player_z, float dt) {
    g_active_seed_world = ws->seed_world;
    int32_t new_cx = (int32_t)floorf(player_x / CHUNK_SIZE_METERS);
    int32_t new_cz = (int32_t)floorf(player_z / CHUNK_SIZE_METERS);

    if (new_cx != ws->center_cx || new_cz != ws->center_cz) {
        ws->center_cx = new_cx;
        ws->center_cz = new_cz;
        ws->build_cursor = 0;
        ws->build_pending = true;
        for (int i = 0; i < MAX_ACTIVE_CHUNKS; ++i) {
            ws->chunks[i].loaded = false;
        }
    }

    /* Build at most one terrain chunk per frame. This lets VitaGL present
       the title/loading screen immediately instead of blocking on all 9. */
    if (ws->build_pending && ws->build_cursor < MAX_ACTIVE_CHUNKS) {
        const int side = ACTIVE_CHUNK_RADIUS * 2 + 1;
        int slot = (int)ws->build_cursor;
        int dx = (slot % side) - ACTIVE_CHUNK_RADIUS;
        int dz = (slot / side) - ACTIVE_CHUNK_RADIUS;
        build_chunk_geometry(&ws->chunks[slot], new_cx + dx, new_cz + dz, ws->seed_world);
        ws->build_cursor++;
        if (ws->build_cursor >= MAX_ACTIVE_CHUNKS) ws->build_pending = false;
    }

    for (int i = 0; i < MAX_FOOTPRINTS; ++i) {
        if (ws->footprints[i].age_sec >= 0.0f) {
            ws->footprints[i].age_sec += dt;
            if (ws->footprints[i].age_sec > 26.0f) {
                ws->footprints[i].age_sec = -1.0f;
            }
        }
    }
}

void world_add_footprint(WorldStreamer *ws, float x, float z, float yaw, bool is_left) {
    SnowFootprint *fp = &ws->footprints[ws->footprint_head];
    float side = is_left ? -0.18f : 0.18f;
    fp->x = x + cosf(yaw) * side;
    fp->z = z + sinf(yaw) * side;
    fp->y = world_sample_height(fp->x, fp->z) + 0.04f;
    fp->yaw = yaw;
    fp->age_sec = 0.0f;
    fp->is_left = is_left;
    ws->footprint_head = (ws->footprint_head + 1) % MAX_FOOTPRINTS;
}

void world_resolve_prop_collision(const WorldStreamer *ws, float *px, float *pz, float radius) {
    if (!ws || !px || !pz) return;
    for (int c = 0; c < MAX_ACTIVE_CHUNKS; ++c) {
        const TerrainChunk *chunk = &ws->chunks[c];
        if (!chunk->loaded) continue;
        float cdx = *px - chunk->bound_center[0];
        float cdz = *pz - chunk->bound_center[2];
        if (cdx * cdx + cdz * cdz > (CHUNK_SIZE_METERS * 0.9f) * (CHUNK_SIZE_METERS * 0.9f)) continue;

        for (uint16_t p = 0; p < chunk->prop_count; ++p) {
            const WorldPropInstance *pr = &chunk->props[p];
            float dx = *px - pr->pos[0];
            float dz = *pz - pr->pos[2];
            float sum = radius + pr->bound_radius;
            float d2 = dx * dx + dz * dz;
            if (d2 < sum * sum) {
                float dist = sqrtf(d2);
                if (dist > 1e-4f) {
                    float push = sum - dist;
                    *px += (dx / dist) * push;
                    *pz += (dz / dist) * push;
                } else {
                    *px += sum;
                }
            }
        }
    }
}

static void draw_pine_tree(const WorldPropInstance *pr) {
    float s = pr->scale;
    float x = pr->pos[0], y = pr->pos[1], z = pr->pos[2];
    /* Tronco */
    vita_renderer_draw_cylinder(x, y, z, 0.24f * s, 2.2f * s, VITA_MAT_WOOD,
                                0.42f, 0.28f, 0.18f, 0.0f);
    /* Tres pisos de copa nevada */
    vita_renderer_draw_cone(x, y + 1.4f * s, z, 1.55f * s, 2.4f * s, VITA_MAT_PINE,
                            0.22f, 0.42f, 0.28f, 0.0f);
    vita_renderer_draw_cone(x, y + 2.8f * s, z, 1.18f * s, 2.1f * s, VITA_MAT_PINE,
                            0.26f, 0.48f, 0.34f, 0.0f);
    vita_renderer_draw_cone(x, y + 4.1f * s, z, 0.78f * s, 1.7f * s, VITA_MAT_PINE,
                            0.46f, 0.62f, 0.64f, 0.0f);
}

static void draw_boulder(const WorldPropInstance *pr) {
    float s = pr->scale;
    vita_renderer_draw_box(pr->pos[0], pr->pos[1] + 0.42f * s, pr->pos[2],
                           1.45f * s, 0.95f * s, 1.25f * s, pr->rot_y,
                           VITA_MAT_METAL, 0.44f, 0.48f, 0.54f, 0.0f);
}

void world_streamer_render(const WorldStreamer *ws, const VitaFrustum *frustum,
                           const float cam_pos[3], float time_sec) {
    /* 1. Terreno nevado con iluminación en tiempo real por vértice (linterna + hogueras) */
    uint32_t fslot = vita_renderer_frame_slot();
    for (int i = 0; i < MAX_ACTIVE_CHUNKS; ++i) {
        const TerrainChunk *c = &ws->chunks[i];
        if (!c->loaded || !c->cpu_verts || !c->vbo[fslot] || !c->ibo) continue;
        if (!vita_frustum_sphere_visible(frustum, c->bound_center, c->bound_radius)) {
            continue;
        }
        for (int v = 0; v < CHUNK_VERT_COUNT; ++v) {
            VitaSimpleVert *vt = &c->cpu_verts[v];
            float dx = vt->pos[0] - cam_pos[0];
            float dz = vt->pos[2] - cam_pos[2];
            if (dx * dx + dz * dz > 48.0f * 48.0f) {
                vt->rgba[0] = 0.04f; vt->rgba[1] = 0.05f; vt->rgba[2] = 0.08f; vt->rgba[3] = 1.0f;
            } else {
                vita_renderer_eval_lighting(vt->pos, c->normals[v],
                                            0.84f, 0.90f, 1.00f, 0.0f, vt->rgba);
                vt->rgba[3] = 1.0f;
            }
        }
        vita_renderer_draw_terrain_lit(c->vbo[fslot], c->cpu_verts, CHUNK_VERT_COUNT, c->ibo, c->index_count);
    }

    /* 2. Árboles y rocas dentro de los 42 metros visibles de niebla */
    for (int i = 0; i < MAX_ACTIVE_CHUNKS; ++i) {
        const TerrainChunk *c = &ws->chunks[i];
        if (!c->loaded) continue;
        if (!vita_frustum_sphere_visible(frustum, c->bound_center, c->bound_radius)) continue;

        for (uint16_t p = 0; p < c->prop_count; ++p) {
            const WorldPropInstance *pr = &c->props[p];
            float dx = pr->pos[0] - cam_pos[0];
            float dz = pr->pos[2] - cam_pos[2];
            if (dx * dx + dz * dz > 42.0f * 42.0f) continue;
            float center[3] = { pr->pos[0], pr->pos[1] + 2.0f, pr->pos[2] };
            if (!vita_frustum_sphere_visible(frustum, center, 3.6f)) continue;

            if (pr->type == PROP_PINE_TREE) draw_pine_tree(pr);
            else draw_boulder(pr);
        }
    }

    /* 3. Huellas en la nieve */
    for (int f = 0; f < MAX_FOOTPRINTS; ++f) {
        const SnowFootprint *fp = &ws->footprints[f];
        if (fp->age_sec < 0.0f) continue;
        float dx = fp->x - cam_pos[0];
        float dz = fp->z - cam_pos[2];
        if (dx * dx + dz * dz > 24.0f * 24.0f) continue;
        vita_renderer_draw_box(fp->x, fp->y, fp->z, 0.16f, 0.03f, 0.28f,
                               fp->yaw, VITA_MAT_SNOW, 0.45f, 0.52f, 0.65f, 0.0f);
    }

    /* 4. Ventisca: copos de nieve cayendo cerca de la linterna */
    for (int s = 0; s < 48; ++s) {
        float phase = (float)s * 1.37f;
        float rx = sinf(phase * 3.1f + time_sec * 0.65f) * 7.5f;
        float rz = cosf(phase * 2.3f + time_sec * 0.55f) * 7.5f;
        float ry = fmodf(phase * 2.0f - time_sec * 2.1f, 5.0f);
        if (ry < 0.0f) ry += 5.0f;
        float fx = cam_pos[0] + rx;
        float fy = cam_pos[1] - 1.2f + ry;
        float fz = cam_pos[2] + rz;
        vita_renderer_draw_box(fx, fy, fz, 0.04f, 0.04f, 0.04f, 0.0f,
                               VITA_MAT_SOLID_WHITE, 0.90f, 0.95f, 1.0f, 0.22f);
    }
}
