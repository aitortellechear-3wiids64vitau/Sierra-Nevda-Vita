#include "vita_renderer.h"
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <psp2/gxm.h>

static float g_view[16], g_proj[16], g_view_proj[16];
static VitaFlashlight g_flash;
static VitaAtmosphere g_atmo;

static VitaTexture g_tex_snow  = {0};
static VitaTexture g_tex_wood  = {0};
static VitaTexture g_tex_pine  = {0};
static VitaTexture g_tex_metal = {0};
static VitaTexture g_tex_white = {0};
static VitaTexture g_tex_font  = {0};

static VitaMesh g_unit_box  = {0};
static VitaMesh g_unit_cone = {0};
static VitaMesh g_unit_cyl  = {0};
static GLuint   g_ui_vbos[3] = {0, 0, 0};
static uint32_t g_frame_idx = 0;

#define MAX_UI_VERTS 8192
#define MAX_UI_CMDS  512

typedef struct {
    float x, y, z, u, v;
} VitaUiVert;

typedef struct {
    GLuint   tex_id;
    float    r, g, b, a;
    uint16_t start;
    uint16_t count;
} VitaUiCmd;

static VitaUiVert g_ui_verts[MAX_UI_VERTS];
static int        g_ui_vert_count = 0;
static VitaUiCmd  g_ui_cmds[MAX_UI_CMDS];
static int        g_ui_cmd_count = 0;

/* Fuente 5x7 compacta para ASCII 32..95 (los minúsculas se mapean limpiamente o se dibujan en mayúscula legible) */
static const uint8_t k_font_5x7[64][5] = {
    {0x00,0x00,0x00,0x00,0x00}, /* ' ' 32 */
    {0x00,0x00,0x5F,0x00,0x00}, /* '!' 33 */
    {0x00,0x07,0x00,0x07,0x00}, /* '"' 34 */
    {0x14,0x7F,0x14,0x7F,0x14}, /* '#' 35 */
    {0x24,0x2A,0x7F,0x2A,0x12}, /* '$' 36 */
    {0x23,0x13,0x08,0x64,0x62}, /* '%' 37 */
    {0x36,0x49,0x55,0x22,0x50}, /* '&' 38 */
    {0x00,0x05,0x03,0x00,0x00}, /* ''' 39 */
    {0x00,0x1C,0x22,0x41,0x00}, /* '(' 40 */
    {0x00,0x41,0x22,0x1C,0x00}, /* ')' 41 */
    {0x14,0x08,0x3E,0x08,0x14}, /* '*' 42 */
    {0x08,0x08,0x3E,0x08,0x08}, /* '+' 43 */
    {0x00,0x50,0x30,0x00,0x00}, /* ',' 44 */
    {0x08,0x08,0x08,0x08,0x08}, /* '-' 45 */
    {0x00,0x60,0x60,0x00,0x00}, /* '.' 46 */
    {0x20,0x10,0x08,0x04,0x02}, /* '/' 47 */
    {0x3E,0x51,0x49,0x45,0x3E}, /* '0' 48 */
    {0x00,0x42,0x7F,0x40,0x00}, /* '1' 49 */
    {0x42,0x61,0x51,0x49,0x46}, /* '2' 50 */
    {0x21,0x41,0x45,0x4B,0x31}, /* '3' 51 */
    {0x18,0x14,0x12,0x7F,0x10}, /* '4' 52 */
    {0x27,0x45,0x45,0x45,0x39}, /* '5' 53 */
    {0x3C,0x4A,0x49,0x49,0x30}, /* '6' 54 */
    {0x01,0x71,0x09,0x05,0x03}, /* '7' 55 */
    {0x36,0x49,0x49,0x49,0x36}, /* '8' 56 */
    {0x06,0x49,0x49,0x29,0x1E}, /* '9' 57 */
    {0x00,0x36,0x36,0x00,0x00}, /* ':' 58 */
    {0x00,0x56,0x36,0x00,0x00}, /* ';' 59 */
    {0x08,0x14,0x22,0x41,0x00}, /* '<' 60 */
    {0x14,0x14,0x14,0x14,0x14}, /* '=' 61 */
    {0x00,0x41,0x22,0x14,0x08}, /* '>' 62 */
    {0x02,0x01,0x51,0x09,0x06}, /* '?' 63 */
    {0x32,0x49,0x79,0x41,0x3E}, /* '@' 64 */
    {0x7E,0x11,0x11,0x11,0x7E}, /* 'A' 65 */
    {0x7F,0x49,0x49,0x49,0x36}, /* 'B' 66 */
    {0x3E,0x41,0x41,0x41,0x22}, /* 'C' 67 */
    {0x7F,0x41,0x41,0x22,0x1C}, /* 'D' 68 */
    {0x7F,0x49,0x49,0x49,0x41}, /* 'E' 69 */
    {0x7F,0x09,0x09,0x09,0x01}, /* 'F' 70 */
    {0x3E,0x41,0x49,0x49,0x7A}, /* 'G' 71 */
    {0x7F,0x08,0x08,0x08,0x7F}, /* 'H' 72 */
    {0x00,0x41,0x7F,0x41,0x00}, /* 'I' 73 */
    {0x20,0x40,0x41,0x3F,0x01}, /* 'J' 74 */
    {0x7F,0x08,0x14,0x22,0x41}, /* 'K' 75 */
    {0x7F,0x40,0x40,0x40,0x40}, /* 'L' 76 */
    {0x7F,0x02,0x0C,0x02,0x7F}, /* 'M' 77 */
    {0x7F,0x04,0x08,0x10,0x7F}, /* 'N' 78 */
    {0x3E,0x41,0x41,0x41,0x3E}, /* 'O' 79 */
    {0x7F,0x09,0x09,0x09,0x06}, /* 'P' 80 */
    {0x3E,0x41,0x51,0x21,0x5E}, /* 'Q' 81 */
    {0x7F,0x09,0x19,0x29,0x46}, /* 'R' 82 */
    {0x46,0x49,0x49,0x49,0x31}, /* 'S' 83 */
    {0x01,0x01,0x7F,0x01,0x01}, /* 'T' 84 */
    {0x3F,0x40,0x40,0x40,0x3F}, /* 'U' 85 */
    {0x1F,0x20,0x40,0x20,0x1F}, /* 'V' 86 */
    {0x3F,0x40,0x38,0x40,0x3F}, /* 'W' 87 */
    {0x63,0x14,0x08,0x14,0x63}, /* 'X' 88 */
    {0x07,0x08,0x70,0x08,0x07}, /* 'Y' 89 */
    {0x61,0x51,0x49,0x45,0x43}, /* 'Z' 90 */
    {0x00,0x7F,0x41,0x41,0x00}, /* '[' 91 */
    {0x02,0x04,0x08,0x10,0x20}, /* '\' 92 */
    {0x00,0x41,0x41,0x7F,0x00}, /* ']' 93 */
    {0x04,0x02,0x01,0x02,0x04}, /* '^' 94 */
    {0x40,0x40,0x40,0x40,0x40}  /* '_' 95 */
};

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

