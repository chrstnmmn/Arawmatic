#ifndef ARAWMATIC_PROTO_H
#define ARAWMATIC_PROTO_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define ARAWMATIC_PROTO_VERSION    1U
#define ARAWMATIC_PROTO_SYNC_0     0xAAU
#define ARAWMATIC_PROTO_SYNC_1     0x55U
#define ARAWMATIC_UART_BAUD_RATE   115200U

#define ARAWMATIC_THERMAL_COLS       32U
#define ARAWMATIC_THERMAL_ROWS       24U
#define ARAWMATIC_THERMAL_POINTS     (ARAWMATIC_THERMAL_COLS * ARAWMATIC_THERMAL_ROWS)
#define ARAWMATIC_HOTSPOT_LIMIT_C    40.0f
#define ARAWMATIC_PREFLIGHT_ALL_MASK 0x1FU

typedef enum {
    ARAWMATIC_DEMO_ARG_EXIT = 0,
    ARAWMATIC_DEMO_ARG_IDLE,
    ARAWMATIC_DEMO_ARG_PREFLIGHT,
    ARAWMATIC_DEMO_ARG_SUN_BAKING,
    ARAWMATIC_DEMO_ARG_HOTSPOT,
    ARAWMATIC_DEMO_ARG_AERATION,
    ARAWMATIC_DEMO_ARG_COMPLETE,
    ARAWMATIC_DEMO_ARG_COOLDOWN,
    ARAWMATIC_DEMO_ARG_FAULT,
    ARAWMATIC_DEMO_ARG_RECOVERY,
    ARAWMATIC_DEMO_ARG_OFFLINE
} arawmatic_demo_arg_t;

typedef enum {
    ARAWMATIC_MODE_IDLE = 0,
    ARAWMATIC_MODE_PREFLIGHT,
    ARAWMATIC_MODE_SUN_BAKING,
    ARAWMATIC_MODE_CLOUD_REST,
    ARAWMATIC_MODE_AERATION,
    ARAWMATIC_MODE_COMPLETE,
    ARAWMATIC_MODE_FAULT,
    ARAWMATIC_MODE_MANUAL_COOLDOWN,
    ARAWMATIC_MODE_RECOVERY
} arawmatic_mode_t;

typedef enum {
    ARAWMATIC_FAULT_NONE       = 0,
    ARAWMATIC_FAULT_UART_LINK  = (1U << 0),
    ARAWMATIC_FAULT_SHT45      = (1U << 1),
    ARAWMATIC_FAULT_BME680     = (1U << 2),
    ARAWMATIC_FAULT_MLX90640   = (1U << 3),
    ARAWMATIC_FAULT_OVERTEMP   = (1U << 4),
    ARAWMATIC_FAULT_ACTUATOR   = (1U << 5)
} arawmatic_fault_flags_t;

typedef enum {
    ARAWMATIC_ACT_NONE   = 0,
    ARAWMATIC_ACT_UV     = (1U << 0),
    ARAWMATIC_ACT_HEATER = (1U << 1),
    ARAWMATIC_ACT_FAN    = (1U << 2)
} arawmatic_actuator_bits_t;

typedef enum {
    ARAWMATIC_CMD_NONE = 0,
    ARAWMATIC_CMD_START_BATCH,
    ARAWMATIC_CMD_STOP_BATCH,
    ARAWMATIC_CMD_RETRY_CHECK,
    ARAWMATIC_CMD_RESUME_BATCH,
    ARAWMATIC_CMD_DISCARD_BATCH,
    ARAWMATIC_CMD_DEMO_EVENT
} arawmatic_cmd_type_t;

typedef enum {
    ARAWMATIC_MSG_TELEMETRY = 0x01,
    ARAWMATIC_MSG_THERMAL   = 0x02,
    ARAWMATIC_MSG_COMMAND   = 0x10,
    ARAWMATIC_MSG_ACK       = 0x11
} arawmatic_msg_type_t;

typedef struct __attribute__((packed)) {
    uint8_t  sync0;
    uint8_t  sync1;
    uint8_t  version;
    uint8_t  msg_type;
    uint16_t payload_len;
    uint16_t seq;
} arawmatic_frame_hdr_t;

typedef struct __attribute__((packed)) {
    uint8_t  mode;             /* arawmatic_mode_t */
    uint8_t  actuator_bits;    /* arawmatic_actuator_bits_t */
    uint16_t fault_flags;      /* arawmatic_fault_flags_t */
    uint16_t batch_id;
    uint16_t resting_cycles;
    uint32_t elapsed_sec;
    uint32_t remaining_sec;
    float    temp_c;
    float    humidity_rh;
    float    gas_res_ohm;
    float    moisture_pct;
    float    thermal_min_c;
    float    thermal_avg_c;
    float    thermal_max_c;
} arawmatic_telemetry_t;

typedef struct __attribute__((packed)) {
    uint8_t  cmd_type;         /* arawmatic_cmd_type_t */
    uint8_t  arg0;
    uint16_t arg1;
} arawmatic_cmd_t;

uint16_t arawmatic_crc16(const uint8_t *data, size_t len);

#ifdef __cplusplus
}
#endif

#endif /* ARAWMATIC_PROTO_H */
