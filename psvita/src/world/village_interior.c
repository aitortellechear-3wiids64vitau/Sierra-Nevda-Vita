#include "village_interior.h"
#include "terrain_chunk.h"
#include <math.h>
#include <string.h>

void village_manager_init(VillageManager *vm) {
    memset(vm, 0, sizeof(VillageManager));

    // 1. Tienda de Suministros Abandonada "Almacén El Pino" (Pueblo Paso del Cuervo)
    BuildingInterior *store = &vm->interiors[0];
    store->min_x = -14.5f; store->max_x = -6.5f;
    store->min_z = -46.0f; store->max_z = -37.0f;
    store->floor_y = world_sample_height(-10.5f, -41.5f) + 0.25f;
    store->is_inhabited = false;
    store->prop_count = 5;
    store->props[0] = (InteriorProp){ IPROP_WOOD_COUNTER,  { -10.5f, store->floor_y, -43.0f }, 0.0f, 2.2f };
    store->props[1] = (InteriorProp){ IPROP_CASH_REGISTER, { -10.2f, store->floor_y + 0.95f, -43.0f }, 0.1f, 0.5f };
    store->props[2] = (InteriorProp){ IPROP_SHELF_CANS,    { -13.6f, store->floor_y, -41.5f }, 1.57f, 1.8f };
    store->props[3] = (InteriorProp){ IPROP_WOOD_STOVE,    { -7.4f,  store->floor_y, -44.2f }, 0.0f, 0.8f };
    store->props[4] = (InteriorProp){ IPROP_WALL_MAP,      { -10.5f, store->floor_y + 1.5f, -45.8f }, 0.0f, 0.8f };

    // 2. Cabaña Habitada / Refugio Activo (Pueblo Valle de San Elías)
    BuildingInterior *refuge = &vm->interiors[1];
    refuge->min_x = 12.0f; refuge->max_x = 19.5f;
    refuge->min_z = -92.0f; refuge->max_z = -84.5f;
    refuge->floor_y = world_sample_height(15.7f, -88.2f) + 0.25f;
    refuge->is_inhabited = true;
    refuge->prop_count = 3;
    refuge->props[0] = (InteriorProp){ IPROP_WOOD_STOVE,  { 18.2f, refuge->floor_y, -90.5f }, 0.0f, 0.8f };
    refuge->props[1] = (InteriorProp){ IPROP_UNMADE_BED,  { 13.2f, refuge->floor_y, -89.8f }, 0.0f, 1.6f };
    refuge->props[2] = (InteriorProp){ IPROP_WALL_MAP,    { 15.8f, refuge->floor_y + 1.5f, -91.8f }, 0.0f, 0.8f };

    vm->interior_count = 2;

    // NPCs en Valle de San Elías
    vm->npc_count = 2;
    vm->npcs[0] = (VillageNPC){
        .name = "Marta (Operadora del Refugio)",
        .world_pos = { 14.8f, refuge->floor_y, -87.5f },
        .dialogue_lines = {
            "Llevabas horas perdido en la ventisca. Nadie sube al Paso del Cuervo de noche.",
            "El generador apenas aguanta, pero si encuentras la llave del repetidor norte podrás emitir.",
            "Usa el mapa en papel y tu brújula: la torre está al norte del desfiladero, pasado el camión hundido."
        },
        .line_count = 3,
        .gives_clue_hint = true
    };
    vm->npcs[1] = (VillageNPC){
        .name = "Tomás (Mecánico)",
        .world_pos = { 9.2f, world_sample_height(9.2f, -82.0f), -82.0f },
        .dialogue_lines = {
            "Esa farola parpadeante marca la entrada del Valle. No te alejes del cableado eléctrico.",
            "En la tienda abandonada de Paso del Cuervo dejamos la grabadora detrás del mostrador."
        },
        .line_count = 2,
        .gives_clue_hint = false
    };

    // Luces cálidas activas (solo en pueblos habitados y alguna farola agonizante)
    vm->light_count = 3;
    vm->active_lights[0] = (VitaPointLight){
        .pos = { 15.8f, refuge->floor_y + 1.9f, -88.2f },
        .color = { 1.0f, 0.62f, 0.28f },
        .intensity = 1.9f,
        .radius = 16.0f,
        .flicker = false
    };
    vm->active_lights[1] = (VitaPointLight){
        .pos = { 9.5f, world_sample_height(9.5f, -82.0f) + 3.6f, -82.0f },
        .color = { 1.0f, 0.72f, 0.36f },
        .intensity = 1.3f,
        .radius = 14.0f,
        .flicker = true
    };
    vm->active_lights[2] = (VitaPointLight){
        .pos = { -6.0f, world_sample_height(-6.0f, -35.0f) + 3.8f, -35.0f },
        .color = { 0.85f, 0.58f, 0.30f },
        .intensity = 0.65f,
        .radius = 9.0f,
        .flicker = true // Farola moribunda en el pueblo abandonado
    };
}