static GLuint make_rgba_texture(const uint8_t *rgba, int w, int h, GLint filter) {
    GLuint id = 0;
    glGenTextures(1, &id);
    glBindTexture(GL_TEXTURE_2D, id);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, filter);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, filter);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, rgba);
    return id;
}

static void create_procedural_textures(void) {
    const int W = 64, H = 64;
    uint8_t *buf = (uint8_t *)malloc(W * H * 4);
    if (!buf) return;

    /* 1. Nieve granulada */
    for (int y = 0; y < H; ++y) {
        for (int x = 0; x < W; ++x) {
            int i = (y * W + x) * 4;
            uint32_t h = (uint32_t)(x * 73856093 ^ y * 19349663);
            uint8_t g = (uint8_t)(215 + ((h >> 8) & 0x1F));
            buf[i+0] = g; buf[i+1] = (uint8_t)(g + 4 > 255 ? 255 : g + 4);
            buf[i+2] = 252; buf[i+3] = 255;
        }
    }
    g_tex_snow.gl_id = make_rgba_texture(buf, W, H, GL_LINEAR);
    g_tex_snow.width = W; g_tex_snow.height = H;

    /* 2. Madera tablones cabañas/refugios */
    for (int y = 0; y < H; ++y) {
        for (int x = 0; x < W; ++x) {
            int i = (y * W + x) * 4;
            uint32_t h = (uint32_t)(x * 2654435761u ^ (y / 8) * 19349663u);
            int plank = ((y % 8) == 0) ? -35 : 0;
            int grain = (int)((h >> 12) & 0x17) - 10 + plank;
            int v = 185 + grain;
            if (v < 70) v = 70;
            if (v > 235) v = 235;
            buf[i+0] = (uint8_t)v;
            buf[i+1] = (uint8_t)(v * 0.78f);
            buf[i+2] = (uint8_t)(v * 0.56f);
            buf[i+3] = 255;
        }
    }
    g_tex_wood.gl_id = make_rgba_texture(buf, W, H, GL_LINEAR);
    g_tex_wood.width = W; g_tex_wood.height = H;

    /* 3. Pino nevado */
    for (int y = 0; y < H; ++y) {
        for (int x = 0; x < W; ++x) {
            int i = (y * W + x) * 4;
            uint32_t h = (uint32_t)(x * 918273 ^ y * 449911);
            bool snow_speck = ((h & 31u) < 7u) || (y < 14);
            if (snow_speck) {
                buf[i+0] = 215; buf[i+1] = 225; buf[i+2] = 238;
            } else {
                buf[i+0] = 155; buf[i+1] = 195; buf[i+2] = 165;
            }
            buf[i+3] = 255;
        }
    }
    g_tex_pine.gl_id = make_rgba_texture(buf, W, H, GL_LINEAR);
    g_tex_pine.width = W; g_tex_pine.height = H;

    /* 4. Metal / chasis oxidado */
    for (int y = 0; y < H; ++y) {
        for (int x = 0; x < W; ++x) {
            int i = (y * W + x) * 4;
            uint32_t h = (uint32_t)(x * 13371337 ^ y * 997711);
            uint8_t m = (uint8_t)(175 + ((h >> 6) & 0x2F));
            buf[i+0] = m; buf[i+1] = (uint8_t)(m - 12); buf[i+2] = (uint8_t)(m - 18); buf[i+3] = 255;
        }
    }
    g_tex_metal.gl_id = make_rgba_texture(buf, W, H, GL_LINEAR);
    g_tex_metal.width = W; g_tex_metal.height = H;

    /* 5. Blanco sólido 4x4 */
    uint8_t white_px[4 * 4 * 4];
    memset(white_px, 255, sizeof(white_px));
    g_tex_white.gl_id = make_rgba_texture(white_px, 4, 4, GL_NEAREST);
    g_tex_white.width = 4; g_tex_white.height = 4;
    free(buf);

    /* 6. Atlas de fuente bitmap 128x32 (16 cols x 4 rows de 8x8 px = 64 glifos ASCII 32..95) */
    const int FW = 128, FH = 32;
    uint8_t *fbuf = (uint8_t *)calloc(FW * FH * 4, 1);
    if (fbuf) {
        for (int g = 0; g < 64; ++g) {
            int gx = (g % 16) * 8;
            int gy = (g / 16) * 8;
            for (int col = 0; col < 5; ++col) {
                uint8_t bits = k_font_5x7[g][col];
                for (int row = 0; row < 7; ++row) {
                    if ((bits >> row) & 1) {
                        int px = gx + col + 1;
                        int py = gy + row;
                        int idx = (py * FW + px) * 4;
                        fbuf[idx + 0] = 255;
                        fbuf[idx + 1] = 255;
                        fbuf[idx + 2] = 255;
                        fbuf[idx + 3] = 255;
                    }
                }
            }
        }
        g_tex_font.gl_id = make_rgba_texture(fbuf, FW, FH, GL_NEAREST);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        g_tex_font.width = FW;
        g_tex_font.height = FH;
        free(fbuf);
    }
}

