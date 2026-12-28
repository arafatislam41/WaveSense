# WaveSense S3 · hardware beta

The current offline HTML includes all three images, SHA-256 digests and a browser serial flasher. Start with [the Bengali guide](../docs/live-bn.md). This build targets a standard ESP32-S3 development board with quad flash, 4 MB or larger, DIO at 80 MHz and no PSRAM requirement. A DevKitC-1 with N16R8 is the intended test board. Flash type must be checked by the user. The UI checks detected chip ID, security flags and capacity. It does not identify the physical board model or verify flash wiring.

## Validation scope

The images passed Espressif image inspection. Chrome tests simulate the serial device, ROM and flash responses. They exercise the bundled compressor and compare decompressed writes with the images. A real boot, RF input, USB reset behavior, WiFi persistence, effective packet rate and accuracy remain unverified. Do not use as a safety or security alarm.

The supplied images use the following offsets. Flashing replaces the existing partition map and firmware. Only use a dedicated board after backing up its data. A full-chip erase is never requested.

| Offset | Image or region |
| --- | --- |
| 0x0000 | bin/bootloader.bin |
| 0x8000 | bin/partitions.bin |
| 0x9000 | NVS, 24 KiB, left in place |
| 0xf000 | PHY, 4 KiB |
| 0x10000 | bin/sensor.bin in a 3 MiB factory partition |

## Host and device

UART0 at 115200 8N1 is the primary path. Native USB Serial/JTAG is also enabled where the board routes it. Only use one connection. No external network services are required. The station uses the associated AP as its source and sends ICMP requests to its local gateway, targeting one per 20 ms, following the [Espressif router example](https://github.com/espressif/esp-csi/tree/master/examples/get-started/csi_recv_router). Power off to stop. A quiet or rate-limited router can produce fewer frames.

The WiFi callback selects 20 MHz LLTF pairs for bins −20 through −5 and +5 through +20. It sends bounded samples through a queue. The output is averaged magnitude, in nominal 50 ms windows. Empty windows have no output. The detector tracks smoothed RMS changes after normalization by mean amplitude. The quiet baseline uses the 95th percentile over at least five seconds and 60 changes. Sustained variation triggers detection with hysteresis. Fans and other objects can trigger it. The score is neither a probability nor a measurement of body position. A capture gap splits CSV clips. The CSV stores the nominal 20 Hz time axis and actual device_ms timestamps.

Each line ends in LF. The UI waits for a matching version before enabling credential entry. The device sends a heartbeat every second. All numbers in frames are base ten.

- WS1,S,ESP32-S3,1.1.0-beta.1,NEED_WIFI or another state
- WS1,F,sequence,device_ms,mean_rssi,packet_count followed by 32 comma-separated magnitudes scaled by 100
- WS1,WIFI,ssid_hex,password_hex with lowercase UTF-8 hex, 1–32 and 8–63 bytes respectively
- WS1,FORGET removes the saved network entry

The handshake is a format check. It cannot authenticate hardware. Only connect your own trusted board. Hex encoding provides no confidentiality. After the station gets an IP, credentials are stored in unencrypted NVS. Forgetting a network does not securely wipe old flash pages. Credentials are excluded from telemetry and exports.

## Rebuild

Normal HTML rebuilds only need Node and the files already in this repository. The following optional Windows x64 workflow reproduces the bundled image layout from the pinned ESP32 Arduino package archives. Use a clean short temporary directory on a trusted machine. The tool downloads missing SDK archives over HTTPS and checks their SHA-256 before extraction. Delete stale extracted SDK directories yourself before reusing the cache for another version.

~~~powershell
npm install --no-save --package-lock=false adm-zip@0.6.1
node tools/build-firmware.cjs
node build.cjs
node --test tests/s3.test.cjs
~~~

The C entry point uses ESP-IDF directly. The Windows build uses the Arduino ESP32 3.3.13 package's precompiled ESP-IDF v5.5.6-436-ga45de8ccca1 libraries, GCC 14.4.0 and esptool 5.3.1. SDK metadata may show arduino-lib-builder. The WS1 heartbeat and manifest identify the application. Download URLs and checksums are in tools/sdk.json. The build omits Arduino setup, loop and wrapper link flags. The Windows tools are build dependencies only.

A conventional ESP-IDF 5.5 project is included under WaveSenseS3 for development. Run **idf.py set-target esp32s3** then **idf.py build** from that directory with an activated IDF environment. That independent build path has not been run here. Use its own flash arguments and matching partition table if using that output.

## Third-party components

- [ESP-IDF](https://github.com/espressif/esp-idf) and the Espressif WiFi libraries are distributed under their respective upstream licenses. The Apache 2.0 text is included in vendor. SDK binary components can have separate terms.
- [@espressif/esptool-js](https://github.com/espressif/esptool-js) 0.8.3, Apache 2.0. Its published bundle.js is converted to an offline IIFE named WaveFlash via esbuild 0.28.2 transformSync with minification and an ES2022 target. The Espressif loader, esp-flasher-stub 1.5.0, pako 2.2.0 and atob-lite 2.0.0 license texts are included in vendor and the HTML.
