#include "vita_renderer.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <psp2/gxm.h>

static GLuint g_terrain_prog = 0;
static GLint  u_mvp, u_model, u_cam_pos;
static GLint  u_flash_pos, u_flash_dir, u_flash_params;
static GLint  u_fog_color, u_fog_density, u_frost_level, u_time;
static float  g_view[16], g_proj[16], g_view_proj[16];

static char *read_text_file(const char *path) {
    FILE *f = fopen(path, "rb");
    if (!f) return NULL;
    fseek(f, 0, SEEK_END);
    long sz = ftell(f);
    fseek(f, 0, SEEK_SET);
    char *buf = (char *)malloc(sz + 1);
    if (buf) {
        fread(buf, 1, sz, f);
        buf[sz] = '\0';
    }
    fclose(f);
    return buf;
}

static void mat4_mul(float out[16], const float a[16], const float b[16]) {
    for (int c = 0; c < 4; ++c) {
        for (int r = 0; r < 4; ++r) {
            out[c * 4 + r] =
                a[0 * 4 + r] * b[c * 4 + 0] +
                a[1 * 4 + r] * b[c * 4 + 1] +
                a[2 * 4 + r] * b[c * 4 + 2] +
                a[3 * 4 + r] * b[c * 4 + 3];
        }
    }
}

bool vita_renderer_init(void) {
    // Reservamos memoria equilibrada para el rasterizador basado en tiles (TBDR) de SGX543MP4+
    // 16 MB de parámetro buffer + 8 MB de vertex/index dinámico, dejando VRAM libre para texturas GXT.
    vglInitExtended(0, VITA_SCREEN_W, VITA_SCREEN_H, 16 * 1024 * 1024, SCE_GXM_MULTISAMPLE_2X);
    vglUseExtraMem(GL_TRUE);

    glEnable(GL_DEPTH_TEST);
    glDepthFunc(GL_LEQUAL);
    glEnable(GL_CULL_FACE);
    glCullFace(GL_BACK);

    // En PS Vita, vitaGL compila shaders Cg mediante libshacccg en tiempo de carga o precompilados (.gxp)
    char *cg_src = read_text_file("app0:assets/shaders/snow_terrain.cg");
    if (cg_src) {
        GLuint vs = glCreateShader(GL_VERTEX_SHADER);
        GLuint fs = glCreateShader(GL_FRAGMENT_SHADER);
        // En vitaGL con Cg unificado o pares VP/FP se vinculan los entrypoints main_vs / main_fs
        glShaderSource(vs, 1, (const GLchar **)&cg_src, NULL);
        glCompileShader(vs);
        glShaderSource(fs, 1, (const GLchar **)&cg_src, NULL);
        glCompileShader(fs);

        g_terrain_prog = glCreateProgram();
        glAttachShader(g_terrain_prog, vs);
        glAttachShader(g_terrain_prog, fs);
        glLinkProgram(g_terrain_prog);

        glDeleteShader(vs);
        glDeleteShader(fs);
        free(cg_src);

        u_mvp          = glGetUniformLocation(g_terrain_prog, "u_MVP");
        u_model        = glGetUniformLocation(g_terrain_prog, "u_Model");
        u_cam_pos      = glGetUniformLocation(g_terrain_prog, "u_CamPos");
        u_flash_pos    = glGetUniformLocation(g_terrain_prog, "u_FlashPos");
        u_flash_dir    = glGetUniformLocation(g_terrain_prog, "u_FlashDir");
        u_flash_params = glGetUniformLocation(g_terrain_prog, "u_FlashParams");
        u_fog_color    = glGetUniformLocation(g_terrain_prog, "u_FogColor");
        u_fog_density  = glGetUniformLocation(g_terrain_prog, "u_FogDensity");
        u_frost_level  = glGetUniformLocation(g_terrain_prog, "u_FrostLevel");
        u_time         = glGetUniformLocation(g_terrain_prog, "u_Time");
    }

    return true;
}