static void upload_static_mesh(VitaMesh *mesh, const VitaSimpleVert *verts, uint32_t vc,
                               const uint16_t *inds, uint32_t ic) {
    mesh->lod_count = 1;
    mesh->lods[0].switch_distance = 0.0f;
    mesh->lods[0].index_count = ic;

    glGenBuffers(1, &mesh->lods[0].vbo);
    glBindBuffer(GL_ARRAY_BUFFER, mesh->lods[0].vbo);
    glBufferData(GL_ARRAY_BUFFER, vc * sizeof(VitaSimpleVert), verts, GL_STATIC_DRAW);

    glGenBuffers(1, &mesh->lods[0].ibo);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, mesh->lods[0].ibo);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, ic * sizeof(uint16_t), inds, GL_STATIC_DRAW);

    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
}

static void create_unit_primitives(void) {
    /* 1. Cubo unitario [-0.5, 0.5]^3 (24 vértices, 36 índices) */
    static const float face_pos[6][4][3] = {
        {{-0.5f,-0.5f, 0.5f}, { 0.5f,-0.5f, 0.5f}, { 0.5f, 0.5f, 0.5f}, {-0.5f, 0.5f, 0.5f}}, /* +Z */
        {{ 0.5f,-0.5f,-0.5f}, {-0.5f,-0.5f,-0.5f}, {-0.5f, 0.5f,-0.5f}, { 0.5f, 0.5f,-0.5f}}, /* -Z */
        {{ 0.5f,-0.5f, 0.5f}, { 0.5f,-0.5f,-0.5f}, { 0.5f, 0.5f,-0.5f}, { 0.5f, 0.5f, 0.5f}}, /* +X */
        {{-0.5f,-0.5f,-0.5f}, {-0.5f,-0.5f, 0.5f}, {-0.5f, 0.5f, 0.5f}, {-0.5f, 0.5f,-0.5f}}, /* -X */
        {{-0.5f, 0.5f, 0.5f}, { 0.5f, 0.5f, 0.5f}, { 0.5f, 0.5f,-0.5f}, {-0.5f, 0.5f,-0.5f}}, /* +Y */
        {{-0.5f,-0.5f,-0.5f}, { 0.5f,-0.5f,-0.5f}, { 0.5f,-0.5f, 0.5f}, {-0.5f,-0.5f, 0.5f}}  /* -Y */
    };
    static const float uv4[4][2] = {{0,1},{1,1},{1,0},{0,0}};
    static const float face_shade[6] = {0.95f, 0.85f, 0.90f, 0.88f, 1.0f, 0.72f};
    VitaSimpleVert box_v[24];
    uint16_t box_i[36];
    for (int f = 0; f < 6; ++f) {
        float s = face_shade[f];
        for (int k = 0; k < 4; ++k) {
            VitaSimpleVert *v = &box_v[f * 4 + k];
            v->pos[0] = face_pos[f][k][0];
            v->pos[1] = face_pos[f][k][1];
            v->pos[2] = face_pos[f][k][2];
            v->uv[0] = uv4[k][0];
            v->uv[1] = uv4[k][1];
            v->rgba[0] = s; v->rgba[1] = s; v->rgba[2] = s; v->rgba[3] = 1.0f;
        }
        uint16_t b = (uint16_t)(f * 4);
        box_i[f*6+0] = b; box_i[f*6+1] = b+1; box_i[f*6+2] = b+2;
        box_i[f*6+3] = b; box_i[f*6+4] = b+2; box_i[f*6+5] = b+3;
    }
    upload_static_mesh(&g_unit_box, box_v, 24, box_i, 36);

    /* 2. Cono unitario (base y=0 r=1, punta y=1) 10 lados */
    const int SEG = 10;
    VitaSimpleVert cone_v[22];
    uint16_t cone_i[60];
    cone_v[0] = (VitaSimpleVert){ .pos = {0.0f, 1.0f, 0.0f}, .uv = {0.5f, 0.0f}, .rgba = {1,1,1,1} };
    cone_v[1] = (VitaSimpleVert){ .pos = {0.0f, 0.0f, 0.0f}, .uv = {0.5f, 1.0f}, .rgba = {0.75f,0.75f,0.75f,1} };
    for (int s = 0; s < SEG; ++s) {
        float a = ((float)s / (float)SEG) * 6.283185f;
        float shade = 0.85f + 0.15f * sinf(a);
        cone_v[2 + s] = (VitaSimpleVert){
            .pos = { cosf(a), 0.0f, sinf(a) },
            .uv = { (float)s / (float)SEG, 1.0f },
            .rgba = { shade, shade, shade, 1.0f }
        };
    }
    uint32_t ci = 0;
    for (int s = 0; s < SEG; ++s) {
        uint16_t cur = (uint16_t)(2 + s);
        uint16_t nxt = (uint16_t)(2 + ((s + 1) % SEG));
        cone_i[ci++] = 0; cone_i[ci++] = nxt; cone_i[ci++] = cur;
        cone_i[ci++] = 1; cone_i[ci++] = cur; cone_i[ci++] = nxt;
    }
    upload_static_mesh(&g_unit_cone, cone_v, 2 + SEG, cone_i, ci);

    /* 3. Cilindro unitario (base y=0, tope y=1, r=1) 10 lados */
    VitaSimpleVert cyl_v[24];
    uint16_t cyl_i[120];
    for (int s = 0; s < SEG; ++s) {
        float a = ((float)s / (float)SEG) * 6.283185f;
        float c = cosf(a), sn = sinf(a);
        float sh = 0.82f + 0.18f * c;
        cyl_v[s * 2 + 0] = (VitaSimpleVert){ .pos = {c, 0.0f, sn}, .uv = {(float)s/SEG, 1.0f}, .rgba = {sh,sh,sh,1} };
        cyl_v[s * 2 + 1] = (VitaSimpleVert){ .pos = {c, 1.0f, sn}, .uv = {(float)s/SEG, 0.0f}, .rgba = {sh,sh,sh,1} };
    }
    uint32_t yi = 0;
    for (int s = 0; s < SEG; ++s) {
        int ns = (s + 1) % SEG;
        uint16_t b0 = (uint16_t)(s * 2), t0 = (uint16_t)(s * 2 + 1);
        uint16_t b1 = (uint16_t)(ns * 2), t1 = (uint16_t)(ns * 2 + 1);
        cyl_i[yi++] = b0; cyl_i[yi++] = t0; cyl_i[yi++] = b1;
        cyl_i[yi++] = b1; cyl_i[yi++] = t0; cyl_i[yi++] = t1;
    }
    upload_static_mesh(&g_unit_cyl, cyl_v, SEG * 2, cyl_i, yi);
}

