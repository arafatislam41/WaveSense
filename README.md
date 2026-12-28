# WaveSense

**A WiFi motion sensing lab by [Md. Arafat Islam](https://github.com/arafatislam41)**

I built WaveSense to test a question. How much can changes in a WiFi signal tell me about movement in a room? You can simulate a walk, replay measured CSI, or connect an ESP32-S3 over USB and run your own experiment.

**[Download WaveSense.html · v1.1.0-beta.1](https://github.com/arafatislam41/WaveSense/releases/download/v1.1.0-beta.1/WaveSense.html)** · [Beta release](https://github.com/arafatislam41/WaveSense/releases/tag/v1.1.0-beta.1) · [Stable v1.0.0](https://github.com/arafatislam41/WaveSense/releases/tag/v1.0.0)

[বাংলায় ESP32-S3 সেটআপ](docs/live-bn.md) · [সিমুলেশন ও রিপ্লে গাইড](docs/guide-bn.md) · [Firmware and serial protocol](firmware/README.md)

> [!IMPORTANT]
> **Live CSI is a hardware beta.** The firmware compiles and the browser tests pass with a simulated USB device. I still need to verify flashing, WiFi reconnection, packet rates and motion detection on a physical ESP32-S3. Fans and other moving objects can also change the signal. The 3D figure is a simulation. WaveSense cannot identify people or recover their pose.

## Start with one file

Download **WaveSense.html** above and open it in desktop Chrome or Edge. The app, sample recordings, firmware and USB flasher are bundled together. No server or IDE is needed. If you download the ZIP, extract it before opening the HTML.

| Mode | What you need | What to try |
| --- | --- | --- |
| Monitor | Browser only | Switch between walking, standing and an empty room in the 3D simulation. |
| Replay lab | Browser only | Inspect three recorded ESP32-C6 clips or import your own CSV. |
| Live CSI · beta | ESP32-S3, USB data cable and a 2.4 GHz router | Flash the board, calibrate in a quiet room and watch the live signal change. |

![Normalized channel variation across 40 seconds of empty room, desk work and drinking data](docs/signals.svg)

*These traces come from the included [HomeHAR recordings](data/NOTICE.md). The labels describe each recording as a whole.*

## Connect an ESP32-S3

Use a development board with **at least 4 MB of quad SPI flash**, such as an ESP32-S3-DevKitC-1 N16R8. Check the flash type before proceeding. Octal flash is unsupported. Your PC can stay on Ethernet.

1. **Back up the board.** Flashing replaces its bootloader, partition table and application. Close any serial monitor and connect a USB data cable to the UART port.
2. **Install once.** Select **Monitor → Live CSI → Flash ESP32-S3** and choose the board’s serial port. Keep it connected until verification finishes. If it does not reconnect, tap RESET and choose **Connect USB**.
3. **Join your network.** Enter your 2.4 GHz SSID and password in Live CSI, then select **Save on board**. On later visits, use **Connect USB**.
4. **Calibrate.** Keep the board and router fixed. Select **Calibrate** and keep the room still for at least five seconds. Wait for calibration to finish, then walk between the board and router.
5. **Save the result.** Select **Export CSV** before closing Live CSI. Open **Replay lab → Import CSV** to inspect the recording.

Use a trusted board and obtain consent from anyone in the test area. WiFi credentials travel over USB and are stored unencrypted in the board’s NVS. **Forget WiFi** removes the saved network entry. Disconnect power to stop sensing and local gateway pings.

## Three experiments to try

| Question | What to do | What to watch |
| --- | --- | --- |
| Can someone be present without triggering the detector? | In **Monitor**, switch from Walking to Standing. | The model stays on screen as the motion score falls. |
| Does noise look like movement? | Open **Replay lab → Interference test** and toggle **Suppress random noise**. | Compare false positives and missed frames. The purple strip marks the simulated walking intervals. |
| What happens with measured signals? | Replay **Empty room**, **Desk work** and **Drinking** with the same settings. | Compare the heatmap and flagged intervals. Each clip has a recording-level label, so time flagged cannot measure accuracy. |

To create a clip, press **Record** on Monitor, change scenes and press **Stop** after at least two seconds. Replay supports scrubbing, looping, 0.25× to 4× playback, CSV export and printable reports. Each browser profile can keep up to ten clips of ten minutes each. Export a CSV before moving the app or clearing browser data.

## Signal processing

Monitor generates 32 amplitude samples per frame at 20 Hz. The detector reads the amplitudes independently of the scene label. It measures variation over 12 frames, smooths the score and uses separate thresholds for motion starting and ending.

Replay can normalize each frame by its mean, estimate noise from successive differences and compare variation with a quiet reference. Each heatmap row represents one channel relative to its median. The 0–100 replay score measures signal variation.

### Import your own data

Use **Replay lab → Import CSV**. Choose a continuous clip of 2 seconds to 10 minutes, up to 24 MiB.

- **Amplitudes** require `time_s` in 0.05-second increments and columns `sc_1` through `sc_32`. Scores are recomputed.
- **HomeHAR-style I/Q** requires `CSI_DATA` packets, microsecond `local_timestamp` and a final `data` column with 64 signed I/Q pairs in the expected order. See the [format notes](docs/guide-bn.md#csv-input) for details.

Use data from a single link. A quiet first three seconds helps when using the start of a clip as the baseline. Other ESP-IDF packet layouts need conversion. Router ping times and RSSI logs do not contain these channel measurements.

Live CSI averages the magnitudes of 32 subcarriers in 50 ms windows. The ESP32-S3 pings the local gateway to elicit WiFi packets. The dashboard compares changes in the normalized signal against a quiet baseline. Gaps split recorded clips. Replay uses a different scoring method, so its scores can differ from the live readout.

## Build and verify

Node.js 20 or newer is sufficient for the offline build and unit tests. Run from the repository root.

```sh
node build.cjs
node docs/plot.cjs
node --test tests/engine.test.cjs tests/analysis.test.cjs tests/s3.test.cjs
```

For optional end-to-end checks, install Google Chrome and run the following in the project folder.

```sh
npm install --no-save --package-lock=false playwright-core@1.56.1
node tests/browser.cjs
node tests/replay-browser.cjs
node tests/live-browser.cjs
```

The build uses the checked-in sample data. The optional `node prepare-data.cjs` step fetches the pinned source recordings. Rebuilding the firmware separately requires the SDK archives. Run the build and chart commands again after regenerating data.

## Project and credits

I maintain WaveSense at [arafatislam41/WaveSense](https://github.com/arafatislam41/WaveSense). My next hardware milestone is to verify the packet layout and sample timing on an ESP32-S3, then compare measurements in an empty room and during controlled walks.

- **Recordings** are three adapted 40-second excerpts from [HomeHAR](https://huggingface.co/datasets/gadgadgad/HomeHAR) by Gad Gad, Iqra Batool, Mostafa M. Fouda, Shikhar Verma and Zubair Md Fadlullah, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [attribution and processing log](data/NOTICE.md).
- **Fonts** are bundled under the SIL Open Font License. See [Manrope](assets/manrope-LICENSE.txt) and [IBM Plex Mono](assets/ibm-plex-mono-LICENSE.txt).
