#include "village_interior.h"
#include "terrain_chunk.h"
#include <math.h>
#include <string.h>

static void setup_building(BuildingInterior *b, float cx, float cz, float half_w, float half_d,
                           float floor_y, bool inhabited, bool remodelable, const char *name) {
    memset(b, 0, sizeof(BuildingInterior));
    b->min_x = cx - half_w;
    b->max_x = cx + half_w;
    b->min_z = cz - half_d;
    b->max_z = cz + half_d;
    b->floor_y = floor_y;
    b->is_inhabited = inhabited;
    b->is_abandoned_remodelable = remodelable;
    b->remodeled = false;
    b->name = name;

    b->prop_count = 4;
    b->props[0] = (InteriorProp){ IPROP_WOOD_STOVE,   { b->max_x - 1.1f, floor_y, b->min_z + 1.1f }, 0.0f, 0.75f };
    b->props[1] = (InteriorProp){ IPROP_UNMADE_BED,   { b->min_x + 1.2f, floor_y, b->min_z + 1.4f }, 0.0f, 1.35f };
    b->props[2] = (InteriorProp){ IPROP_WOOD_COUNTER, { cx, floor_y, b->min_z + 1.3f }, 0.0f, 1.45f };
    b->props[3] = (InteriorProp){ IPROP_WALL_MAP,     { cx, floor_y + 1.55f, b->min_z + 0.2f }, 0.0f, 0.5f };
}

void village_manager_init(VillageManager *vm) {
    memset(vm, 0, sizeof(VillageManager));
}

void village_manager_init_seeded(VillageManager *vm, const ProceduralWorldSeed *ws) {
    memset(vm, 0, sizeof(VillageManager));
    if (!ws) return;

    /* 0: Aldea Abandonada (Remodelable por 2 madera) */
    float y0 = world_gen_sample_height(ws, ws->zones[0].x, ws->zones[0].z) + 0.22f;
    setup_building(&vm->interiors[0], ws->zones[0].x, ws->zones[0].z, 3.6f, 3.6f, y0, false, true, "CABANA ABANDONADA 1");

    /* 1: Almacen El Pino (Tienda de Suministros) */
    float y1 = world_gen_sample_height(ws, ws->zones[1].x, ws->zones[1].z) + 0.22f;
    setup_building(&vm->interiors[1], ws->zones[1].x, ws->zones[1].z, 4.0f, 3.8f, y1, false, true, "ALMACEN EL PINO");

    /* 2: Refugio Habitada Valle de San Elias (Calor y NPC Marta) */
    float y2 = world_gen_sample_height(ws, ws->zones[2].x, ws->zones[2].z) + 0.22f;
    setup_building(&vm->interiors[2], ws->zones[2].x, ws->zones[2].z, 3.8f, 3.8f, y2, true, false, "REFUGIO SAN ELIAS");

    /* 3: Cabana del Norte (Abandonada remodelable) */
    float y3 = world_gen_sample_height(ws, ws->zones[3].x, ws->zones[3].z) + 0.22f;
    setup_building(&vm->interiors[3], ws->zones[3].x, ws->zones[3].z, 3.4f, 3.4f, y3, false, true, "CABANA DEL NORTE");

    /* 4: Campamento Sur Habitado (Calor y NPC Tomas) */
    float y4 = world_gen_sample_height(ws, ws->zones[4].x, ws->zones[4].z) + 0.22f;
    setup_building(&vm->interiors[4], ws->zones[4].x, ws->zones[4].z, 3.5f, 3.5f, y4, true, false, "CAMPAMENTO SUR");

    vm->interior_count = 5;

    vm->npc_count = 2;
    vm->npcs[0] = (VillageNPC){
        .name = "MARTA (REFUGIO)",
        .world_pos = { ws->zones[2].x - 1.2f, y2, ws->zones[2].z + 0.4f },
        .dialogue_lines = {
            "CALIENTATE JUNTO A LA ESTUFA. BUSCA PRENDAS Y 4 PISTAS.",
            "EN MODO HARDCORE EL HELICOPTERO ESTA JUNTO A LA TORRE.",
            "EN MODO RELAJADO REPARA UNA CAMIONETA CON 5 PIEZAS."
        },
        .line_count = 3,
        .gives_clue_hint = true
    };
    vm->npcs[1] = (VillageNPC){
        .name = "TOMAS (MECANICO)",
        .world_pos = { ws->zones[4].x + 1.1f, y4, ws->zones[4].z + 0.5f },
        .dialogue_lines = {
            "LAS 5 CAMIONETAS DEL VALLE NECESITAN 5 PIEZAS CADA UNA.",
            "PUEDES REMODELAR CABANAS ABANDONADAS CON [X] POR 2 MADERA."
        },
        .line_count = 2,
        .gives_clue_hint = false
    };

    vm->light_count = 4;
    vm->active_lights[0] = (VitaPointLight){
        .pos = { ws->zones[2].x, y2 + 2.1f, ws->zones[2].z },
        .color = { 1.0f, 0.62f, 0.26f }, .intensity = 2.0f, .radius = 15.0f, .flicker = false
    };
    vm->active_lights[1] = (VitaPointLight){
        .pos = { ws->zones[4].x, y4 + 2.1f, ws->zones[4].z },
        .color = { 1.0f, 0.66f, 0.30f }, .intensity = 1.8f, .radius = 14.0f, .flicker = false
    };
    vm->active_lights[2] = (VitaPointLight){
        .pos = { ws->zones[1].x + 3.8f, y1 + 3.2f, ws->zones[1].z + 4.8f },
        .color = { 0.9f, 0.60f, 0.32f }, .intensity = 0.75f, .radius = 10.0f, .flicker = true
    };
    vm->active_lights[3] = (VitaPointLight){
        .pos = { ws->zones[5].x, world_gen_sample_height(ws, ws->zones[5].x, ws->zones[5].z) + 9.0f, ws->zones[5].z },
        .color = { 1.0f, 0.18f, 0.14f }, .intensity = 2.2f, .radius = 18.0f, .flicker = true
    };
}

