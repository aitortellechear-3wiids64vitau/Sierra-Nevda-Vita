#include "vita_sensors.h"
#include <math.h>
#include <string.h>

static SceCtrlData  g_prev_pad;
static float        g_prev_rear_x = 0.0f, g_prev_rear_y = 0.0f;
static bool         g_had_rear = false;

static float normalize_stick(uint8_t raw, float deadzone) {
    float v = ((float)raw - 128.0f) / 127.0f;
    if (fabsf(v) < deadzone) return 0.0f;
    float sign = v > 0.0f ? 1.0f : -1.0f;
    float norm = (fabsf(v) - deadzone) / (1.0f - deadzone);
    return sign * (norm * norm * 0.6f + norm * 0.4f);
}

void vita_sensors_init(void) {
    memset(&g_prev_pad, 0, sizeof(g_prev_pad));
    sceCtrlSetSamplingMode(SCE_CTRL_MODE_ANALOG_WIDE);
    sceTouchSetSamplingState(SCE_TOUCH_PORT_FRONT, SCE_TOUCH_SAMPLING_STATE_START);
    sceTouchSetSamplingState(SCE_TOUCH_PORT_BACK, SCE_TOUCH_SAMPLING_STATE_START);

    sceMotionStartSampling();
    sceMotionSetGyroBiasCorrection(1);
    sceMotionSetDeadband(1);
}

void vita_sensors_shutdown(void) {
    sceMotionStopSampling();
}

void vita_sensors_poll(VitaInputState *out, float dt) {
    memset(out, 0, sizeof(VitaInputState));

    SceCtrlData pad;
    memset(&pad, 0, sizeof(pad));
    sceCtrlPeekBufferPositive(0, &pad, 1);

    out->move_x = normalize_stick(pad.lx, 0.14f);
    out->move_y = normalize_stick(pad.ly, 0.14f);
    out->look_x = normalize_stick(pad.rx, 0.14f);
    out->look_y = normalize_stick(pad.ry, 0.14f);

    uint32_t pressed = pad.buttons & ~g_prev_pad.buttons;
    out->btn_flashlight = (pressed & SCE_CTRL_TRIANGLE) != 0;
    out->btn_interact   = (pressed & SCE_CTRL_CROSS) != 0;
    out->btn_shelter    = (pressed & SCE_CTRL_CIRCLE) != 0;
    out->btn_campfire   = (pressed & SCE_CTRL_SQUARE) != 0;
    out->btn_journal    = (pressed & SCE_CTRL_SELECT) != 0;
    out->btn_pause      = (pressed & SCE_CTRL_START) != 0;
    out->btn_dpad_up    = (pressed & SCE_CTRL_UP) != 0;
    out->btn_dpad_down  = (pressed & SCE_CTRL_DOWN) != 0;
    out->btn_dpad_left  = (pressed & SCE_CTRL_LEFT) != 0;
    out->btn_dpad_right = (pressed & SCE_CTRL_RIGHT) != 0;
    out->btn_sprint     = (pad.buttons & SCE_CTRL_RTRIGGER) != 0;
    out->btn_aim_slow   = (pad.buttons & SCE_CTRL_LTRIGGER) != 0;
    g_prev_pad = pad;

    SceMotionState motion;
    memset(&motion, 0, sizeof(motion));
    if (sceMotionGetState(&motion) >= 0) {
        out->gyro_pitch_vel = motion.angularVelocity.x;
        out->gyro_yaw_vel   = motion.angularVelocity.y;
        float mag = sqrtf(motion.basicOrientation.x * motion.basicOrientation.x +
                          motion.basicOrientation.y * motion.basicOrientation.y);
        out->accel_shake = mag;
    }

    SceTouchData front;
    memset(&front, 0, sizeof(front));
    if (sceTouchPeek(SCE_TOUCH_PORT_FRONT, &front, 1) > 0 && front.reportNum > 0) {
        out->front_touching = true;
        out->front_norm_x = (float)front.report[0].x / 1920.0f;
        out->front_norm_y = (float)front.report[0].y / 1080.0f;
    }

    SceTouchData rear;
    memset(&rear, 0, sizeof(rear));
    if (sceTouchPeek(SCE_TOUCH_PORT_BACK, &rear, 1) > 0 && rear.reportNum > 0) {
        float rx = (float)rear.report[0].x / 1920.0f;
        float ry = (float)rear.report[0].y / 1080.0f;
        out->rear_touching = true;

        if (g_had_rear && dt > 0.0001f) {
            out->rear_delta_x = rx - g_prev_rear_x;
            out->rear_delta_y = ry - g_prev_rear_y;
            float dist = sqrtf(out->rear_delta_x * out->rear_delta_x +
                               out->rear_delta_y * out->rear_delta_y);
            out->rear_swipe_speed = dist / dt;
        }
        g_prev_rear_x = rx;
        g_prev_rear_y = ry;
        g_had_rear = true;
    } else {
        g_had_rear = false;
    }
}