bool vita_renderer_init(void) {
    /* IMPORTANTE: vglUseExtraMem debe configurarse ANTES de vglInitExtended */
    vglUseExtraMem(GL_TRUE);

    /* vitaGL's GLboolean return value reports whether it had to fall back
       to a smaller framebuffer resolution; GL_FALSE is the normal success
       case when the requested 960x544 resolution is supported.
       It is NOT an initialization-success flag, so do not abort on GL_FALSE. */
    (void)vglInitExtended(0x100000, VITA_SCREEN_W, VITA_SCREEN_H, 0x1800000, SCE_GXM_MULTISAMPLE_NONE);

    glViewport(0, 0, VITA_SCREEN_W, VITA_SCREEN_H);
    glEnable(GL_DEPTH_TEST);
    glDepthFunc(GL_LEQUAL);
    glEnable(GL_CULL_FACE);
    glCullFace(GL_BACK);

    /* PRIMER SWAP INMEDIATO: detiene el logo giratorio de vitaGL en <20ms */
    glClearColor(0.006f, 0.010f, 0.020f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
    vglSwapBuffers(GL_FALSE);

    memset(&g_flash, 0, sizeof(g_flash));
    memset(&g_atmo, 0, sizeof(g_atmo));
    g_atmo.fog_color[0] = 0.004f;
    g_atmo.fog_color[1] = 0.007f;
    g_atmo.fog_color[2] = 0.014f;
    g_atmo.fog_density = 0.072f;

    create_procedural_textures();
    create_unit_primitives();
    glGenBuffers(3, g_ui_vbos);
    g_frame_idx = 0;
    return true;
}

uint32_t vita_renderer_frame_slot(void) {
    return g_frame_idx % 3u;
}

void vita_renderer_shutdown(void) {
    for (int i = 0; i < 3; ++i) {
        if (g_ui_vbos[i]) {
            glDeleteBuffers(1, &g_ui_vbos[i]);
            g_ui_vbos[i] = 0;
        }
    }
    vita_mesh_free(&g_unit_box);
    vita_mesh_free(&g_unit_cone);
    vita_mesh_free(&g_unit_cyl);
    if (g_tex_snow.gl_id)  glDeleteTextures(1, &g_tex_snow.gl_id);
    if (g_tex_wood.gl_id)  glDeleteTextures(1, &g_tex_wood.gl_id);
    if (g_tex_pine.gl_id)  glDeleteTextures(1, &g_tex_pine.gl_id);
    if (g_tex_metal.gl_id) glDeleteTextures(1, &g_tex_metal.gl_id);
    if (g_tex_white.gl_id) glDeleteTextures(1, &g_tex_white.gl_id);
    if (g_tex_font.gl_id)  glDeleteTextures(1, &g_tex_font.gl_id);
}

void vita_renderer_begin_frame(const float view_mat[16], const float proj_mat[16]) {
    memcpy(g_view, view_mat, sizeof(g_view));
    memcpy(g_proj, proj_mat, sizeof(g_proj));
    mat4_mul(g_view_proj, g_proj, g_view);

    float d = g_atmo.dawn_mix;
    float bg_r = g_atmo.fog_color[0] * (1.0f - d) + 0.85f * d;
    float bg_g = g_atmo.fog_color[1] * (1.0f - d) + 0.62f * d;
    float bg_b = g_atmo.fog_color[2] * (1.0f - d) + 0.42f * d;

    glClearColor(bg_r, bg_g, bg_b, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    glEnable(GL_DEPTH_TEST);
    glDepthFunc(GL_LEQUAL);
    glEnable(GL_CULL_FACE);
    glCullFace(GL_BACK);
    glDisable(GL_BLEND);

    glMatrixMode(GL_PROJECTION);
    glLoadMatrixf(g_proj);
    glMatrixMode(GL_MODELVIEW);
    glLoadMatrixf(g_view);

    float fog_col[4] = { bg_r, bg_g, bg_b, 1.0f };
    glEnable(GL_FOG);
    glFogi(GL_FOG_MODE, GL_LINEAR);
    glFogf(GL_FOG_START, 5.0f + 18.0f * d);
    glFogf(GL_FOG_END, 34.0f + 70.0f * d);
    glFogfv(GL_FOG_COLOR, fog_col);
}

void vita_renderer_end_frame(void) {
    vglSwapBuffers(GL_FALSE);
    g_frame_idx++;
}

bool vita_mesh_load_vmsh(const char *path, VitaMesh *out_mesh) {
    (void)path;
    memset(out_mesh, 0, sizeof(VitaMesh));
    return false;
}

void vita_mesh_free(VitaMesh *mesh) {
    for (uint8_t i = 0; i < mesh->lod_count; ++i) {
        if (mesh->lods[i].vbo) glDeleteBuffers(1, &mesh->lods[i].vbo);
        if (mesh->lods[i].ibo) glDeleteBuffers(1, &mesh->lods[i].ibo);
    }
    mesh->lod_count = 0;
}

bool vita_texture_load_gxt(const char *path, VitaTexture *out_tex, bool is_srgb) {
    (void)path; (void)is_srgb;
    *out_tex = g_tex_snow;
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
    if (light) g_flash = *light;
    if (atmo)  g_atmo  = *atmo;
}

void vita_renderer_eval_lighting(const float wp[3], const float normal[3],
                                 float base_r, float base_g, float base_b,
                                 float emissive, float out_rgb[3]) {
    /* Luz nocturna mínima (visibilidad justa bajo cielo estrellado) + amanecer opcional */
    float dawn = g_atmo.dawn_mix;
    float amb_r = 0.055f + 0.85f * dawn;
    float amb_g = 0.068f + 0.72f * dawn;
    float amb_b = 0.105f + 0.56f * dawn;

    float lr = amb_r + emissive;
    float lg = amb_g + emissive;
    float lb = amb_b + emissive;

    /* 1. Cono de linterna del jugador */
    if (g_flash.enabled && g_flash.intensity > 0.01f) {
        float dx = wp[0] - g_flash.pos[0];
        float dy = wp[1] - g_flash.pos[1];
        float dz = wp[2] - g_flash.pos[2];
        float dist2 = dx*dx + dy*dy + dz*dz;
        float max_r = g_flash.range;
        if (dist2 < max_r * max_r && dist2 > 1e-4f) {
            float dist = sqrtf(dist2);
            float inv = 1.0f / dist;
            float rx = dx * inv, ry = dy * inv, rz = dz * inv;
            float cos_th = rx * g_flash.dir[0] + ry * g_flash.dir[1] + rz * g_flash.dir[2];
            if (cos_th > g_flash.outer_cos) {
                float t = (cos_th - g_flash.outer_cos) /
                          fmaxf(0.01f, g_flash.inner_cos - g_flash.outer_cos);
                if (t > 1.0f) t = 1.0f;
                float att = 1.0f - (dist / max_r);
                att *= att;
                float ndl = 0.68f;
                if (normal) {
                    float d_n = -(rx * normal[0] + ry * normal[1] + rz * normal[2]);
                    if (d_n < 0.25f) d_n = 0.25f;
                    ndl = d_n;
                }
                float f = t * att * g_flash.intensity * ndl;
                lr += g_flash.color[0] * f;
                lg += g_flash.color[1] * f;
                lb += g_flash.color[2] * f;
            }
        }
    }

    /* 2. Hogueras, refugios cálidos y balizas cercanas */
    for (uint8_t i = 0; i < g_atmo.point_light_count && i < MAX_SCENE_LIGHTS; ++i) {
        const VitaDynamicLight *pl = &g_atmo.point_lights[i];
        if (pl->radius <= 0.1f) continue;
        float dx = pl->pos[0] - wp[0];
        float dy = pl->pos[1] - wp[1];
        float dz = pl->pos[2] - wp[2];
        float d2 = dx*dx + dy*dy + dz*dz;
        float r2 = pl->radius * pl->radius;
        if (d2 < r2) {
            float dist = sqrtf(d2);
            float att = 1.0f - (dist / pl->radius);
            att *= att;
            float f = att * pl->intensity;
            lr += pl->color[0] * f;
            lg += pl->color[1] * f;
            lb += pl->color[2] * f;
        }
    }

    out_rgb[0] = fminf(1.25f, base_r * lr);
    out_rgb[1] = fminf(1.25f, base_g * lg);
    out_rgb[2] = fminf(1.25f, base_b * lb);
}

static GLuint get_material_tex_id(VitaMaterialTex mat) {
    switch (mat) {
        case VITA_MAT_SNOW:  return g_tex_snow.gl_id;
        case VITA_MAT_WOOD:  return g_tex_wood.gl_id;
        case VITA_MAT_PINE:  return g_tex_pine.gl_id;
        case VITA_MAT_METAL: return g_tex_metal.gl_id;
        default:             return g_tex_white.gl_id;
    }
}

static void draw_unit_mesh_transformed(const VitaMesh *mesh, const float model[16],
                                       VitaMaterialTex mat, float lr, float lg, float lb) {
    if (!mesh || mesh->lod_count == 0 || !mesh->lods[0].vbo) return;
    float mv[16];
    mat4_mul(mv, g_view, model);

    glMatrixMode(GL_MODELVIEW);
    glLoadMatrixf(mv);

    glEnable(GL_TEXTURE_2D);
    glBindTexture(GL_TEXTURE_2D, get_material_tex_id(mat));
    glColor4f(lr, lg, lb, 1.0f);

    glBindBuffer(GL_ARRAY_BUFFER, mesh->lods[0].vbo);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, mesh->lods[0].ibo);

    glEnableClientState(GL_VERTEX_ARRAY);
    glEnableClientState(GL_TEXTURE_COORD_ARRAY);
    glDisableClientState(GL_COLOR_ARRAY);

    glVertexPointer(3, GL_FLOAT, sizeof(VitaSimpleVert), (void *)0);
    glTexCoordPointer(2, GL_FLOAT, sizeof(VitaSimpleVert), (void *)(3 * sizeof(float)));

    glDrawElements(GL_TRIANGLES, mesh->lods[0].index_count, GL_UNSIGNED_SHORT, 0);

    glDisableClientState(GL_VERTEX_ARRAY);
    glDisableClientState(GL_TEXTURE_COORD_ARRAY);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
}

void vita_renderer_draw_box(float cx, float cy, float cz,
                            float sx, float sy, float sz,
                            float rot_y, VitaMaterialTex mat,
                            float r, float g, float b, float emissive) {
    float wp[3] = { cx, cy, cz };
    float lit[3];
    vita_renderer_eval_lighting(wp, NULL, r, g, b, emissive, lit);

    float c = cosf(rot_y), s = sinf(rot_y);
    float m[16] = {
        c*sx,  0.0f, -s*sx, 0.0f,
        0.0f,  sy,    0.0f, 0.0f,
        s*sz,  0.0f,  c*sz, 0.0f,
        cx,    cy,    cz,   1.0f
    };
    draw_unit_mesh_transformed(&g_unit_box, m, mat, lit[0], lit[1], lit[2]);
}

void vita_renderer_draw_cone(float bx, float by, float bz,
                             float radius, float height,
                             VitaMaterialTex mat,
                             float r, float g, float b, float emissive) {
    float wp[3] = { bx, by + height * 0.45f, bz };
    float lit[3];
    vita_renderer_eval_lighting(wp, NULL, r, g, b, emissive, lit);

    float m[16] = {
        radius, 0.0f,   0.0f,   0.0f,
        0.0f,   height, 0.0f,   0.0f,
        0.0f,   0.0f,   radius, 0.0f,
        bx,     by,     bz,     1.0f
    };
    draw_unit_mesh_transformed(&g_unit_cone, m, mat, lit[0], lit[1], lit[2]);
}

void vita_renderer_draw_cylinder(float bx, float by, float bz,
                                 float radius, float height,
                                 VitaMaterialTex mat,
                                 float r, float g, float b, float emissive) {
    float wp[3] = { bx, by + height * 0.5f, bz };
    float lit[3];
    vita_renderer_eval_lighting(wp, NULL, r, g, b, emissive, lit);

    float m[16] = {
        radius, 0.0f,   0.0f,   0.0f,
        0.0f,   height, 0.0f,   0.0f,
        0.0f,   0.0f,   radius, 0.0f,
        bx,     by,     bz,     1.0f
    };
    draw_unit_mesh_transformed(&g_unit_cyl, m, mat, lit[0], lit[1], lit[2]);
}

void vita_renderer_draw_mesh(const VitaMesh *mesh, const float model_mat[16],
                             const VitaTexture *albedo, const VitaTexture *normal_map,
                             float dist_to_cam) {
    (void)normal_map;
    if (!mesh || mesh->lod_count == 0) return;
    const VitaMeshLOD *lod = &mesh->lods[0];
    for (uint8_t i = 0; i < mesh->lod_count; ++i) {
        if (dist_to_cam >= mesh->lods[i].switch_distance) lod = &mesh->lods[i];
    }
    if (!lod->vbo || !lod->ibo || lod->index_count == 0) return;

    float mv[16];
    mat4_mul(mv, g_view, model_mat);
    glMatrixMode(GL_MODELVIEW);
    glLoadMatrixf(mv);

    glEnable(GL_TEXTURE_2D);
    glBindTexture(GL_TEXTURE_2D, (albedo && albedo->gl_id) ? albedo->gl_id : g_tex_snow.gl_id);
    glColor4f(1.0f, 1.0f, 1.0f, 1.0f);

    glBindBuffer(GL_ARRAY_BUFFER, lod->vbo);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, lod->ibo);
    glEnableClientState(GL_VERTEX_ARRAY);
    glEnableClientState(GL_TEXTURE_COORD_ARRAY);
    glEnableClientState(GL_COLOR_ARRAY);
    glVertexPointer(3, GL_FLOAT, sizeof(VitaSimpleVert), (void *)0);
    glTexCoordPointer(2, GL_FLOAT, sizeof(VitaSimpleVert), (void *)(3 * sizeof(float)));
    glColorPointer(4, GL_FLOAT, sizeof(VitaSimpleVert), (void *)(5 * sizeof(float)));
    glDrawElements(GL_TRIANGLES, lod->index_count, GL_UNSIGNED_SHORT, 0);
    glDisableClientState(GL_COLOR_ARRAY);
    glDisableClientState(GL_TEXTURE_COORD_ARRAY);
    glDisableClientState(GL_VERTEX_ARRAY);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
}