void vita_renderer_shutdown(void) {
    if (g_terrain_prog) {
        glDeleteProgram(g_terrain_prog);
        g_terrain_prog = 0;
    }
}

void vita_renderer_begin_frame(const float view_mat[16], const float proj_mat[16]) {
    memcpy(g_view, view_mat, sizeof(g_view));
    memcpy(g_proj, proj_mat, sizeof(g_proj));
    mat4_mul(g_view_proj, g_proj, g_view);

    // Color de limpieza idéntico al color de la niebla nocturna para fusión perfecta en el horizonte
    glClearColor(0.025f, 0.042f, 0.075f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
    glUseProgram(g_terrain_prog);
}

void vita_renderer_end_frame(void) {
    vglSwapBuffers(GL_FALSE);
}

bool vita_mesh_load_vmsh(const char *path, VitaMesh *out_mesh) {
    FILE *f = fopen(path, "rb");
    if (!f) return false;

    uint32_t magic = 0;
    fread(&magic, sizeof(uint32_t), 1, f);
    if (magic != VMSH_MAGIC) {
        fclose(f);
        return false;
    }

    fread(&out_mesh->lod_count, sizeof(uint8_t), 1, f);
    fread(out_mesh->bound_center, sizeof(float), 3, f);
    fread(&out_mesh->bound_radius, sizeof(float), 1, f);

    if (out_mesh->lod_count > MAX_LOD_LEVELS) out_mesh->lod_count = MAX_LOD_LEVELS;

    for (uint8_t i = 0; i < out_mesh->lod_count; ++i) {
        uint32_t v_count = 0, i_count = 0;
        fread(&out_mesh->lods[i].switch_distance, sizeof(float), 1, f);
        fread(&v_count, sizeof(uint32_t), 1, f);
        fread(&i_count, sizeof(uint32_t), 1, f);

        VitaVertex *verts = (VitaVertex *)malloc(v_count * sizeof(VitaVertex));
        uint16_t   *inds  = (uint16_t *)malloc(i_count * sizeof(uint16_t));
        fread(verts, sizeof(VitaVertex), v_count, f);
        fread(inds, sizeof(uint16_t), i_count, f);

        glGenBuffers(1, &out_mesh->lods[i].vbo);
        glBindBuffer(GL_ARRAY_BUFFER, out_mesh->lods[i].vbo);
        glBufferData(GL_ARRAY_BUFFER, v_count * sizeof(VitaVertex), verts, GL_STATIC_DRAW);

        glGenBuffers(1, &out_mesh->lods[i].ibo);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, out_mesh->lods[i].ibo);
        glBufferData(GL_ELEMENT_ARRAY_BUFFER, i_count * sizeof(uint16_t), inds, GL_STATIC_DRAW);

        out_mesh->lods[i].index_count = i_count;
        free(verts);
        free(inds);
    }

    fclose(f);
    return true;
}

void vita_mesh_free(VitaMesh *mesh) {
    for (uint8_t i = 0; i < mesh->lod_count; ++i) {
        glDeleteBuffers(1, &mesh->lods[i].vbo);
        glDeleteBuffers(1, &mesh->lods[i].ibo);
    }
    mesh->lod_count = 0;
}

bool vita_texture_load_gxt(const char *path, VitaTexture *out_tex, bool is_srgb) {
    FILE *f = fopen(path, "rb");
    if (!f) return false;
    fseek(f, 0, SEEK_END);
    long sz = ftell(f);
    fseek(f, 0, SEEK_SET);

    void *raw = malloc(sz);
    fread(raw, 1, sz, f);
    fclose(f);

    // vitaGL expone carga directa de texturas GXT nativas (PVRTC / DXT comprimidas en VRAM)
    glGenTextures(1, &out_tex->gl_id);
    glBindTexture(GL_TEXTURE_2D, out_tex->gl_id);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);

    // En producción se parsea SceGxtHeader + SceGxtTextureInfo y se sube con glCompressedTexImage2D
    // usando GL_COMPRESSED_RGBA_PVRTC_4BPPV1_IMG o GL_COMPRESSED_RGB_S3TC_DXT1_EXT
    (void)is_srgb;
    free(raw);
    return true;
}