GroundSurfaceType village_check_player_surface(VillageManager *vm, float px, float pz, float *out_floor_y) {
    vm->player_indoors = false;
    for (uint8_t i = 0; i < vm->interior_count; ++i) {
        const BuildingInterior *b = &vm->interiors[i];
        if (px >= b->min_x && px <= b->max_x && pz >= b->min_z && pz <= b->max_z) {
            vm->player_indoors = true;
            *out_floor_y = b->floor_y;
            return SURFACE_WOOD_FLOOR;
        }
    }
    *out_floor_y = world_sample_height(px, pz);
    return SURFACE_DEEP_SNOW;
}

static bool test_push_aabb(float *px, float *pz, float radius,
                           float min_x, float max_x, float min_z, float max_z, bool apply_push) {
    float cx = (*px < min_x) ? min_x : ((*px > max_x) ? max_x : *px);
    float cz = (*pz < min_z) ? min_z : ((*pz > max_z) ? max_z : *pz);
    float dx = *px - cx;
    float dz = *pz - cz;
    float dist2 = dx * dx + dz * dz;
    if (dist2 >= radius * radius) return false;
    if (!apply_push) return true;

    if (dist2 > 1e-6f) {
        float dist = sqrtf(dist2);
        float push = radius - dist;
        *px += (dx / dist) * push;
        *pz += (dz / dist) * push;
    } else {
        float dl = fabsf(*px - min_x), dr = fabsf(max_x - *px);
        float dt = fabsf(*pz - min_z), db = fabsf(max_z - *pz);
        float m = dl;
        if (dr < m) m = dr;
        if (dt < m) m = dt;
        if (db < m) m = db;
        if (m == dl)      *px = min_x - radius;
        else if (m == dr) *px = max_x + radius;
        else if (m == dt) *pz = min_z - radius;
        else              *pz = max_z + radius;
    }
    return true;
}

static bool test_push_circle(float *px, float *pz, float radius,
                             float ox, float oz, float orad, bool apply_push) {
    float dx = *px - ox;
    float dz = *pz - oz;
    float sum = radius + orad;
    float dist2 = dx * dx + dz * dz;
    if (dist2 >= sum * sum) return false;
    if (!apply_push) return true;

    float dist = sqrtf(dist2);
    if (dist > 1e-5f) {
        float push = sum - dist;
        *px += (dx / dist) * push;
        *pz += (dz / dist) * push;
    } else {
        *px = ox + sum;
    }
    return true;
}

static bool collide_building_interior(const BuildingInterior *b, float *px, float *pz, float radius, bool apply_push) {
    bool hit = false;
    const float wt = 0.24f;
    float mid_x = 0.5f * (b->min_x + b->max_x);
    float door_half = 0.88f;

    /* Paredes trasera (-Z), izquierda (-X) y derecha (+X) */
    hit |= test_push_aabb(px, pz, radius, b->min_x - wt, b->max_x + wt, b->min_z - wt, b->min_z + wt, apply_push);
    hit |= test_push_aabb(px, pz, radius, b->min_x - wt, b->min_x + wt, b->min_z - wt, b->max_z + wt, apply_push);
    hit |= test_push_aabb(px, pz, radius, b->max_x - wt, b->max_x + wt, b->min_z - wt, b->max_z + wt, apply_push);

    /* Pared frontal (+Z) dividida en dos tramos dejando libre el vano central de la puerta */
    hit |= test_push_aabb(px, pz, radius, b->min_x - wt, mid_x - door_half, b->max_z - wt, b->max_z + wt, apply_push);
    hit |= test_push_aabb(px, pz, radius, mid_x + door_half, b->max_x + wt, b->max_z - wt, b->max_z + wt, apply_push);

    /* Mobiliario interior sólido */
    for (uint8_t p = 0; p < b->prop_count; ++p) {
        const InteriorProp *prop = &b->props[p];
        if (prop->kind == IPROP_WALL_MAP || prop->kind == IPROP_TILTED_FRAME || prop->kind == IPROP_CASH_REGISTER) {
            continue;
        }
        float r = prop->bound_radius * 0.45f;
        if (r < 0.35f) r = 0.35f;
        hit |= test_push_circle(px, pz, radius, prop->pos[0], prop->pos[2], r, apply_push);
    }
    return hit;
}

