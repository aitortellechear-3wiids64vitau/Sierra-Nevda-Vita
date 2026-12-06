#include "survival_build.h"
#include <math.h>
#include <string.h>

void survival_init(SurvivalState *s) {
    memset(s, 0, sizeof(SurvivalState));
    s->difficulty = MODE_HARDCORE;
    s->cold_bar = 100.0f;
    s->hardcore_time_left_sec = 900.0f; // 15 minutos
    s->active_truck_idx = -1;
    s->timber_count = 8; // Suministros iniciales de expedición
    s->scrap_count = 4;
}

void survival_update_cold(SurvivalState *s, float dt, bool in_inhabited_refuge, const float player_pos[3]) {
    if (s->difficulty == MODE_HARDCORE && s->hardcore_time_left_sec > 0.0f) {
        s->hardcore_time_left_sec = fmaxf(0.0f, s->hardcore_time_left_sec - dt);
    }
    s->in_warm_refuge = in_inhabited_refuge;
    s->near_campfire = false;

    bool inside_built_shelter = false;
    uint8_t shelter_lvl = 0;

    for (uint8_t i = 0; i < s->structure_count; ++i) {
        const BuiltStructure *st = &s->structures[i];
        if (!st->active) continue;
        float dx = player_pos[0] - st->pos[0];
        float dz = player_pos[2] - st->pos[2];
        float d2 = dx * dx + dz * dz;

        if (st->kind == BUILD_CAMPFIRE && d2 <= 49.0f) { // Radio 7 metros
            s->near_campfire = true;
        } else if (st->kind == BUILD_SHELTER && d2 <= 12.25f) { // Radio 3.5 metros
            inside_built_shelter = true;
            if (st->level > shelter_lvl) shelter_lvl = st->level;
        }
    }

    if (in_inhabited_refuge || (inside_built_shelter && shelter_lvl >= 3)) {
        // Calor activo en refugio habitado o refugio propio nivel 3: recupera temperatura
        s->cold_bar = fminf(100.0f, s->cold_bar + dt * 6.5f);
        return;
    }

    // Drenaje base de temperatura corporal en ventisca nocturna
    float drain = 1.65f;

    // Aislamiento acumulativo de prendas encontradas en refugios
    if (s->garments_equipped[GARMENT_THERMAL_COAT])   drain *= 0.72f;
    if (s->garments_equipped[GARMENT_WOOL_BEANIE])    drain *= 0.84f;
    if (s->garments_equipped[GARMENT_WIND_GLOVES])    drain *= 0.86f;
    if (s->garments_equipped[GARMENT_INSULATED_BOOTS])drain *= 0.83f;

    if (inside_built_shelter) {
        drain *= (shelter_lvl >= 2) ? 0.45f : 0.65f;
    }

    // Las hogueras reducen el frío en un 50% exacto (y junto a refugio estabilizan/recuperan)
    if (s->near_campfire) {
        drain *= 0.50f;
        if (inside_built_shelter) {
            s->cold_bar = fminf(100.0f, s->cold_bar + dt * 3.5f);
            return;
        }
    }

    s->cold_bar = fmaxf(0.0f, s->cold_bar - drain * dt);
}

bool survival_equip_garment(SurvivalState *s, GarmentKind g) {
    if (g >= MAX_GARMENTS || s->garments_equipped[g]) return false;
    s->garments_equipped[g] = true;
    return true;
}

int survival_build(SurvivalState *s, BuiltKind kind, const float pos[3], float yaw) {
    if (s->structure_count >= MAX_BUILT_STRUCTURES) return -1;
    uint16_t cost_wood = (kind == BUILD_CAMPFIRE) ? 2 : 4;
    if (s->timber_count < cost_wood) return -1;

    s->timber_count -= cost_wood;
    uint8_t idx = s->structure_count++;
    s->structures[idx] = (BuiltStructure){
        .id = (uint32_t)(idx + 1),
        .kind = kind,
        .level = 1,
        .pos = { pos[0], pos[1], pos[2] },
        .yaw = yaw,
        .active = true
    };
    return idx;
}

bool survival_remodel_abandoned(SurvivalState *s, bool *already_remodeled) {
    if (!already_remodeled || *already_remodeled) return false;
    // Remodelar una cabaña abandonada existente cuesta 2 madera en vez de 4 desde cero
    if (s->timber_count < 2) return false;
    s->timber_count -= 2;
    *already_remodeled = true;
    return true;
}

bool survival_remodel_nearest(SurvivalState *s, const float pos[3], float radius) {
    float r2 = radius * radius;
    for (uint8_t i = 0; i < s->structure_count; ++i) {
        BuiltStructure *st = &s->structures[i];
        if (!st->active || st->kind != BUILD_SHELTER || st->level >= 3) continue;
        float dx = pos[0] - st->pos[0];
        float dz = pos[2] - st->pos[2];
        if (dx * dx + dz * dz <= r2 && s->timber_count >= 2) {
            s->timber_count -= 2;
            st->level++;
            return true;
        }
    }
    return false;
}

bool survival_demolish_nearest(SurvivalState *s, const float pos[3], float radius) {
    float r2 = radius * radius;
    for (uint8_t i = 0; i < s->structure_count; ++i) {
        BuiltStructure *st = &s->structures[i];
        if (!st->active) continue;
        float dx = pos[0] - st->pos[0];
        float dz = pos[2] - st->pos[2];
        if (dx * dx + dz * dz <= r2) {
            st->active = false;
            s->timber_count += (st->kind == BUILD_CAMPFIRE) ? 1 : 2;
            return true;
        }
    }
    return false;
}