void vita_renderer_draw_terrain_lit(GLuint vbo, const VitaSimpleVert *verts, uint32_t vert_count,
                                    GLuint ibo, uint32_t index_count) {
    if (!vbo || !verts || vert_count == 0 || !ibo || index_count == 0) return;

    glMatrixMode(GL_MODELVIEW);
    glLoadMatrixf(g_view);

    glEnable(GL_TEXTURE_2D);
    glBindTexture(GL_TEXTURE_2D, g_tex_snow.gl_id);
    glColor4f(1.0f, 1.0f, 1.0f, 1.0f);

    glBindBuffer(GL_ARRAY_BUFFER, vbo);
    glBufferData(GL_ARRAY_BUFFER, (GLsizei)(vert_count * sizeof(VitaSimpleVert)), verts, GL_DYNAMIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ibo);

    glEnableClientState(GL_VERTEX_ARRAY);
    glEnableClientState(GL_TEXTURE_COORD_ARRAY);
    glEnableClientState(GL_COLOR_ARRAY);

    glVertexPointer(3, GL_FLOAT, sizeof(VitaSimpleVert), (void *)0);
    glTexCoordPointer(2, GL_FLOAT, sizeof(VitaSimpleVert), (void *)(3 * sizeof(float)));
    glColorPointer(4, GL_FLOAT, sizeof(VitaSimpleVert), (void *)(5 * sizeof(float)));

    glDrawElements(GL_TRIANGLES, index_count, GL_UNSIGNED_SHORT, 0);

    glDisableClientState(GL_COLOR_ARRAY);
    glDisableClientState(GL_TEXTURE_COORD_ARRAY);
    glDisableClientState(GL_VERTEX_ARRAY);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
}

