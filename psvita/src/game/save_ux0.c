#include "save_ux0.h"
#include <psp2/io/fcntl.h>
#include <psp2/io/stat.h>
#include <stdio.h>
#include <string.h>

void save_ux0_ensure_dir(void) {
    sceIoMkdir("ux0:data", 0777);
    sceIoMkdir(SAVE_UX0_DIR, 0777);
}

void save_ux0_build_path(int slot_idx, char *out_path, uint32_t out_size) {
    if (!out_path || out_size == 0) return;
    int clamped = (slot_idx < 1) ? 1 : (slot_idx > SAVE_UX0_MAX_SLOTS ? SAVE_UX0_MAX_SLOTS : slot_idx);
    snprintf(out_path, out_size, "%s/slot%d.sav", SAVE_UX0_DIR, clamped);
}

bool save_ux0_write_slot(int slot_idx,
                         uint32_t world_seed,
                         const float player_pos[3],
                         float yaw,
                         float pitch,
                         bool flashlight_on,
                         const SurvivalState *survival,
                         const ClueJournal *journal,
                         uint32_t remodeled_mask,
                         uint32_t achievements_mask,
                         uint32_t playtime_sec) {
    if (!player_pos || !survival || !journal) return false;
    save_ux0_ensure_dir();

    SaveUx0Data data;
    memset(&data, 0, sizeof(data));
    data.magic = SAVE_UX0_MAGIC;
    data.version = SAVE_UX0_VERSION;
    data.world_seed = world_seed;
    data.difficulty = (uint8_t)survival->difficulty;
    data.flashlight_on = flashlight_on ? 1u : 0u;
    data.player_pos[0] = player_pos[0];
    data.player_pos[1] = player_pos[1];
    data.player_pos[2] = player_pos[2];
    data.yaw = yaw;
    data.pitch = pitch;
    data.cold_bar = survival->cold_bar;
    data.hardcore_time_left_sec = survival->hardcore_time_left_sec;
    data.timber_count = survival->timber_count;
    data.scrap_count = survival->scrap_count;
    data.truck_parts_held = survival->truck_parts_held;

    for (uint8_t g = 0; g < MAX_GARMENTS; ++g) {
        data.garments_equipped[g] = survival->garments_equipped[g] ? 1u : 0u;
    }
    for (uint8_t t = 0; t < 5; ++t) {
        data.truck_parts_installed[t] = survival->truck_parts_installed[t];
    }

    uint16_t coll_mask = 0;
    uint16_t sec_mask = 0;
    for (uint8_t c = 0; c < journal->clue_count && c < 16; ++c) {
        if (journal->clues[c].collected)       coll_mask |= (uint16_t)(1u << c);
        if (journal->clues[c].secret_revealed) sec_mask  |= (uint16_t)(1u << c);
    }
    data.clues_collected_mask = coll_mask;
    data.clues_secret_mask = sec_mask;
    data.remodeled_buildings_mask = remodeled_mask;
    data.achievements_mask = achievements_mask;
    data.achievement_count = save_ux0_count_achievements(achievements_mask);
    data.saved_playtime_sec = playtime_sec;

    data.structure_count = (survival->structure_count <= MAX_BUILT_STRUCTURES)
                           ? survival->structure_count
                           : MAX_BUILT_STRUCTURES;
    for (uint8_t i = 0; i < data.structure_count; ++i) {
        data.structures[i] = survival->structures[i];
    }

    char path[128];
    save_ux0_build_path(slot_idx, path, sizeof(path));

    SceUID fd = sceIoOpen(path, SCE_O_WRONLY | SCE_O_CREAT | SCE_O_TRUNC, 0777);
    if (fd < 0) return false;

    int written = sceIoWrite(fd, &data, sizeof(data));
    sceIoClose(fd);
    return written == (int)sizeof(data);
}

