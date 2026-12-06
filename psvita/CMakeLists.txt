cmake_minimum_required(VERSION 3.10)

if(NOT DEFINED CMAKE_TOOLCHAIN_FILE)
  if(DEFINED ENV{VITASDK})
    set(CMAKE_TOOLCHAIN_FILE "$ENV{VITASDK}/share/vita.toolchain.cmake" CACHE PATH "toolchain file")
  else()
    message(FATAL_ERROR "Define VITASDK en tu entorno para compilar para PlayStation Vita.")
  endif()
endif()

project(SierraNocturna LANGUAGES C CXX)
include("${VITASDK}/share/vita.cmake" REQUIRED)

set(VITA_APP_NAME "Sierra Nocturna")
set(VITA_TITLEID  "SNOC00001")
set(VITA_VERSION  "01.00")

set(CMAKE_C_FLAGS "${CMAKE_C_FLAGS} -O3 -mfloat-abi=hard -mfpu=neon -ffast-math -Wall")
set(CMAKE_CXX_FLAGS "${CMAKE_CXX_FLAGS} -O3 -mfloat-abi=hard -mfpu=neon -ffast-math -std=c++17")

add_executable(${PROJECT_NAME}
  src/main.c
  src/gfx/vita_renderer.c
  src/world/terrain_chunk.c
  src/world/world_gen.c
  src/world/village_interior.c
  src/input/vita_sensors.c
  src/game/clue_system.c
  src/game/survival_build.c
  src/game/save_ux0.c
  src/net/vita_net.c
)

target_include_directories(${PROJECT_NAME} PRIVATE
  src
  ${VITASDK}/arm-vita-eabi/include
)

set_target_properties(${PROJECT_NAME} PROPERTIES LINKER_LANGUAGE CXX)

target_link_libraries(${PROJECT_NAME}
  vitaGL
  vitashark
  SceShaccCgExt
  SceShaccCg_stub
  taihen_stub
  SceGxm_stub
  SceDisplay_stub
  SceCtrl_stub
  SceTouch_stub
  SceMotion_stub
  SceNet_stub
  SceNetCtl_stub
  SceAudio_stub
  SceAppUtil_stub
  SceAppMgr_stub
  SceCommonDialog_stub
  ScePower_stub
  SceSysmodule_stub
  SceKernelDmacMgr_stub
  mathneon
  stdc++
  m
)

vita_create_self(${PROJECT_NAME}.self ${PROJECT_NAME} UNSAFE)
vita_create_vpk(${PROJECT_NAME}.vpk ${VITA_TITLEID} ${PROJECT_NAME}.self
  VERSION "${VITA_VERSION}"
  NAME "${VITA_APP_NAME}"
  FILE ${CMAKE_CURRENT_SOURCE_DIR}/sce_sys/icon0.png sce_sys/icon0.png
  FILE ${CMAKE_CURRENT_SOURCE_DIR}/sce_sys/livearea/contents/bg.png sce_sys/livearea/contents/bg.png
  FILE ${CMAKE_CURRENT_SOURCE_DIR}/sce_sys/livearea/contents/startup.png sce_sys/livearea/contents/startup.png
  FILE ${CMAKE_CURRENT_SOURCE_DIR}/sce_sys/livearea/contents/template.xml sce_sys/livearea/contents/template.xml
  FILE ${CMAKE_CURRENT_SOURCE_DIR}/assets/shaders/snow_terrain.cg assets/shaders/snow_terrain.cg
)
