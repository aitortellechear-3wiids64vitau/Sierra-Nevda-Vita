#include "vita_renderer.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <psp2/gxm.h>

static GLuint g_terrain_prog = 0;
static GLint  u_mvp = -1, u_model = -1, u_cam_pos = -1;
static GLint  u_flash_pos = -1, u_flash_dir = -1, u_flash_params = -1;
static GLint  u_fog_color = -1, u_fog_density = -1, u_frost_level = -1, u_time = -1;
static GLint  u_albedo_map = -1, u_normal_map = -1;
static float  g_view[16], g_proj[16], g_view_proj[16];
static VitaTexture g_default_albedo_tex = {0};
static VitaTexture g_default_normal_tex = {0};

static const char *k_snow_vs_glsl =
    "attribute vec3 a_Pos;\n"
    "attribute vec3 a_Normal;\n"
    "attribute vec4 a_Tangent;\n"
    "attribute vec2 a_UV;\n"
    "uniform mat4 u_MVP;\n"
    "uniform mat4 u_Model;\n"
    "varying vec2 v_UV;\n"
    "varying vec3 v_WorldPos;\n"
    "varying vec3 v_WorldN;\n"
    "varying vec3 v_WorldT;\n"
    "varying vec3 v_WorldB;\n"
    "void main() {\n"
    "    vec4 wp = u_Model * vec4(a_Pos, 1.0);\n"
    "    v_WorldPos = wp.xyz;\n"
    "    gl_Position = u_MVP * vec4(a_Pos, 1.0);\n"
    "    v_UV = a_UV;\n"
    "    vec3 N = normalize((u_Model * vec4(a_Normal, 0.0)).xyz);\n"
    "    vec3 T = normalize((u_Model * vec4(a_Tangent.xyz, 0.0)).xyz);\n"
    "    vec3 B = cross(N, T) * a_Tangent.w;\n"
    "    v_WorldN = N;\n"
    "    v_WorldT = T;\n"
    "    v_WorldB = B;\n"
    "}\n";

static const char *k_snow_fs_glsl =
    "uniform vec3 u_CamPos;\n"
    "uniform vec3 u_FlashPos;\n"
    "uniform vec3 u_FlashDir;\n"
    "uniform vec4 u_FlashParams;\n"
    "uniform vec3 u_FogColor;\n"
    "uniform float u_FogDensity;\n"
    "uniform sampler2D u_AlbedoMap;\n"
    "uniform sampler2D u_NormalMap;\n"
    "varying vec2 v_UV;\n"
    "varying vec3 v_WorldPos;\n"
    "varying vec3 v_WorldN;\n"
    "varying vec3 v_WorldT;\n"
    "varying vec3 v_WorldB;\n"
    "void main() {\n"
    "    vec4 albedo = texture2D(u_AlbedoMap, v_UV);\n"
    "    vec3 nSample = texture2D(u_NormalMap, v_UV).xyz * 2.0 - 1.0;\n"
    "    vec3 N = normalize(v_WorldT * nSample.x + v_WorldB * nSample.y + v_WorldN * nSample.z);\n"
    "    vec3 color = vec3(0.002, 0.004, 0.008) * albedo.rgb;\n"
    "    vec3 V = normalize(u_CamPos - v_WorldPos);\n"
    "    vec3 toFrag = v_WorldPos - u_FlashPos;\n"
    "    float dist = length(toFrag);\n"
    "    vec3 L = -toFrag / max(dist, 0.001);\n"
    "    float cosTh = dot(-L, normalize(u_FlashDir));\n"
    "    float spot = smoothstep(u_FlashParams.z, u_FlashParams.y, cosTh);\n"
    "    float atten = clamp(1.0 - (dist / max(u_FlashParams.w, 1.0)), 0.0, 1.0);\n"
    "    atten = atten * atten;\n"
    "    vec3 H = normalize(L + V);\n"
    "    float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.55;\n"
    "    vec3 flashCol = vec3(1.0, 0.84, 0.62) * u_FlashParams.x;\n"
    "    color += flashCol * (albedo.rgb * max(dot(N, L), 0.0) + vec3(spec)) * spot * atten;\n"
    "    float camDist = length(u_CamPos - v_WorldPos);\n"
    "    float fogFac = clamp(1.0 - exp(-(camDist * camDist * u_FogDensity * u_FogDensity)), 0.0, 1.0);\n"
    "    color = mix(color, u_FogColor, fogFac);\n"
    "    gl_FragColor = vec4(color, 1.0);\n"
    "}\n";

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