bool save_ux0_read_slot(int slot_idx, SaveUx0Data *out_data) {
    if (!out_data) return false;
    char path[128];
    save_ux0_build_path(slot_idx, path, sizeof(path));

    SceUID fd = sceIoOpen(path, SCE_O_RDONLY, 0);
    if (fd < 0) return false;

    SaveUx0Data tmp;
    int read_bytes = sceIoRead(fd, &tmp, sizeof(tmp));
    sceIoClose(fd);

    if (read_bytes != (int)sizeof(tmp)) return false;
    if (tmp.magic != SAVE_UX0_MAGIC || tmp.version != SAVE_UX0_VERSION) return false;

    *out_data = tmp;
    return true;
}

bool save_ux0_load_into_game(int slot_idx,
                             uint32_t *out_seed,
                             float out_pos[3],
                             float *out_yaw,
                             float *out_pitch,
                             bool *out_flashlight,
                             SurvivalState *survival,
                             ClueJournal *journal,
                             uint32_t *out_remodeled_mask,
                             uint32_t *out_achievements_mask,
                             uint32_t *out_playtime_sec) {
    SaveUx0Data data;
    if (!save_ux0_read_slot(slot_idx, &data)) return false;

    if (out_seed) *out_seed = data.world_seed;
    if (out_pos) {
        out_pos[0] = data.player_pos[0];
        out_pos[1] = data.player_pos[1];
        out_pos[2] = data.player_pos[2];
    }
    if (out_yaw) *out_yaw = data.yaw;
    if (out_pitch) *out_pitch = data.pitch;
    if (out_flashlight) *out_flashlight = data.flashlight_on != 0;

    if (survival) {
        survival->difficulty = (GameDifficultyMode)data.difficulty;
        survival->cold_bar = data.cold_bar;
        survival->hardcore_time_left_sec = data.hardcore_time_left_sec;
        survival->timber_count = data.timber_count;
        survival->scrap_count = data.scrap_count;
        survival->truck_parts_held = data.truck_parts_held;
        for (uint8_t g = 0; g < MAX_GARMENTS; ++g) {
            survival->garments_equipped[g] = data.garments_equipped[g] != 0;
        }
        for (uint8_t t = 0; t < 5; ++t) {
            survival->truck_parts_installed[t] = data.truck_parts_installed[t];
        }
        survival->structure_count = (data.structure_count <= MAX_BUILT_STRUCTURES)
                                    ? data.structure_count
                                    : MAX_BUILT_STRUCTURES;
        for (uint8_t i = 0; i < survival->structure_count; ++i) {
            survival->structures[i] = data.structures[i];
        }
    }

    if (journal) {
        journal->collected_count = 0;
        for (uint8_t c = 0; c < journal->clue_count && c < 16; ++c) {
            journal->clues[c].collected = ((data.clues_collected_mask >> c) & 1u) != 0;
            journal->clues[c].secret_revealed = ((data.clues_secret_mask >> c) & 1u) != 0;
            if (journal->clues[c].collected) journal->collected_count++;
        }
    }

    if (out_remodeled_mask) *out_remodeled_mask = data.remodeled_buildings_mask;
    if (out_achievements_mask) *out_achievements_mask = data.achievements_mask;
    if (out_playtime_sec) *out_playtime_sec = data.saved_playtime_sec;
    return true;
}

bool save_ux0_unlock_achievement(uint32_t *achievements_mask, VitaAchievementId ach) {
    if (!achievements_mask || (int)ach < 0 || (int)ach >= ACH_COUNT) return false;
    uint32_t bit = (1u << (uint32_t)ach);
    if ((*achievements_mask & bit) != 0u) return false;
    *achievements_mask |= bit;
    return true;
}

bool save_ux0_has_achievement(uint32_t achievements_mask, VitaAchievementId ach) {
    if ((int)ach < 0 || (int)ach >= ACH_COUNT) return false;
    return (achievements_mask & (1u << (uint32_t)ach)) != 0u;
}

uint8_t save_ux0_count_achievements(uint32_t achievements_mask) {
    uint8_t count = 0;
    for (uint8_t i = 0; i < ACH_COUNT; ++i) {
        if ((achievements_mask & (1u << i)) != 0u) count++;
    }
    return count;
}