void vita_ui_begin(void) {
    g_ui_vert_count = 0;
    g_ui_cmd_count  = 0;

    glDisable(GL_DEPTH_TEST);
    glDisable(GL_FOG);
    glDisable(GL_CULL_FACE);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);

    glMatrixMode(GL_PROJECTION);
    glLoadIdentity();
    glOrtho(0.0, (double)VITA_SCREEN_W, (double)VITA_SCREEN_H, 0.0, -1.0, 1.0);
    glMatrixMode(GL_MODELVIEW);
    glLoadIdentity();
}

void vita_ui_end(void) {
    GLuint vbo = g_ui_vbos[vita_renderer_frame_slot()];
    if (vbo && g_ui_vert_count > 0 && g_ui_cmd_count > 0) {
        glEnable(GL_TEXTURE_2D);
        glBindBuffer(GL_ARRAY_BUFFER, vbo);
        glBufferData(GL_ARRAY_BUFFER,
                     (GLsizei)((size_t)g_ui_vert_count * sizeof(VitaUiVert)),
                     g_ui_verts, GL_DYNAMIC_DRAW);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);

        glEnableClientState(GL_VERTEX_ARRAY);
        glEnableClientState(GL_TEXTURE_COORD_ARRAY);
        glDisableClientState(GL_COLOR_ARRAY);

        glVertexPointer(3, GL_FLOAT, sizeof(VitaUiVert), (void *)0);
        glTexCoordPointer(2, GL_FLOAT, sizeof(VitaUiVert), (void *)(3 * sizeof(float)));

        for (int i = 0; i < g_ui_cmd_count; ++i) {
            const VitaUiCmd *cmd = &g_ui_cmds[i];
            glBindTexture(GL_TEXTURE_2D, cmd->tex_id);
            glColor4f(cmd->r, cmd->g, cmd->b, cmd->a);
            glDrawArrays(GL_TRIANGLES, (GLint)cmd->start, (GLsizei)cmd->count);
        }

        glDisableClientState(GL_TEXTURE_COORD_ARRAY);
        glDisableClientState(GL_VERTEX_ARRAY);
        glBindBuffer(GL_ARRAY_BUFFER, 0);
    }

    glDisable(GL_BLEND);
    glEnable(GL_CULL_FACE);
    glEnable(GL_DEPTH_TEST);
}

