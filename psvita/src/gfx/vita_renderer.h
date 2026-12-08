#ifndef VITA_RENDERER_H
#define VITA_RENDERER_H

#include <stdint.h>
#include <stdbool.h>
#include <vitaGL.h>

#define VITA_SCREEN_W 960
#define VITA_SCREEN_H 544
#define MAX_LOD_LEVELS 3
#define MAX_SCENE_LIGHTS 12
#define VMSH_MAGIC 0x48534D56 /* "VMSH" */

typedef struct {
    float pos[3];
    float normal[3];
    float tangent[4];
    float uv[2];
} VitaVertex;

typedef struct {
    float pos[3];
    float uv[2];
    float rgba[4];
} VitaSimpleVert;

typedef struct {
    GLuint vbo;
    GLuint ibo;
    uint32_t index_count;
    float switch_distance;
} VitaMeshLOD;

typedef struct {
    VitaMeshLOD lods[MAX_LOD_LEVELS];
    uint8_t lod_count;
    float bound_center[3];
    float bound_radius;
} VitaMesh;

typedef struct {
    GLuint gl_id;
    uint16_t width;
    uint16_t height;
    uint8_t mip_levels;
} VitaTexture;

typedef struct {
    float planes[6][4];
} VitaFrustum;

typedef struct {
    float pos[3];
    float dir[3];
    float color[3];
    float intensity;
    float inner_cos;
    float outer_cos;
    float range;
    bool  enabled;
} VitaFlashlight;

typedef struct {
    float pos[3];
    float color[3];
    float intensity;
    float radius;
} VitaDynamicLight;

typedef struct {
    float ambient_color[3];
    float fog_color[3];
    float fog_density;
    float moon_dir[3];
    float frost_level;
    float time_sec;
    float dawn_mix; /* 0.0 = noche cerrada, 1.0 = amanecer soleado (FIN modo Relajado) */
    VitaDynamicLight point_lights[MAX_SCENE_LIGHTS];
    uint8_t point_light_count;
} VitaAtmosphere;

typedef enum {
    VITA_MAT_SNOW = 0,
    VITA_MAT_WOOD,
    VITA_MAT_PINE,
    VITA_MAT_METAL,
    VITA_MAT_SOLID_WHITE
} VitaMaterialTex;

bool vita_renderer_init(void);
void vita_renderer_shutdown(void);
uint32_t vita_renderer_frame_slot(void);
void vita_renderer_begin_frame(const float view_mat[16], const float proj_mat[16]);
void vita_renderer_end_frame(void);

bool vita_mesh_load_vmsh(const char *path, VitaMesh *out_mesh);
void vita_mesh_free(VitaMesh *mesh);
bool vita_texture_load_gxt(const char *path, VitaTexture *out_tex, bool is_srgb);

void vita_frustum_extract(VitaFrustum *f, const float view_proj[16]);
bool vita_frustum_sphere_visible(const VitaFrustum *f, const float center[3], float radius);
void vita_renderer_set_lighting(const VitaFlashlight *light, const VitaAtmosphere *atmo);

/* Evaluación rápida de iluminación nocturna (linterna + luces cálidas + amanecer) */
void vita_renderer_eval_lighting(const float world_pos[3], const float normal[3],
                                 float base_r, float base_g, float base_b,
                                 float emissive, float out_rgb[3]);

/* Primitivas 3D instanciadas por VBO con iluminación en tiempo real */
void vita_renderer_draw_box(float cx, float cy, float cz,
                            float sx, float sy, float sz,
                            float rot_y, VitaMaterialTex mat,
                            float r, float g, float b, float emissive);
void vita_renderer_draw_cone(float bx, float by, float bz,
                             float radius, float height,
                             VitaMaterialTex mat,
                             float r, float g, float b, float emissive);
void vita_renderer_draw_cylinder(float bx, float by, float bz,
                                 float radius, float height,
                                 VitaMaterialTex mat,
                                 float r, float g, float b, float emissive);
void vita_renderer_draw_mesh(const VitaMesh *mesh, const float model_mat[16],
                             const VitaTexture *albedo, const VitaTexture *normal_map,
                             float dist_to_cam);

/* Dibujado rápido de chunks de terreno con VBO+IBO en GPU */
void vita_renderer_draw_terrain_lit(GLuint vbo, const VitaSimpleVert *verts, uint32_t vert_count,
                                    GLuint ibo, uint32_t index_count);

/* Capa 2D HUD y menús (960x544) con fuente bitmap nativa */
void vita_ui_begin(void);
void vita_ui_end(void);
void vita_ui_rect(float x, float y, float w, float h, float r, float g, float b, float a);
void vita_ui_rect_outline(float x, float y, float w, float h, float thickness,
                          float r, float g, float b, float a);
void vita_ui_tri(float x0, float y0, float x1, float y1, float x2, float y2,
                 float r, float g, float b, float a);
void vita_ui_line(float x0, float y0, float x1, float y1, float thickness,
                  float r, float g, float b, float a);
void vita_ui_circle_filled(float cx, float cy, float radius, int segs,
                           float r, float g, float b, float a);
void vita_ui_circle_outline(float cx, float cy, float radius, float thickness, int segs,
                            float r, float g, float b, float a);
void vita_ui_text(float x, float y, float scale, float r, float g, float b, float a,
                  const char *fmt, ...);

#endif