void village_manager_apply_remodel_mask(VillageManager *vm, uint32_t mask) {
    if (!vm) return;
    for (uint8_t i = 0; i < vm->interior_count && i < 32; ++i) {
        if ((mask & (1u << i)) != 0u) {
            vm->interiors[i].remodeled = true;
            vm->interiors[i].is_inhabited = true;
        }
    }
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
    float door_half = 0.90f;

    hit |= test_push_aabb(px, pz, radius, b->min_x - wt, b->max_x + wt, b->min_z - wt, b->min_z + wt, apply_push);
    hit |= test_push_aabb(px, pz, radius, b->min_x - wt, b->min_x + wt, b->min_z - wt, b->max_z + wt, apply_push);
    hit |= test_push_aabb(px, pz, radius, b->max_x - wt, b->max_x + wt, b->min_z - wt, b->max_z + wt, apply_push);
    hit |= test_push_aabb(px, pz, radius, b->min_x - wt, mid_x - door_half, b->max_z - wt, b->max_z + wt, apply_push);
    hit |= test_push_aabb(px, pz, radius, mid_x + door_half, b->max_x + wt, b->max_z - wt, b->max_z + wt, apply_push);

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
                               const ProceduralWorldSeed *ws,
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
        if (ws) {
            for (int t = 0; t < MAX_TRUCKS; ++t) {
                test_push_circle(px, pz, radius, ws->trucks[t].pos[0], ws->trucks[t].pos[2], 1.75f, true);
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

int village_find_remodelable_cabin(const VillageManager *vm, const float player_pos[3], float max_dist) {
    if (!vm || !player_pos) return -1;
    float r2 = max_dist * max_dist;
    for (uint8_t i = 0; i < vm->interior_count; ++i) {
        const BuildingInterior *b = &vm->interiors[i];
        if (!b->is_abandoned_remodelable || b->remodeled) continue;
        float cx = 0.5f * (b->min_x + b->max_x);
        float cz = 0.5f * (b->min_z + b->max_z);
        float dx = player_pos[0] - cx;
        float dz = player_pos[2] - cz;
        if (dx * dx + dz * dz <= r2) return i;
    }
    return -1;
}

void village_gather_scene_lights(const VillageManager *vm, const SurvivalState *surv,
                                 const ProceduralWorldSeed *ws,
                                 const float player_pos[3], float time_sec,
                                 VitaDynamicLight out_lights[MAX_SCENE_LIGHTS],
                                 uint8_t *out_count) {
    uint8_t count = 0;
    if (vm) {
        for (uint8_t i = 0; i < vm->light_count && count < MAX_SCENE_LIGHTS; ++i) {
            float dx = player_pos[0] - vm->active_lights[i].pos[0];
            float dz = player_pos[2] - vm->active_lights[i].pos[2];
            if (dx * dx + dz * dz < 48.0f * 48.0f) {
                float inten = vm->active_lights[i].intensity;
                if (vm->active_lights[i].flicker) {
                    float f = 0.65f + 0.35f * sinf(time_sec * 11.0f + (float)i * 3.1f);
                    inten *= f;
                }
                out_lights[count++] = (VitaDynamicLight){
                    .pos = { vm->active_lights[i].pos[0], vm->active_lights[i].pos[1], vm->active_lights[i].pos[2] },
                    .color = { vm->active_lights[i].color[0], vm->active_lights[i].color[1], vm->active_lights[i].color[2] },
                    .intensity = inten,
                    .radius = vm->active_lights[i].radius
                };
            }
        }
        for (uint8_t i = 0; i < vm->interior_count && count < MAX_SCENE_LIGHTS; ++i) {
            const BuildingInterior *b = &vm->interiors[i];
            if (!b->remodeled) continue;
            float cx = 0.5f * (b->min_x + b->max_x);
            float cz = 0.5f * (b->min_z + b->max_z);
            float dx = player_pos[0] - cx, dz = player_pos[2] - cz;
            if (dx * dx + dz * dz < 42.0f * 42.0f) {
                out_lights[count++] = (VitaDynamicLight){
                    .pos = { cx, b->floor_y + 2.0f, cz },
                    .color = { 1.0f, 0.68f, 0.30f },
                    .intensity = 1.85f,
                    .radius = 13.0f
                };
            }
        }
    }
    if (surv) {
        for (uint8_t i = 0; i < surv->structure_count && count < MAX_SCENE_LIGHTS; ++i) {
            const BuiltStructure *st = &surv->structures[i];
            if (!st->active) continue;
            float dx = player_pos[0] - st->pos[0];
            float dz = player_pos[2] - st->pos[2];
            if (dx * dx + dz * dz > 44.0f * 44.0f) continue;

            if (st->kind == BUILD_CAMPFIRE) {
                float pulse = 0.85f + 0.25f * sinf(time_sec * 16.0f + (float)i * 2.1f);
                out_lights[count++] = (VitaDynamicLight){
                    .pos = { st->pos[0], st->pos[1] + 0.7f, st->pos[2] },
                    .color = { 1.0f, 0.52f, 0.16f },
                    .intensity = 2.25f * pulse,
                    .radius = 12.0f
                };
            } else if (st->kind == BUILD_SHELTER && st->level >= 3) {
                out_lights[count++] = (VitaDynamicLight){
                    .pos = { st->pos[0], st->pos[1] + 1.8f, st->pos[2] },
                    .color = { 1.0f, 0.66f, 0.28f },
                    .intensity = 1.9f,
                    .radius = 11.0f
                };
            }
        }
    }
    if (ws) {
        for (int t = 0; t < MAX_TRUCKS && count < MAX_SCENE_LIGHTS; ++t) {
            if (!ws->trucks[t].repaired) continue;
            float dx = player_pos[0] - ws->trucks[t].pos[0];
            float dz = player_pos[2] - ws->trucks[t].pos[2];
            if (dx * dx + dz * dz < 42.0f * 42.0f) {
                out_lights[count++] = (VitaDynamicLight){
                    .pos = { ws->trucks[t].pos[0], ws->trucks[t].pos[1] + 1.4f, ws->trucks[t].pos[2] },
                    .color = { 0.95f, 0.98f, 0.75f },
                    .intensity = 1.9f,
                    .radius = 14.0f
                };
            }
        }
    }
    *out_count = count;
}

static void render_building(const BuildingInterior *b) {
    float cx = 0.5f * (b->min_x + b->max_x);
    float cz = 0.5f * (b->min_z + b->max_z);
    float w = b->max_x - b->min_x;
    float d = b->max_z - b->min_z;
    float fy = b->floor_y;
    bool warm = b->is_inhabited || b->remodeled;

    float wr = warm ? 0.68f : 0.36f;
    float wg = warm ? 0.44f : 0.32f;
    float wb = warm ? 0.26f : 0.29f;
    float win_em = warm ? 0.75f : 0.04f;

    /* Suelo de madera */
    vita_renderer_draw_box(cx, fy - 0.12f, cz, w + 0.4f, 0.24f, d + 0.4f, 0.0f,
                           VITA_MAT_WOOD, wr * 0.85f, wg * 0.85f, wb * 0.85f, 0.0f);

    /* Paredes trasera, izquierda, derecha */
    float wall_h = 2.9f;
    vita_renderer_draw_box(cx, fy + wall_h * 0.5f, b->min_z, w, wall_h, 0.28f, 0.0f,
                           VITA_MAT_WOOD, wr, wg, wb, 0.0f);
    vita_renderer_draw_box(b->min_x, fy + wall_h * 0.5f, cz, 0.28f, wall_h, d, 0.0f,
                           VITA_MAT_WOOD, wr, wg, wb, 0.0f);
    vita_renderer_draw_box(b->max_x, fy + wall_h * 0.5f, cz, 0.28f, wall_h, d, 0.0f,
                           VITA_MAT_WOOD, wr, wg, wb, 0.0f);

    /* Pared frontal dividida en dos dejando puerta central abierta (1.8m) */
    float side_w = (w - 1.8f) * 0.5f;
    if (side_w > 0.2f) {
        vita_renderer_draw_box(b->min_x + side_w * 0.5f, fy + wall_h * 0.5f, b->max_z, side_w, wall_h, 0.28f, 0.0f,
                               VITA_MAT_WOOD, wr, wg, wb, 0.0f);
        vita_renderer_draw_box(b->max_x - side_w * 0.5f, fy + wall_h * 0.5f, b->max_z, side_w, wall_h, 0.28f, 0.0f,
                               VITA_MAT_WOOD, wr, wg, wb, 0.0f);
    }
    /* Dintel superior de la puerta */
    vita_renderer_draw_box(cx, fy + 2.55f, b->max_z, 1.9f, 0.7f, 0.28f, 0.0f,
                           VITA_MAT_WOOD, wr, wg, wb, 0.0f);

    /* Ventana cálida o tapiada */
    vita_renderer_draw_box(b->min_x - 0.16f, fy + 1.55f, cz, 0.08f, 0.9f, 1.3f, 0.0f,
                           VITA_MAT_SOLID_WHITE, 1.0f, 0.68f, 0.28f, win_em);
    vita_renderer_draw_box(b->max_x + 0.16f, fy + 1.55f, cz, 0.08f, 0.9f, 1.3f, 0.0f,
                           VITA_MAT_SOLID_WHITE, 1.0f, 0.68f, 0.28f, win_em);

    /* Techo nevado */
    vita_renderer_draw_box(cx, fy + wall_h + 0.25f, cz, w + 0.8f, 0.45f, d + 0.8f, 0.0f,
                           VITA_MAT_SNOW, 0.76f, 0.82f, 0.92f, 0.0f);

    /* Mobiliario interior: estufa, cama, mostrador */
    vita_renderer_draw_cylinder(b->max_x - 1.1f, fy, b->min_z + 1.1f, 0.42f, 1.1f,
                                VITA_MAT_METAL, 0.35f, 0.35f, 0.38f, warm ? 0.15f : 0.0f);
    if (warm) {
        vita_renderer_draw_box(b->max_x - 1.1f, fy + 0.52f, b->min_z + 1.48f, 0.36f, 0.26f, 0.10f, 0.0f,
                               VITA_MAT_SOLID_WHITE, 1.0f, 0.48f, 0.12f, 0.9f);
    }
    vita_renderer_draw_box(b->min_x + 1.2f, fy + 0.35f, b->min_z + 1.4f, 1.5f, 0.65f, 2.1f, 0.0f,
                           VITA_MAT_WOOD, 0.55f, 0.38f, 0.26f, 0.0f);
    vita_renderer_draw_box(cx, fy + 0.48f, b->min_z + 1.3f, 2.0f, 0.92f, 0.75f, 0.0f,
                           VITA_MAT_WOOD, 0.52f, 0.36f, 0.22f, 0.0f);
}

static void render_truck(const RustedTruck *tr, float time_sec) {
    float x = tr->pos[0], y = tr->pos[1], z = tr->pos[2];
    float cr = tr->repaired ? 0.28f : 0.52f;
    float cg = tr->repaired ? 0.54f : 0.28f;
    float cb = tr->repaired ? 0.32f : 0.20f;
    /* Chasis y caja trasera */
    vita_renderer_draw_box(x, y + 0.85f, z, 2.1f, 0.85f, 4.4f, tr->rot_y,
                           VITA_MAT_METAL, cr, cg, cb, 0.0f);
    /* Cabina */
    float s = sinf(tr->rot_y), c = cosf(tr->rot_y);
    vita_renderer_draw_box(x + s * 0.6f, y + 1.58f, z + c * 0.6f, 1.9f, 0.85f, 1.7f, tr->rot_y,
                           VITA_MAT_METAL, cr * 1.1f, cg * 1.1f, cb * 1.1f, 0.0f);
    /* 4 Ruedas */
    const float wx[4] = { -1.0f, 1.0f, -1.0f, 1.0f };
    const float wz[4] = { -1.35f, -1.35f, 1.35f, 1.35f };
    for (int w = 0; w < 4; ++w) {
        float px = x + wx[w] * c + wz[w] * s;
        float pz = z - wx[w] * s + wz[w] * c;
        vita_renderer_draw_cylinder(px, y, pz, 0.42f, 0.55f, VITA_MAT_METAL, 0.14f, 0.14f, 0.16f, 0.0f);
    }
    /* Faros encendidos si está reparada o baliza sutil de hallazgo */
    float blink = tr->repaired ? 1.0f : (0.18f + 0.14f * sinf(time_sec * 3.0f));
    vita_renderer_draw_box(x + s * 2.22f, y + 0.92f, z + c * 2.22f, 1.4f, 0.22f, 0.14f, tr->rot_y,
                           VITA_MAT_SOLID_WHITE, 1.0f, 0.90f, 0.50f, blink);
}

static void render_helicopter(const float pos[3], float time_sec) {
    float x = pos[0], y = pos[1], z = pos[2];
    /* Patines */
    vita_renderer_draw_box(x - 1.1f, y + 0.25f, z, 0.14f, 0.18f, 3.8f, 0.0f, VITA_MAT_METAL, 0.3f, 0.3f, 0.35f, 0.0f);
    vita_renderer_draw_box(x + 1.1f, y + 0.25f, z, 0.14f, 0.18f, 3.8f, 0.0f, VITA_MAT_METAL, 0.3f, 0.3f, 0.35f, 0.0f);
    /* Fuselaje */
    vita_renderer_draw_box(x, y + 1.25f, z, 2.2f, 1.55f, 4.2f, 0.0f, VITA_MAT_METAL, 0.82f, 0.36f, 0.18f, 0.08f);
    /* Cola */
    vita_renderer_draw_box(x, y + 1.45f, z + 3.4f, 0.45f, 0.45f, 3.2f, 0.0f, VITA_MAT_METAL, 0.78f, 0.34f, 0.16f, 0.06f);
    /* Aspas giratorias */
    float spin = time_sec * 6.5f;
    vita_renderer_draw_box(x, y + 2.25f, z, 7.6f, 0.08f, 0.26f, spin, VITA_MAT_METAL, 0.75f, 0.75f, 0.80f, 0.10f);
    vita_renderer_draw_box(x, y + 2.25f, z, 0.26f, 0.08f, 7.6f, spin, VITA_MAT_METAL, 0.75f, 0.75f, 0.80f, 0.10f);
    /* Baliza roja de evacuación */
    float beacon = (sinf(time_sec * 5.0f) > 0.0f) ? 1.0f : 0.15f;
    vita_renderer_draw_box(x, y + 2.45f, z, 0.32f, 0.32f, 0.32f, 0.0f, VITA_MAT_SOLID_WHITE, 1.0f, 0.20f, 0.15f, beacon);
}

void village_render_scene(const VillageManager *vm, const SurvivalState *surv,
                          const ProceduralWorldSeed *ws, const ClueJournal *journal,
                          const VitaNetClient *net,
                          const float cam_pos[3], float time_sec) {
    /* 1. Edificios / Refugios / Tienda */
    if (vm) {
        for (uint8_t i = 0; i < vm->interior_count; ++i) {
            const BuildingInterior *b = &vm->interiors[i];
            float cx = 0.5f * (b->min_x + b->max_x);
            float cz = 0.5f * (b->min_z + b->max_z);
            float dx = cx - cam_pos[0], dz = cz - cam_pos[2];
            if (dx * dx + dz * dz < 46.0f * 46.0f) {
                render_building(b);
            }
        }
        /* NPCs */
        for (uint8_t n = 0; n < vm->npc_count; ++n) {
            const VillageNPC *npc = &vm->npcs[n];
            float dx = npc->world_pos[0] - cam_pos[0], dz = npc->world_pos[2] - cam_pos[2];
            if (dx * dx + dz * dz < 36.0f * 36.0f) {
                vita_renderer_draw_cylinder(npc->world_pos[0], npc->world_pos[1], npc->world_pos[2],
                                            0.32f, 1.45f, VITA_MAT_WOOD, 0.90f, 0.50f, 0.22f, 0.12f);
                vita_renderer_draw_box(npc->world_pos[0], npc->world_pos[1] + 1.62f, npc->world_pos[2],
                                       0.34f, 0.34f, 0.34f, 0.0f, VITA_MAT_SOLID_WHITE, 0.95f, 0.80f, 0.68f, 0.12f);
            }
        }
    }

    /* 2. Estructuras construidas por el jugador: Hogueras y Refugios Lv1-3 */
    if (surv) {
        for (uint8_t i = 0; i < surv->structure_count; ++i) {
            const BuiltStructure *st = &surv->structures[i];
            if (!st->active) continue;
            float dx = st->pos[0] - cam_pos[0], dz = st->pos[2] - cam_pos[2];
            if (dx * dx + dz * dz > 44.0f * 44.0f) continue;

            if (st->kind == BUILD_CAMPFIRE) {
                float fl = 0.75f + 0.25f * sinf(time_sec * 18.0f + (float)i);
                vita_renderer_draw_box(st->pos[0], st->pos[1] + 0.12f, st->pos[2], 0.9f, 0.18f, 0.22f, 0.7f,
                                       VITA_MAT_WOOD, 0.45f, 0.28f, 0.16f, 0.0f);
                vita_renderer_draw_box(st->pos[0], st->pos[1] + 0.12f, st->pos[2], 0.9f, 0.18f, 0.22f, -0.7f,
                                       VITA_MAT_WOOD, 0.45f, 0.28f, 0.16f, 0.0f);
                vita_renderer_draw_cone(st->pos[0], st->pos[1] + 0.15f, st->pos[2], 0.30f * fl, 0.85f * fl,
                                        VITA_MAT_SOLID_WHITE, 1.0f, 0.48f, 0.10f, 0.95f);
            } else {
                float x = st->pos[0], y = st->pos[1], z = st->pos[2];
                vita_renderer_draw_box(x, y + 0.05f, z, 4.0f, 0.16f, 4.0f, st->yaw,
                                       VITA_MAT_WOOD, 0.56f, 0.38f, 0.24f, 0.0f);
                float c = cosf(st->yaw), s = sinf(st->yaw);
                float wall_h = (st->level >= 2) ? 2.5f : 2.1f;
                /* Pared trasera, izquierda, derecha */
                vita_renderer_draw_box(x - (-2.0f)*s, y + wall_h*0.5f, z + (-2.0f)*c, 4.0f, wall_h, 0.22f, st->yaw,
                                       VITA_MAT_WOOD, 0.62f, 0.42f, 0.26f, 0.0f);
                vita_renderer_draw_box(x + (-2.0f)*c, y + wall_h*0.5f, z - (-2.0f)*s, 0.22f, wall_h, 4.0f, st->yaw,
                                       VITA_MAT_WOOD, 0.62f, 0.42f, 0.26f, 0.0f);
                vita_renderer_draw_box(x + ( 2.0f)*c, y + wall_h*0.5f, z - ( 2.0f)*s, 0.22f, wall_h, 4.0f, st->yaw,
                                       VITA_MAT_WOOD, 0.62f, 0.42f, 0.26f, 0.0f);
                /* Techo */
                vita_renderer_draw_box(x, y + wall_h + 0.16f, z, 4.4f, 0.28f, 4.4f, st->yaw,
                                       VITA_MAT_SNOW, 0.72f, 0.78f, 0.88f, 0.0f);
                /* Estufa térmica en nivel 3 */
                if (st->level >= 3) {
                    vita_renderer_draw_cylinder(x - 1.12f * c + 1.12f * s, y, z + 1.12f * s + 1.12f * c,
                                                0.35f, 1.0f, VITA_MAT_SOLID_WHITE, 1.0f, 0.52f, 0.16f, 0.85f);
                }
            }
        }
    }

    /* 3. Torre de Radio + Helicóptero + 5 Camionetas + Recogibles */
    if (ws) {
        /* Torre de Radio */
        float tx = ws->zones[5].x, tz = ws->zones[5].z;
        float tdx = tx - cam_pos[0], tdz = tz - cam_pos[2];
        if (tdx * tdx + tdz * tdz < 50.0f * 50.0f) {
            float ty = world_gen_sample_height(ws, tx, tz);
            vita_renderer_draw_cylinder(tx, ty, tz, 0.35f, 9.5f, VITA_MAT_METAL, 0.55f, 0.58f, 0.62f, 0.05f);
            float blink = (sinf(time_sec * 4.5f) > 0.0f) ? 1.0f : 0.15f;
            vita_renderer_draw_box(tx, ty + 9.7f, tz, 0.45f, 0.45f, 0.45f, 0.0f,
                                   VITA_MAT_SOLID_WHITE, 1.0f, 0.15f, 0.15f, blink);
        }

        /* Helicóptero (siempre visible en el mapa como referencia y extracción en Hardcore) */
        float hdx = ws->helicopter_pos[0] - cam_pos[0], hdz = ws->helicopter_pos[2] - cam_pos[2];
        if (hdx * hdx + hdz * hdz < 48.0f * 48.0f) {
            render_helicopter(ws->helicopter_pos, time_sec);
        }

        /* 5 Camionetas oxidadas */
        for (int t = 0; t < MAX_TRUCKS; ++t) {
            float dx = ws->trucks[t].pos[0] - cam_pos[0], dz = ws->trucks[t].pos[2] - cam_pos[2];
            if (dx * dx + dz * dz < 46.0f * 46.0f) {
                render_truck(&ws->trucks[t], time_sec);
            }
        }

        /* Cajas de piezas de camioneta */
        for (int p = 0; p < MAX_TRUCK_PART_PICKUPS; ++p) {
            if (ws->part_pickups[p].collected) continue;
            float dx = ws->part_pickups[p].pos[0] - cam_pos[0], dz = ws->part_pickups[p].pos[2] - cam_pos[2];
            if (dx * dx + dz * dz < 36.0f * 36.0f) {
                float bob = 0.35f + 0.08f * sinf(time_sec * 3.0f + (float)p);
                vita_renderer_draw_box(ws->part_pickups[p].pos[0], ws->part_pickups[p].pos[1] + bob,
                                       ws->part_pickups[p].pos[2], 0.65f, 0.48f, 0.65f, time_sec * 0.8f,
                                       VITA_MAT_METAL, 0.95f, 0.62f, 0.18f, 0.42f);
            }
        }

        /* 4 Prendas térmicas */
        for (int g = 0; g < MAX_GARMENTS; ++g) {
            if (ws->garment_pickups[g].collected) continue;
            float dx = ws->garment_pickups[g].pos[0] - cam_pos[0], dz = ws->garment_pickups[g].pos[2] - cam_pos[2];
            if (dx * dx + dz * dz < 36.0f * 36.0f) {
                float bob = 0.35f + 0.10f * sinf(time_sec * 3.4f + (float)g);
                vita_renderer_draw_box(ws->garment_pickups[g].pos[0], ws->garment_pickups[g].pos[1] + bob,
                                       ws->garment_pickups[g].pos[2], 0.55f, 0.55f, 0.35f, time_sec,
                                       VITA_MAT_SOLID_WHITE, 0.35f, 0.78f, 1.0f, 0.48f);
            }
        }

        /* Pilas de madera */
        for (int w = 0; w < MAX_TIMBER_PILES; ++w) {
            if (ws->timber_piles[w].collected) continue;
            float dx = ws->timber_piles[w].pos[0] - cam_pos[0], dz = ws->timber_piles[w].pos[2] - cam_pos[2];
            if (dx * dx + dz * dz < 36.0f * 36.0f) {
                vita_renderer_draw_box(ws->timber_piles[w].pos[0], ws->timber_piles[w].pos[1] + 0.22f,
                                       ws->timber_piles[w].pos[2], 0.9f, 0.38f, 0.55f, (float)w,
                                       VITA_MAT_WOOD, 0.72f, 0.50f, 0.28f, 0.15f);
            }
        }
    }

    /* 4. 4 Pistas 3D coleccionables (brillo ámbar suave para ubicarlas con la linterna) */
    if (journal) {
        for (uint8_t c = 0; c < journal->clue_count; ++c) {
            const MountainClue *cl = &journal->clues[c];
            if (cl->collected) continue;
            float dx = cl->world_pos[0] - cam_pos[0], dz = cl->world_pos[2] - cam_pos[2];
            if (dx * dx + dz * dz < 36.0f * 36.0f) {
                float bob = 0.65f + 0.12f * sinf(time_sec * 3.2f + (float)c);
                vita_renderer_draw_box(cl->world_pos[0], cl->world_pos[1] + bob, cl->world_pos[2],
                                       0.42f, 0.42f, 0.26f, time_sec * 1.1f,
                                       VITA_MAT_SOLID_WHITE, 1.0f, 0.85f, 0.35f, 0.65f);
            }
        }
    }

    /* 5. Companeros Online (Web <-> PS Vita / PS Vita <-> Web) */
    if (net && net->connected) {
        for (int i = 0; i < MAX_REMOTE_PLAYERS; ++i) {
            const RemoteSurvivor *rp = &net->remotes[i];
            if (!rp->active) continue;
            float rx = rp->pos[0];
            float rz = rp->pos[2];
            float ry = ws ? world_gen_sample_height(ws, rx, rz) : (rp->pos[1] - 1.72f);
            float dx = rx - cam_pos[0], dz = rz - cam_pos[2];
            if (dx * dx + dz * dz > 58.0f * 58.0f) continue;

            float cr = rp->is_vita ? 0.20f : 0.85f;
            float cg = rp->is_vita ? 0.58f : 0.44f;
            float cb = rp->is_vita ? 0.88f : 0.20f;
            /* Piernas, torso y cabeza del explorador remoto */
            vita_renderer_draw_cylinder(rx, ry, rz, 0.20f, 0.78f, VITA_MAT_METAL, 0.16f, 0.18f, 0.24f, 0.05f);
            vita_renderer_draw_cylinder(rx, ry + 0.76f, rz, 0.25f, 0.72f, VITA_MAT_WOOD, cr, cg, cb, 0.18f);
            vita_renderer_draw_box(rx, ry + 1.62f, rz, 0.30f, 0.30f, 0.30f, rp->yaw,
                                   VITA_MAT_SOLID_WHITE, 0.94f, 0.82f, 0.70f, 0.15f);
            /* Haz frontal visible si su linterna esta encendida */
            if (rp->flashlight_on) {
                float fx = sinf(rp->yaw), fz = -cosf(rp->yaw);
                vita_renderer_draw_box(rx + fx * 1.15f, ry + 1.32f, rz + fz * 1.15f,
                                       0.22f, 0.22f, 1.85f, rp->yaw,
                                       VITA_MAT_SOLID_WHITE, 1.0f, 0.92f, 0.72f, 0.85f);
            }
        }
    }
}