static void push_ui_cmd(GLuint tex_id, uint16_t start, uint16_t count,
                        float r, float g, float b, float a) {
    if (!tex_id || count == 0) return;
    if (g_ui_cmd_count > 0) {
        VitaUiCmd *prev = &g_ui_cmds[g_ui_cmd_count - 1];
        if (prev->tex_id == tex_id &&
            prev->start + prev->count == start &&
            fabsf(prev->r - r) < 0.002f &&
            fabsf(prev->g - g) < 0.002f &&
            fabsf(prev->b - b) < 0.002f &&
            fabsf(prev->a - a) < 0.002f) {
            prev->count = (uint16_t)(prev->count + count);
            return;
        }
    }
    if (g_ui_cmd_count >= MAX_UI_CMDS) return;
    g_ui_cmds[g_ui_cmd_count++] = (VitaUiCmd){
        .tex_id = tex_id, .r = r, .g = g, .b = b, .a = a,
        .start = start, .count = count
    };
}

void vita_ui_rect(float x, float y, float w, float h, float r, float g, float b, float a) {
    if (!g_tex_white.gl_id || (g_ui_vert_count + 6) > MAX_UI_VERTS) return;
    uint16_t start = (uint16_t)g_ui_vert_count;
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x,     y,     0.0f, 0.0f, 0.0f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x + w, y,     0.0f, 1.0f, 0.0f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x + w, y + h, 0.0f, 1.0f, 1.0f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x,     y,     0.0f, 0.0f, 0.0f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x + w, y + h, 0.0f, 1.0f, 1.0f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x,     y + h, 0.0f, 0.0f, 1.0f };
    push_ui_cmd(g_tex_white.gl_id, start, 6, r, g, b, a);
}

void vita_ui_rect_outline(float x, float y, float w, float h, float t,
                          float r, float g, float b, float a) {
    vita_ui_rect(x, y, w, t, r, g, b, a);
    vita_ui_rect(x, y + h - t, w, t, r, g, b, a);
    vita_ui_rect(x, y, t, h, r, g, b, a);
    vita_ui_rect(x + w - t, y, t, h, r, g, b, a);
}

void vita_ui_tri(float x0, float y0, float x1, float y1, float x2, float y2,
                 float r, float g, float b, float a) {
    if (!g_tex_white.gl_id || (g_ui_vert_count + 3) > MAX_UI_VERTS) return;
    uint16_t start = (uint16_t)g_ui_vert_count;
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x0, y0, 0.0f, 0.5f, 0.5f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x1, y1, 0.0f, 0.5f, 0.5f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x2, y2, 0.0f, 0.5f, 0.5f };
    push_ui_cmd(g_tex_white.gl_id, start, 3, r, g, b, a);
}