static bool collide_built_shelter(const BuiltStructure *st, float *px, float *pz, float radius, bool apply_push) {
    float c = cosf(st->yaw);
    float s = sinf(st->yaw);
    float dx = *px - st->pos[0];
    float dz = *pz - st->pos[2];

    /* Transformar al espacio local del refugio */
    float lx = dx * c + dz * s;
    float lz = -dx * s + dz * c;
    bool hit = false;

    const float hw = 2.0f;
    const float hd = 2.0f;
    const float wt = 0.20f;

    hit |= test_push_aabb(&lx, &lz, radius, -hw - wt, hw + wt, -hd - wt, -hd + wt, apply_push);
    hit |= test_push_aabb(&lx, &lz, radius, -hw - wt, -hw + wt, -hd - wt, hd + wt, apply_push);
    hit |= test_push_aabb(&lx, &lz, radius, hw - wt, hw + wt, -hd - wt, hd + wt, apply_push);
    hit |= test_push_aabb(&lx, &lz, radius, -hw - wt, -0.82f, hd - wt, hd + wt, apply_push);
    hit |= test_push_aabb(&lx, &lz, radius, 0.82f, hw + wt, hd - wt, hd + wt, apply_push);

    if (st->level >= 3) {
        hit |= test_push_circle(&lx, &lz, radius, -1.12f, -1.12f, 0.46f, apply_push);
    }

    if (apply_push && hit) {
        *px = st->pos[0] + lx * c - lz * s;
        *pz = st->pos[2] + lx * s + lz * c;
    }
    return hit;
}

bool village_check_collision(const VillageManager *vm, float nx, float nz, float radius) {
    float tx = nx, tz = nz;
    for (uint8_t i = 0; i < vm->interior_count; ++i) {
        if (collide_building_interior(&vm->interiors[i], &tx, &tz, radius, false)) {
            return true;
        }
    }
    return false;
}

void village_resolve_collision(const VillageManager *vm, const SurvivalState *surv,
                               float *px, float *pz, float radius) {
    if (!vm || !px || !pz) return;
    for (int pass = 0; pass < 2; ++pass) {
        for (uint8_t i = 0; i < vm->interior_count; ++i) {
            collide_building_interior(&vm->interiors[i], px, pz, radius, true);
        }
        if (surv) {
            for (uint8_t i = 0; i < surv->structure_count; ++i) {
                const BuiltStructure *st = &surv->structures[i];
                if (!st->active) continue;
                if (st->kind == BUILD_CAMPFIRE) {
                    test_push_circle(px, pz, radius, st->pos[0], st->pos[2], 0.56f, true);
                } else if (st->kind == BUILD_SHELTER) {
                    collide_built_shelter(st, px, pz, radius, true);
                }
            }
        }
    }
}

int village_try_talk_npc(VillageManager *vm, const float player_pos[3], float max_dist) {
    float r2 = max_dist * max_dist;
    for (uint8_t i = 0; i < vm->npc_count; ++i) {
        float dx = player_pos[0] - vm->npcs[i].world_pos[0];
        float dz = player_pos[2] - vm->npcs[i].world_pos[2];
        if (dx * dx + dz * dz <= r2) {
            vm->npcs[i].current_line = (vm->npcs[i].current_line + 1) % vm->npcs[i].line_count;
            return i;
        }
    }
    return -1;
}

void village_gather_nearest_lights(const VillageManager *vm, const float player_pos[3],
                                   VitaPointLight out_lights[MAX_POINT_LIGHTS_ACTIVE],
                                   uint8_t *out_count, float time_sec) {
    *out_count = 0;
    for (uint8_t i = 0; i < vm->light_count && *out_count < MAX_POINT_LIGHTS_ACTIVE; ++i) {
        float dx = player_pos[0] - vm->active_lights[i].pos[0];
        float dz = player_pos[2] - vm->active_lights[i].pos[2];
        if (dx * dx + dz * dz < 48.0f * 48.0f) {
            VitaPointLight l = vm->active_lights[i];
            if (l.flicker) {
                float f = 0.65f + 0.35f * sinf(time_sec * 17.0f + (float)i * 4.1f);
                if (sinf(time_sec * 3.7f) > 0.85f) f *= 0.15f;
                l.intensity *= f;
            }
            out_lights[(*out_count)++] = l;
        }
    }
}
