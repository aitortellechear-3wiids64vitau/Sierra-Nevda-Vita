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

    // Botones principales
    bool btn_flashlight;   // Triángulo / L
    bool btn_interact;     // Cruz (X)
    bool btn_journal;      // Select / Círculo
    bool btn_sprint;       // R

    // Giroscopio y Acelerómetro (SixAxis)
    float gyro_pitch_vel;
    float gyro_yaw_vel;
    float accel_shake;     // Detecta vibración/inestabilidad sobre hielo o viento

    // Panel Táctil Trasero: rotación de pistas 3D y limpieza de escarcha
    bool  rear_touching;
    float rear_delta_x;
    float rear_delta_y;
    float rear_swipe_speed;

    // Pantalla Táctil Frontal: enfoque de linterna y mapa del diario
    bool  front_touching;
    float front_norm_x;
    float front_norm_y;
} VitaInputState;

void vita_sensors_init(void);
void vita_sensors_shutdown(void);
void vita_sensors_poll(VitaInputState *out_state, float dt);

#endif
