#ifndef VITA_RENDERER_H
#define VITA_RENDERER_H

#include <stdint.h>
#include <stdbool.h>
#include <vitaGL.h>

#define VITA_SCREEN_W 960
#define VITA_SCREEN_H 544
#define MAX_LOD_LEVELS 3
#define VMSH_MAGIC 0x48534D56 // "VMSH"

// Vértice compacto optimizado para PowerVR SGX543MP4+ (44 bytes alineado)
typedef struct __attribute__((packed)) {
    float pos[3];       // Posición local
    float normal[3];    // Normal de superficie
    float tangent[4];   // Tangente XYZ + signo bitangente W (normal mapping)
    float uv[2];        // Coordenadas UV
} VitaVertex;

typedef struct {
    GLuint vbo;
    GLuint ibo;
    uint32_t index_count;
    float switch_distance; // Distancia mínima para activar este LOD
} VitaMeshLOD;

// Malla binaria pre-procesada desde .obj/.fbx (sin primitivas crudas)
typedef struct {
    VitaMeshLOD lods[MAX_LOD_LEVELS];
    uint8_t lod_count;
    float bound_center[3];
    float bound_radius; // Para Frustum Culling rápido en CPU/NEON
} VitaMesh;

// Textura cargada desde .gxt (PVRTC 4bpp / DXT) en memoria VRAM
typedef struct {
    GLuint gl_id;
    uint16_t width;
    uint16_t height;
    uint8_t mip_levels;
} VitaTexture;

typedef struct {
    float planes[6][4]; // Planos del frustum (L, R, B, T, N, F)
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
    float ambient_color[3];
    float fog_color[3];
    float fog_density;
    float moon_dir[3];
    float frost_level; // Escarcha acumulada en el visor (limpiable con panel trasero)
    float time_sec;
} VitaAtmosphere;

bool vita_renderer_init(void);
void vita_renderer_shutdown(void);
void vita_renderer_begin_frame(const float view_mat[16], const float proj_mat[16]);
void vita_renderer_end_frame(void);

// Carga de recursos optimizados desde ux0:app/SNOC00001/assets/
bool vita_mesh_load_vmsh(const char *path, VitaMesh *out_mesh);
void vita_mesh_free(VitaMesh *mesh);
bool vita_texture_load_gxt(const char *path, VitaTexture *out_tex, bool is_srgb);

// Culling y dibujado con selección automática de LOD
void vita_frustum_extract(VitaFrustum *f, const float view_proj[16]);
bool vita_frustum_sphere_visible(const VitaFrustum *f, const float center[3], float radius);
void vita_renderer_set_lighting(const VitaFlashlight *light, const VitaAtmosphere *atmo);
void vita_renderer_draw_mesh(const VitaMesh *mesh, const float model_mat[16],
                             const VitaTexture *albedo, const VitaTexture *normal_map,
                             float dist_to_cam);

#endif