static GLuint compile_glsl_shader(GLenum type, const char *src) {
    GLuint sh = glCreateShader(type);
    if (!sh) return 0;
    glShaderSource(sh, 1, &src, NULL);
    glCompileShader(sh);
    GLint ok = 0;
    glGetShaderiv(sh, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        glDeleteShader(sh);
        return 0;
    }
    return sh;
}

static void create_default_textures(void) {
    const int W = 64, H = 64;
    uint8_t *albedo_px = (uint8_t *)malloc(W * H * 4);
    uint8_t *normal_px = (uint8_t *)malloc(W * H * 4);
    if (albedo_px && normal_px) {
        for (int y = 0; y < H; ++y) {
            for (int x = 0; x < W; ++x) {
                int idx = (y * W + x) * 4;
                uint32_t h = (uint32_t)(x * 73856093 ^ y * 19349663);
                uint8_t grain = (uint8_t)((h >> 8) & 0x1F);
                uint8_t snow = (uint8_t)(210 + grain);
                albedo_px[idx + 0] = snow;
                albedo_px[idx + 1] = (uint8_t)(snow + 4 > 255 ? 255 : snow + 4);
                albedo_px[idx + 2] = 250;
                albedo_px[idx + 3] = 255;

                normal_px[idx + 0] = (uint8_t)(122 + (grain & 7));
                normal_px[idx + 1] = (uint8_t)(122 + ((grain >> 2) & 7));
                normal_px[idx + 2] = 255;
                normal_px[idx + 3] = 255;
            }
        }

        glGenTextures(1, &g_default_albedo_tex.gl_id);
        glBindTexture(GL_TEXTURE_2D, g_default_albedo_tex.gl_id);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, W, H, 0, GL_RGBA, GL_UNSIGNED_BYTE, albedo_px);
        g_default_albedo_tex.width = W;
        g_default_albedo_tex.height = H;

        glGenTextures(1, &g_default_normal_tex.gl_id);
        glBindTexture(GL_TEXTURE_2D, g_default_normal_tex.gl_id);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, W, H, 0, GL_RGBA, GL_UNSIGNED_BYTE, normal_px);
        g_default_normal_tex.width = W;
        g_default_normal_tex.height = H;
    }
    free(albedo_px);
    free(normal_px);
}

bool vita_renderer_init(void) {
    // 4 MB legacy pool + 16 MB margen RAM para Newlib/libshacccg + MSAA 2x
    if (!vglInitExtended(0x400000, VITA_SCREEN_W, VITA_SCREEN_H, 16 * 1024 * 1024, SCE_GXM_MULTISAMPLE_2X)) {
        return false;
    }
    vglUseExtraMem(GL_TRUE);

    glViewport(0, 0, VITA_SCREEN_W, VITA_SCREEN_H);
    glEnable(GL_DEPTH_TEST);
    glDepthFunc(GL_LEQUAL);
    glEnable(GL_CULL_FACE);
    glCullFace(GL_BACK);

    create_default_textures();

    GLuint vs = compile_glsl_shader(GL_VERTEX_SHADER, k_snow_vs_glsl);
    GLuint fs = compile_glsl_shader(GL_FRAGMENT_SHADER, k_snow_fs_glsl);
    if (vs && fs) {
        g_terrain_prog = glCreateProgram();
        glAttachShader(g_terrain_prog, vs);
        glAttachShader(g_terrain_prog, fs);
        glBindAttribLocation(g_terrain_prog, 0, "a_Pos");
        glBindAttribLocation(g_terrain_prog, 1, "a_Normal");
        glBindAttribLocation(g_terrain_prog, 2, "a_Tangent");
        glBindAttribLocation(g_terrain_prog, 3, "a_UV");
        glLinkProgram(g_terrain_prog);

        GLint linked = 0;
        glGetProgramiv(g_terrain_prog, GL_LINK_STATUS, &linked);
        if (!linked) {
            glDeleteProgram(g_terrain_prog);
            g_terrain_prog = 0;
        }
    }
    if (vs) glDeleteShader(vs);
    if (fs) glDeleteShader(fs);

    if (g_terrain_prog) {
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
        u_albedo_map   = glGetUniformLocation(g_terrain_prog, "u_AlbedoMap");
        u_normal_map   = glGetUniformLocation(g_terrain_prog, "u_NormalMap");
    }

    return true;
}

