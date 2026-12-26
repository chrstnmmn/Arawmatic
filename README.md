# Arawmatic

IoT-Integrated Cacao Drying System — dual-MCU embedded HMI & control firmware, EEZ Studio LVGL 8.4 interface, presentation web app, 3D concept design, hardware datasheets, and research manuscript.

## Repository Structure

| Folder | Description |
| --- | --- |
| [`Firmware/`](Firmware/README.md) | ESP-IDF v5.5.2 dual-MCU workspace (`hmi_esp32s3` for Waveshare `ESP32-S3-Touch-LCD-7B`, `ctrl_esp32` for `ESP32-WROOM-32`, and `shared/arawmatic_proto`). |
| `EEZ_Studio_UI/` | EEZ Studio LVGL 8.4 project (`arawmatic_ui.eez-project`) and exported C/H UI sources (`1024×600`, RGB565, 14 screens). |
| `arawmatic-presentation/` | Vite + React + TypeScript presentation site (deployed on Vercel). |
| `Concept Design/` | 3D concept renders and CAD visuals for the dryer enclosure. |
| `Hardware Specs and Datasheet/` | Datasheets, schematics, CAD (`.dwg`/`.stp`), and references for the `ESP32-S3-Touch-LCD-7B` and peripherals. |
| `Manuscript and PPT/` | Final research manuscript and presentation materials. |

## Build & Flash Firmware

See [`Firmware/README.md`](Firmware/README.md) for ESP-IDF v5.5.2 setup, build/flash commands, vacation 3-wire UART bench wiring, and the cloud sync interface boundary.

## Live Presentation

- https://arawmatic-presentation.vercel.app
