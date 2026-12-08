#include "world_gen.h"
#include <math.h>
#include <string.h>

static uint32_t xorshift32(uint32_t *s) {
    uint32_t x = *s ? *s : 2463534242u;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *s = x;
    return x;
}

float world_gen_rand_float(uint32_t *state) {
    return (float)(xorshift32(state) & 0x00FFFFFFu) / 16777216.0f;
}

static float hash2d_seed(int ix, int iz, uint32_t seed) {
    uint32_t h = (uint32_t)(ix * 374761393 + iz * 668265263) ^ seed;
    h = (h ^ (h >> 13)) * 1274126177u;
    return (float)(h & 0x7fffffffu) / 2147483647.0f;
}

static float value_noise_seed(float x, float z, uint32_t seed) {
    int ix = (int)floorf(x);
    int iz = (int)floorf(z);
    float fx = x - (float)ix;
    float fz = z - (float)iz;
    float ux = fx * fx * (3.0f - 2.0f * fx);
    float uz = fz * fz * (3.0f - 2.0f * fz);

    float a = hash2d_seed(ix, iz, seed);
    float b = hash2d_seed(ix + 1, iz, seed);
    float c = hash2d_seed(ix, iz + 1, seed);
    float d = hash2d_seed(ix + 1, iz + 1, seed);

    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

static float raw_height(const ProceduralWorldSeed *ws, float wx, float wz) {
    float sx = wx + ws->offset_x;
    float sz = wz + ws->offset_z;
    float ridge = value_noise_seed(sx * 0.011f, sz * 0.011f, ws->seed) * 20.0f;
    float hills = value_noise_seed(sx * 0.036f, sz * 0.036f, ws->seed ^ 0x9E3779B9u) * 5.2f;
    float drift = value_noise_seed(sx * 0.14f, sz * 0.14f, ws->seed ^ 0x517cc1b7u) * 0.85f;
    return ridge + hills + drift;
}

void world_gen_init(ProceduralWorldSeed *ws, uint32_t seed) {
    memset(ws, 0, sizeof(ProceduralWorldSeed));
    ws->seed = seed ? seed : 133742u;

    uint32_t rng = ws->seed;
    ws->offset_x = (world_gen_rand_float(&rng) - 0.5f) * 800.0f;
    ws->offset_z = (world_gen_rand_float(&rng) - 0.5f) * 800.0f;

    const GeneratedZoneKind kinds[6] = {
        ZONE_ABANDONED_VILLAGE,
        ZONE_SUPPLY_STORE,
        ZONE_INHABITED_REFUGE,
        ZONE_ABANDONED_VILLAGE,
        ZONE_INHABITED_REFUGE,
        ZONE_RADIO_TOWER
    };
    const char *labels[6] = {
        "ALDEA ABANDONADA",
        "ALMACEN EL PINO",
        "REFUGIO SAN ELIAS",
        "CABANAS DEL NORTE",
        "CAMPAMENTO SUR",
        "TORRE DE EVACUACION"
    };

    ws->zone_count = 6;
    for (uint8_t i = 0; i < 6; ++i) {
        float base_angle = ((float)i / 6.0f) * 6.28318f + (world_gen_rand_float(&rng) - 0.5f) * 0.45f;
        float dist = (i == 5) ? (96.0f + world_gen_rand_float(&rng) * 24.0f)
                              : (28.0f + world_gen_rand_float(&rng) * 52.0f);
        ws->zones[i].kind = kinds[i];
        ws->zones[i].x = cosf(base_angle) * dist;
        ws->zones[i].z = sinf(base_angle) * dist;
        ws->zones[i].rot_y = 0.0f;
        ws->zones[i].radius = 12.0f;
        ws->zones[i].label = labels[i];
    }

    /* 5 camionetas oxidadas por el valle (objetivo Modo Relajado) */
    for (int t = 0; t < MAX_TRUCKS; ++t) {
        float ang = ((float)t / (float)MAX_TRUCKS) * 6.28318f + 0.35f + (world_gen_rand_float(&rng) - 0.5f) * 0.4f;
        float r = 24.0f + (float)t * 14.0f + world_gen_rand_float(&rng) * 10.0f;
        ws->trucks[t].pos[0] = cosf(ang) * r;
        ws->trucks[t].pos[2] = sinf(ang) * r;
        ws->trucks[t].pos[1] = world_gen_sample_height(ws, ws->trucks[t].pos[0], ws->trucks[t].pos[2]);
        ws->trucks[t].rot_y = world_gen_rand_float(&rng) * 6.28318f;
        ws->trucks[t].parts_installed = 0;
        ws->trucks[t].repaired = false;
    }

    /* Helicóptero de rescate cerca de la Torre de Evacuación (objetivo Modo Hardcore 15 min) */
    ws->helicopter_pos[0] = ws->zones[5].x + 9.0f;
    ws->helicopter_pos[2] = ws->zones[5].z + 6.0f;
    ws->helicopter_pos[1] = world_gen_sample_height(ws, ws->helicopter_pos[0], ws->helicopter_pos[2]);

    /* 8 cajas con piezas de camioneta repartidas cerca de zonas y senderos */
    for (int p = 0; p < MAX_TRUCK_PART_PICKUPS; ++p) {
        float ang = ((float)p / (float)MAX_TRUCK_PART_PICKUPS) * 6.28318f + 0.15f;
        float r = (p == 0) ? 14.0f : (22.0f + world_gen_rand_float(&rng) * 58.0f);
        ws->part_pickups[p].pos[0] = cosf(ang) * r;
        ws->part_pickups[p].pos[2] = sinf(ang) * r;
        ws->part_pickups[p].pos[1] = world_gen_sample_height(ws, ws->part_pickups[p].pos[0], ws->part_pickups[p].pos[2]);
        ws->part_pickups[p].collected = false;
    }

    /* 4 prendas térmicas repartidas en los asentamientos */
    for (int g = 0; g < MAX_GARMENTS; ++g) {
        uint8_t zi = (uint8_t)(g % 4);
        ws->garment_pickups[g].kind = (GarmentKind)g;
        ws->garment_pickups[g].pos[0] = ws->zones[zi].x + ((g & 1) ? 2.8f : -2.8f);
        ws->garment_pickups[g].pos[2] = ws->zones[zi].z + 2.0f;
        ws->garment_pickups[g].pos[1] = world_gen_sample_height(ws, ws->garment_pickups[g].pos[0], ws->garment_pickups[g].pos[2]) + 0.55f;
        ws->garment_pickups[g].collected = false;
    }

    /* 14 pilas de madera recolectables */
    for (int w = 0; w < MAX_TIMBER_PILES; ++w) {
        float ang = ((float)w / (float)MAX_TIMBER_PILES) * 6.28318f + world_gen_rand_float(&rng) * 0.25f;
        float r = 10.0f + world_gen_rand_float(&rng) * 78.0f;
        ws->timber_piles[w].pos[0] = cosf(ang) * r;
        ws->timber_piles[w].pos[2] = sinf(ang) * r;
        ws->timber_piles[w].pos[1] = world_gen_sample_height(ws, ws->timber_piles[w].pos[0], ws->timber_piles[w].pos[2]);
        ws->timber_piles[w].collected = false;
    }
}

float world_gen_sample_height(const ProceduralWorldSeed *ws, float wx, float wz) {
    if (!ws) return 0.0f;
    float h = raw_height(ws, wx, wz);

    /* Aplanar suavemente el origen (spawn) y las mesetas de los 6 asentamientos + helipuerto */
    float d0 = wx * wx + wz * wz;
    if (d0 < 144.0f) {
        float target0 = raw_height(ws, 0.0f, 0.0f);
        float w0 = expf(-d0 / 48.0f);
        h = h * (1.0f - w0 * 0.90f) + target0 * (w0 * 0.90f);
    }

    for (uint8_t i = 0; i < ws->zone_count; ++i) {
        float dx = wx - ws->zones[i].x;
        float dz = wz - ws->zones[i].z;
        float d2 = dx * dx + dz * dz;
        if (d2 < 240.0f) {
            float target = raw_height(ws, ws->zones[i].x, ws->zones[i].z);
            float w = expf(-d2 / 72.0f);
            h = h * (1.0f - w * 0.92f) + target * (w * 0.92f);
        }
    }
    return h;
}
