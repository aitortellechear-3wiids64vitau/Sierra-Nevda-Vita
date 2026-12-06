#ifndef VITA_SENSORS_H
#define VITA_SENSORS_H

#include <stdbool.h>
#include <psp2/ctrl.h>
#include <psp2/touch.h>
#include <psp2/motion.h>

typedef struct {
    // Sticks analógicos normalizados [-1.0, 1.0]
    float move_x, move_y;
    float look_x, look_y;

    // Botones principales (pulsación única por frame)
    bool btn_flashlight;   // Triángulo
    bool btn_interact;     // Cruz (X)
    bool btn_shelter;      // Círculo (O) -> Construir / Remodelar refugio
    bool btn_campfire;     // Cuadrado -> Encender hoguera (-50% frío)
    bool btn_journal;      // Select -> Diario de pistas y logros
    bool btn_pause;        // Start -> Pausa / Guardar en ux0:data
    bool btn_dpad_up;
    bool btn_dpad_down;
    bool btn_dpad_left;
    bool btn_dpad_right;
    bool btn_sprint;       // R (mantenido)
    bool btn_aim_slow;     // L (mantenido)

    // Giroscopio y Acelerómetro (SixAxis)
    float gyro_pitch_vel;
    float gyro_yaw_vel;
    float accel_shake;     // Detecta vibración/inestabilidad sobre hielo o viento

    // Panel Táctil Trasero: rotación de pistas 3D y limpieza de escarcha
    bool  rear_touching;
    float rear_delta_x;
    float rear_delta_y;
    float rear_swipe_speed;

    // Pantalla Táctil Frontal: enfoque de linterna y menús
    bool  front_touching;
    float front_norm_x;
    float front_norm_y;
} VitaInputState;

void vita_sensors_init(void);
void vita_sensors_shutdown(void);
void vita_sensors_poll(VitaInputState *out_state, float dt);

#endif
