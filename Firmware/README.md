# Arawmatic Firmware (ESP-IDF v5.5.2)

Organized dual-MCU firmware workspace for the **Arawmatic IoT-Integrated Cacao Drying System**.

## Folder Layout

```text
Firmware/
├── shared/
│   └── arawmatic_proto/          # Shared UART packet structs, enums, CRC16-CCITT
├── hmi_esp32s3/                  # Master HMI Display (Waveshare ESP32-S3-Touch-LCD-7B)
│   ├── CMakeLists.txt
│   ├── partitions.csv            # 16 MB Flash (12 MB SPIFFS matching UI Diagnostics)
│   ├── sdkconfig.defaults        # QIO flash, OPI PSRAM 80 MHz, LVGL 8.4 (16-bit)
│   ├── components/
│   │   ├── bsp_lcd_7b/           # ST7262 RGB + GT911 touch + CH32V003 expander BSP
│   │   └── ui_eez/               # Zero-copy link to ../EEZ_Studio_UI/arawmatic_ui/src/ui
│   └── main/
│       ├── idf_component.yml     # lvgl/lvgl ~8.4.0, gt911, esp_lvgl_port
│       ├── main.c
│       ├── app_state.[ch]        # Mutex-protected live system state & settings
│       ├── ui_controller.[ch]    # 14-screen navigation & widget bindings
│       ├── ui_thermal.[ch]       # 288x216 PSRAM lv_canvas thermal map renderer
│       ├── ui_history.[ch]       # SPIFFS-backed lv_chart series manager
│       ├── storage_spiffs.[ch]   # 12 MB SPIFFS checkpoints & batch logs
│       ├── wifi_manager.[ch]     # 2.4 GHz scan, connect, forget & MAC readout
│       ├── uart_master.[ch]      # UART master link to ESP32-WROOM-32 (115200 bps)
│       ├── demo_simulator.[ch]   # Built-in mock telemetry & fault injection
│       └── cloud_sync.[ch]       # Transport-agnostic cloud interface (PWA / Blynk)
└── ctrl_esp32/                   # Slave Control Board (ESP32-WROOM-32)
    ├── CMakeLists.txt
    ├── sdkconfig.defaults
    └── main/
        ├── Kconfig.projbuild     # CONFIG_ARAWMATIC_MOCK_SENSORS (default y)
        ├── main.c
        ├── uart_slave.[ch]       # UART slave protocol handler (115200 bps)
        ├── dryer_fsm.[ch]        # Pre-flight, Sun-Baking, Cloud-Rest, Aeration FSM
        ├── sensors_hal.[ch]      # SHT45, BME680, MLX90640 (+ mock mode)
        └── actuators_hal.[ch]    # UV, Heater, Fan relays + 40°C safety interlock
```

> **Zero-copy UI integration:** `hmi_esp32s3/components/ui_eez` compiles directly from
> `../EEZ_Studio_UI/arawmatic_ui/src/ui`. Re-exporting from EEZ Studio immediately updates the firmware build.

## Build Commands (PowerShell — ESP-IDF v5.5.2)

```powershell
# Activate ESP-IDF v5.5.2 environment
# (Note: if system Python is 3.13+, either use the ESP-IDF PowerShell / VS Code terminal
#  or prepend C:\Users\Rosell\.espressif\python_env\idf5.5_py3.11_env\Scripts to PATH.)
. "C:\Users\Rosell\esp\v5.5.2\esp-idf\export.ps1"

# Build & flash Master HMI (ESP32-S3-Touch-LCD-7B)
cd C:\Users\Rosell\Downloads\Arawmatic\Firmware\hmi_esp32s3
idf.py set-target esp32s3
idf.py build
idf.py -p COMx flash monitor

# Build & flash Slave Control Board (ESP32-WROOM-32)
cd C:\Users\Rosell\Downloads\Arawmatic\Firmware\ctrl_esp32
idf.py set-target esp32
idf.py build
idf.py -p COMy flash monitor
```

## Vacation Bench Setup (No Sensors / Heaters)

With only the **ESP32-S3-Touch-LCD-7B** and **ESP32-WROOM-32** on hand:
1. Keep `CONFIG_ARAWMATIC_MOCK_SENSORS=y` (default in `ctrl_esp32/main/Kconfig.projbuild`) so the control board generates realistic temperature, humidity, BME680 gas resistance, moisture, and 32×24 thermal frames.
2. Wire a **3-wire UART link** (`115200 bps`, `3.3V` logic):
   - `S3 TX` (`GPIO43`) ↔ `WROOM-32 RX` (e.g., `GPIO16`)
   - `S3 RX` (`GPIO44`) ↔ `WROOM-32 TX` (e.g., `GPIO17`)
   - `S3 GND` ↔ `WROOM-32 GND`

## Mobile App / Cloud Boundary

`hmi_esp32s3/main/cloud_sync.h` isolates cloud communication behind a minimal API:
- `cloud_sync_init()`
- `cloud_sync_publish_telemetry()`
- `cloud_sync_send_alert()`
- `cloud_sync_poll_command()`

This lets the firmware work identically whether you later connect a **Custom PWA** (WebSocket / REST hosted on Vercel or Cloudflare — works on iOS Home Screen with Web Push) or **Blynk**.