void vita_renderer_shutdown(void) {
    if (g_default_albedo_tex.gl_id) {
        glDeleteTextures(1, &g_default_albedo_tex.gl_id);
        g_default_albedo_tex.gl_id = 0;
    }
    if (g_default_normal_tex.gl_id) {
        glDeleteTextures(1, &g_default_normal_tex.gl_id);
        g_default_normal_tex.gl_id = 0;
    }
    if (g_terrain_prog) {
        glDeleteProgram(g_terrain_prog);
        g_terrain_prog = 0;
    }
}

void vita_renderer_begin_frame(const float view_mat[16], const float proj_mat[16]) {
    memcpy(g_view, view_mat, sizeof(g_view));
    memcpy(g_proj, proj_mat, sizeof(g_proj));
    mat4_mul(g_view_proj, g_proj, g_view);

    glClearColor(0.003f, 0.005f, 0.010f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
    if (g_terrain_prog) {
        glUseProgram(g_terrain_prog);
        if (u_albedo_map >= 0) glUniform1i(u_albedo_map, 0);
        if (u_normal_map >= 0) glUniform1i(u_normal_map, 1);
    } else {
        glUseProgram(0);
    }
}

void vita_renderer_end_frame(void) {
    vglSwapBuffers(GL_FALSE);
}

bool vita_mesh_load_vmsh(const char *path, VitaMesh *out_mesh) {
    FILE *f = fopen(path, "rb");
    if (!f) return false;

    uint32_t magic = 0;
    if (fread(&magic, sizeof(uint32_t), 1, f) != 1 || magic != VMSH_MAGIC) {
        fclose(f);
        return false;
    }

    if (fread(&out_mesh->lod_count, sizeof(uint8_t), 1, f) != 1) { fclose(f); return false; }
    if (fread(out_mesh->bound_center, sizeof(float), 3, f) != 3) { fclose(f); return false; }
    if (fread(&out_mesh->bound_radius, sizeof(float), 1, f) != 1) { fclose(f); return false; }

    if (out_mesh->lod_count > MAX_LOD_LEVELS) out_mesh->lod_count = MAX_LOD_LEVELS;

    for (uint8_t i = 0; i < out_mesh->lod_count; ++i) {
        uint32_t v_count = 0, i_count = 0;
        if (fread(&out_mesh->lods[i].switch_distance, sizeof(float), 1, f) != 1 ||
            fread(&v_count, sizeof(uint32_t), 1, f) != 1 ||
            fread(&i_count, sizeof(uint32_t), 1, f) != 1) {
            fclose(f);
            return false;
        }

        VitaVertex *verts = (VitaVertex *)malloc(v_count * sizeof(VitaVertex));
        uint16_t   *inds  = (uint16_t *)malloc(i_count * sizeof(uint16_t));
        if (!verts || !inds) {
            free(verts);
            free(inds);
            fclose(f);
            return false;
        }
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

    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
    fclose(f);
    return true;
}

void vita_mesh_free(VitaMesh *mesh) {
    for (uint8_t i = 0; i < mesh->lod_count; ++i) {
        if (mesh->lods[i].vbo) glDeleteBuffers(1, &mesh->lods[i].vbo);
        if (mesh->lods[i].ibo) glDeleteBuffers(1, &mesh->lods[i].ibo);
    }
    mesh->lod_count = 0;
}

bool vita_texture_load_gxt(const char *path, VitaTexture *out_tex, bool is_srgb) {
    FILE *f = fopen(path, "rb");
    if (!f) {
        *out_tex = g_default_albedo_tex;
        return false;
    }
    fclose(f);
    (void)is_srgb;
    *out_tex = g_default_albedo_tex;
    return true;
}

void vita_frustum_extract(VitaFrustum *f, const float vp[16]) {
    for (int i = 0; i < 4; ++i) {
        f->planes[0][i] = vp[i * 4 + 3] + vp[i * 4 + 0];
        f->planes[1][i] = vp[i * 4 + 3] - vp[i * 4 + 0];
        f->planes[2][i] = vp[i * 4 + 3] + vp[i * 4 + 1];
        f->planes[3][i] = vp[i * 4 + 3] - vp[i * 4 + 1];
        f->planes[4][i] = vp[i * 4 + 3] + vp[i * 4 + 2];
        f->planes[5][i] = vp[i * 4 + 3] - vp[i * 4 + 2];
    }
    for (int p = 0; p < 6; ++p) {
        float len = sqrtf(f->planes[p][0]*f->planes[p][0] +
                          f->planes[p][1]*f->planes[p][1] +
                          f->planes[p][2]*f->planes[p][2]);
        float inv_len = (len > 1e-6f) ? (1.0f / len) : 1.0f;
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
    if (!g_terrain_prog) return;
    if (u_cam_pos >= 0)      glUniform3fv(u_cam_pos, 1, light->pos);
    if (u_flash_pos >= 0)    glUniform3fv(u_flash_pos, 1, light->pos);
    if (u_flash_dir >= 0)    glUniform3fv(u_flash_dir, 1, light->dir);
    float params[4] = {
        light->enabled ? light->intensity : 0.0f,
        light->inner_cos,
        light->outer_cos,
        light->range
    };
    if (u_flash_params >= 0) glUniform4fv(u_flash_params, 1, params);
    if (u_fog_color >= 0)    glUniform3fv(u_fog_color, 1, atmo->fog_color);
    if (u_fog_density >= 0)  glUniform1f(u_fog_density, atmo->fog_density);
    if (u_frost_level >= 0)  glUniform1f(u_frost_level, atmo->frost_level);
    if (u_time >= 0)         glUniform1f(u_time, atmo->time_sec);
}

void vita_renderer_draw_mesh(const VitaMesh *mesh, const float model_mat[16],
                             const VitaTexture *albedo, const VitaTexture *normal_map,
                             float dist_to_cam) {
    if (!g_terrain_prog || !mesh || mesh->lod_count == 0) return;

    const VitaMeshLOD *lod = &mesh->lods[0];
    for (uint8_t i = 0; i < mesh->lod_count; ++i) {
        if (dist_to_cam >= mesh->lods[i].switch_distance) {
            lod = &mesh->lods[i];
        }
    }
    if (!lod->vbo || !lod->ibo || lod->index_count == 0) return;

    float mvp[16];
    mat4_mul(mvp, g_view_proj, model_mat);
    if (u_mvp >= 0)   glUniformMatrix4fv(u_mvp, 1, GL_FALSE, mvp);
    if (u_model >= 0) glUniformMatrix4fv(u_model, 1, GL_FALSE, model_mat);

    GLuint albedo_id = (albedo && albedo->gl_id) ? albedo->gl_id : g_default_albedo_tex.gl_id;
    GLuint normal_id = (normal_map && normal_map->gl_id) ? normal_map->gl_id : g_default_normal_tex.gl_id;

    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, albedo_id);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D, normal_id);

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

    glDisableVertexAttribArray(0);
    glDisableVertexAttribArray(1);
    glDisableVertexAttribArray(2);
    glDisableVertexAttribArray(3);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
}