void vita_ui_line(float x0, float y0, float x1, float y1, float thickness,
                  float r, float g, float b, float a) {
    if (!g_tex_white.gl_id || (g_ui_vert_count + 6) > MAX_UI_VERTS) return;
    float dx = x1 - x0;
    float dy = y1 - y0;
    float len = sqrtf(dx * dx + dy * dy);
    if (len < 0.001f) return;
    float nx = (-dy / len) * (thickness * 0.5f);
    float ny = ( dx / len) * (thickness * 0.5f);
    uint16_t start = (uint16_t)g_ui_vert_count;
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x0 + nx, y0 + ny, 0.0f, 0.5f, 0.5f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x1 + nx, y1 + ny, 0.0f, 0.5f, 0.5f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x1 - nx, y1 - ny, 0.0f, 0.5f, 0.5f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x0 + nx, y0 + ny, 0.0f, 0.5f, 0.5f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x1 - nx, y1 - ny, 0.0f, 0.5f, 0.5f };
    g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ x0 - nx, y0 - ny, 0.0f, 0.5f, 0.5f };
    push_ui_cmd(g_tex_white.gl_id, start, 6, r, g, b, a);
}

void vita_ui_circle_filled(float cx, float cy, float radius, int segs,
                           float r, float g, float b, float a) {
    if (!g_tex_white.gl_id || segs < 6) return;
    if (g_ui_vert_count + segs * 3 > MAX_UI_VERTS) return;
    uint16_t start = (uint16_t)g_ui_vert_count;
    for (int i = 0; i < segs; ++i) {
        float a0 = ((float)i / (float)segs) * 6.283185f;
        float a1 = ((float)(i + 1) / (float)segs) * 6.283185f;
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx, cy, 0.0f, 0.5f, 0.5f };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + cosf(a0) * radius, cy + sinf(a0) * radius, 0.0f, 0.5f, 0.5f };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + cosf(a1) * radius, cy + sinf(a1) * radius, 0.0f, 0.5f, 0.5f };
    }
    push_ui_cmd(g_tex_white.gl_id, start, (uint16_t)(segs * 3), r, g, b, a);
}

void vita_ui_circle_outline(float cx, float cy, float radius, float thickness, int segs,
                            float r, float g, float b, float a) {
    if (!g_tex_white.gl_id || segs < 6) return;
    float ri = fmaxf(0.5f, radius - thickness * 0.5f);
    float ro = radius + thickness * 0.5f;
    if (g_ui_vert_count + segs * 6 > MAX_UI_VERTS) return;
    uint16_t start = (uint16_t)g_ui_vert_count;
    for (int i = 0; i < segs; ++i) {
        float a0 = ((float)i / (float)segs) * 6.283185f;
        float a1 = ((float)(i + 1) / (float)segs) * 6.283185f;
        float c0 = cosf(a0), s0 = sinf(a0);
        float c1 = cosf(a1), s1 = sinf(a1);
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + c0 * ri, cy + s0 * ri, 0.0f, 0.5f, 0.5f };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + c0 * ro, cy + s0 * ro, 0.0f, 0.5f, 0.5f };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + c1 * ro, cy + s1 * ro, 0.0f, 0.5f, 0.5f };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + c0 * ri, cy + s0 * ri, 0.0f, 0.5f, 0.5f };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + c1 * ro, cy + s1 * ro, 0.0f, 0.5f, 0.5f };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + c1 * ri, cy + s1 * ri, 0.0f, 0.5f, 0.5f };
    }
    push_ui_cmd(g_tex_white.gl_id, start, (uint16_t)(segs * 6), r, g, b, a);
}

void vita_ui_text(float x, float y, float scale, float r, float g, float b, float a,
                  const char *fmt, ...) {
    if (!fmt || !g_tex_font.gl_id) return;
    char msg[256];
    va_list args;
    va_start(args, fmt);
    vsnprintf(msg, sizeof(msg), fmt, args);
    va_end(args);

    float gw = 6.5f * scale;
    float gh = 8.0f * scale;
    float cx = x;
    uint16_t start = (uint16_t)g_ui_vert_count;
    uint16_t vc = 0;

    for (int i = 0; msg[i] != '\0' && (g_ui_vert_count + 6) <= MAX_UI_VERTS; ++i) {
        unsigned char ch = (unsigned char)msg[i];
        if (ch == '\n') {
            cx = x;
            y += gh + 3.0f * scale;
            continue;
        }
        if (ch >= 'a' && ch <= 'z') ch = (unsigned char)(ch - 'a' + 'A');
        if (ch < 32 || ch > 95) ch = '?';
        int idx = ch - 32;
        float col = (float)(idx % 16);
        float row = (float)(idx / 16);
        float u0 = (col * 8.0f) / 128.0f;
        float v0 = (row * 8.0f) / 32.0f;
        float u1 = u0 + (7.0f / 128.0f);
        float v1 = v0 + (8.0f / 32.0f);

        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx,      y,      0.0f, u0, v0 };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + gw, y,      0.0f, u1, v0 };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + gw, y + gh, 0.0f, u1, v1 };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx,      y,      0.0f, u0, v0 };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx + gw, y + gh, 0.0f, u1, v1 };
        g_ui_verts[g_ui_vert_count++] = (VitaUiVert){ cx,      y + gh, 0.0f, u0, v1 };
        vc += 6;
        cx += gw;
    }
    push_ui_cmd(g_tex_font.gl_id, start, vc, r, g, b, a);
}