void vita_frustum_extract(VitaFrustum *f, const float vp[16]) {
    // Extracción de 6 planos (Gribb & Hartmann) sobre matriz column-major
    for (int i = 0; i < 4; ++i) {
        f->planes[0][i] = vp[i * 4 + 3] + vp[i * 4 + 0]; // Left
        f->planes[1][i] = vp[i * 4 + 3] - vp[i * 4 + 0]; // Right
        f->planes[2][i] = vp[i * 4 + 3] + vp[i * 4 + 1]; // Bottom
        f->planes[3][i] = vp[i * 4 + 3] - vp[i * 4 + 1]; // Top
        f->planes[4][i] = vp[i * 4 + 3] + vp[i * 4 + 2]; // Near
        f->planes[5][i] = vp[i * 4 + 3] - vp[i * 4 + 2]; // Far
    }
    for (int p = 0; p < 6; ++p) {
        float inv_len = 1.0f / sqrtf(f->planes[p][0]*f->planes[p][0] +
                                     f->planes[p][1]*f->planes[p][1] +
                                     f->planes[p][2]*f->planes[p][2]);
        for (int k = 0; k < 4; ++k) f->planes[p][k] *= inv_len;
    }
}

bool vita_frustum_sphere_visible(const VitaFrustum *f, const float center[3], float radius) {
    for (int p = 0; p < 6; ++p) {
        float dist = f->planes[p][0] * center[0] +
                     f->planes[p][1] * center[1] +
                     f->planes[p][2] * center[2] + f->planes[p][3];
        if (dist < -radius) return false;
    }
    return true;
}

void vita_renderer_set_lighting(const VitaFlashlight *light, const VitaAtmosphere *atmo) {
    glUniform3fv(u_cam_pos, 1, light->pos);
    glUniform3fv(u_flash_pos, 1, light->pos);
    glUniform3fv(u_flash_dir, 1, light->dir);
    float params[4] = {
        light->enabled ? light->intensity : 0.0f,
        light->inner_cos,
        light->outer_cos,
        light->range
    };
    glUniform4fv(u_flash_params, 1, params);
    glUniform3fv(u_fog_color, 1, atmo->fog_color);
    glUniform1f(u_fog_density, atmo->fog_density);
    glUniform1f(u_frost_level, atmo->frost_level);
    glUniform1f(u_time, atmo->time_sec);
}

void vita_renderer_draw_mesh(const VitaMesh *mesh, const float model_mat[16],
                             const VitaTexture *albedo, const VitaTexture *normal_map,
                             float dist_to_cam) {
    if (mesh->lod_count == 0) return;

    // Selección de LOD por distancia
    const VitaMeshLOD *lod = &mesh->lods[0];
    for (uint8_t i = 0; i < mesh->lod_count; ++i) {
        if (dist_to_cam >= mesh->lods[i].switch_distance) {
            lod = &mesh->lods[i];
        }
    }

    float mvp[16];
    mat4_mul(mvp, g_view_proj, model_mat);
    glUniformMatrix4fv(u_mvp, 1, GL_FALSE, mvp);
    glUniformMatrix4fv(u_model, 1, GL_FALSE, model_mat);

    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, albedo->gl_id);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D, normal_map->gl_id);

    glBindBuffer(GL_ARRAY_BUFFER, lod->vbo);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, lod->ibo);

    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(VitaVertex), (void *)0);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, sizeof(VitaVertex), (void *)(3 * sizeof(float)));
    glEnableVertexAttribArray(2);
    glVertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, sizeof(VitaVertex), (void *)(6 * sizeof(float)));
    glEnableVertexAttribArray(3);
    glVertexAttribPointer(3, 2, GL_FLOAT, GL_FALSE, sizeof(VitaVertex), (void *)(10 * sizeof(float)));

    glDrawElements(GL_TRIANGLES, lod->index_count, GL_UNSIGNED_SHORT, 0);
}
