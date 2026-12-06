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

void world_gen_init(ProceduralWorldSeed *ws, uint32_t seed) {
    memset(ws, 0, sizeof(ProceduralWorldSeed));
    ws->seed = seed ? seed : 133742u;

    uint32_t rng = ws->seed;
    ws->offset_x = (world_gen_rand_float(&rng) - 0.5f) * 800.0f;
    ws->offset_z = (world_gen_rand_float(&rng) - 0.5f) * 800.0f;

    // Distribución radial 360° no lineal (nunca hay dos partidas iguales)
    const GeneratedZoneKind kinds[6] = {
        ZONE_ABANDONED_VILLAGE,
        ZONE_SUPPLY_STORE,
        ZONE_INHABITED_REFUGE,
        ZONE_ABANDONED_VILLAGE,
        ZONE_INHABITED_REFUGE,
        ZONE_RADIO_TOWER
    };
    const char *labels[6] = {
        "Aldea Abandonada", "Almacén de Suministros", "Refugio Caliente",
        "Cabañas Olvidadas", "Campamento Habitado", "Torre de Evacuación"
    };

    ws->zone_count = 6;
    for (uint8_t i = 0; i < 6; ++i) {
        float base_angle = ((float)i / 6.0f) * 6.28318f + (world_gen_rand_float(&rng) - 0.5f) * 0.65f;
        float dist = (i == 5) ? (125.0f + world_gen_rand_float(&rng) * 35.0f)
                              : (38.0f + world_gen_rand_float(&rng) * 95.0f);
        ws->zones[i].kind = kinds[i];
        ws->zones[i].x = cosf(base_angle) * dist;
        ws->zones[i].z = sinf(base_angle) * dist;
        ws->zones[i].rot_y = world_gen_rand_float(&rng) * 6.28318f;
        ws->zones[i].radius = 12.0f;
        ws->zones[i].label = labels[i];
    }
}

float world_gen_sample_height(const ProceduralWorldSeed *ws, float wx, float wz) {
    float sx = wx + ws->offset_x;
    float sz = wz + ws->offset_z;

    float ridge = value_noise_seed(sx * 0.011f, sz * 0.011f, ws->seed) * 28.0f;
    float hills = value_noise_seed(sx * 0.036f, sz * 0.036f, ws->seed ^ 0x9E3779B9u) * 7.5f;
    float drift = value_noise_seed(sx * 0.14f, sz * 0.14f, ws->seed ^ 0x517cc1b7u) * 1.1f;
    float h = ridge + hills + drift;

    // Aplanar mesetas alrededor de cada asentamiento generado aleatoriamente
    for (uint8_t i = 0; i < ws->zone_count; ++i) {
        float dx = wx - ws->zones[i].x;
        float dz = wz - ws->zones[i].z;
        float d2 = dx * dx + dz * dz;
        if (d2 < 260.0f) {
            float target = value_noise_seed((ws->zones[i].x + ws->offset_x) * 0.011f,
                                            (ws->zones[i].z + ws->offset_z) * 0.011f,
                                            ws->seed) * 28.0f;
            float w = expf(-d2 / 64.0f);
            h = h * (1.0f - w * 0.88f) + target * (w * 0.88f);
        }
    }
    return h;
}
