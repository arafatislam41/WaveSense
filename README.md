# WaveSense

**An offline WiFi CSI lab by [Md. Arafat Islam](https://github.com/arafatislam41)**

[Download WaveSense.html](https://github.com/arafatislam41/WaveSense/releases/download/v1.0.0/WaveSense.html) · [বাংলা নির্দেশিকা](docs/guide-bn.md) · [How the samples were prepared](data/NOTICE.md)

I started WaveSense with a question I wanted to test before getting an ESP32. How much can a change in WiFi signal tell me about movement in a room? I built a simulator to control when someone walks, then added a replay lab to see how the same ideas hold up against recorded signals.

![Normalized channel variation across 40 seconds of empty room, desk work and drinking data](docs/signals.svg)

*These traces use the bundled HomeHAR recordings. They show variation in channel amplitudes. The activity names come from the original recordings.*

## Run it in a minute

Download the HTML file above and open it in Chrome or Edge. If you downloaded the source ZIP, extract it and open **WaveSense.html** in the top folder. The app includes all scripts, fonts and example data. It runs offline without a server, login, camera or ESP32.

**v1.0.0 supports simulation and recorded data.** The 3D figure follows the selected scene. It cannot detect a person in your room or reconstruct body poses. Live ESP32 capture is planned for a future hardware test.

## Three experiments to try

| Question | What to do | What to watch |
| --- | --- | --- |
| Can someone be present without triggering the detector? | In **Monitor**, switch from Walking to Standing. | The model stays on screen as the motion score falls. |
| Does noise look like movement? | Open **Replay lab → Interference test** and toggle **Suppress random noise**. | Compare false positives and missed frames. The purple strip marks the simulated walking intervals. |
| What happens with measured signals? | Replay **Empty room**, **Desk work** and **Drinking** with the same settings. | Compare the heatmap and flagged intervals. Each clip has a recording-level label, so time flagged cannot measure accuracy. |

To create a clip, press **Record** on Monitor, change scenes and press **Stop** after at least two seconds. Replay supports scrubbing, looping, 0.25× to 4× playback, CSV export and printable reports. Each browser profile can keep up to ten clips of ten minutes each. Export a CSV before moving the app or clearing browser data.

## Signal processing

Monitor generates 32 amplitude samples per frame at 20 Hz. The detector reads the amplitudes independently of the scene label. It measures variation over 12 frames, smooths the score and uses separate thresholds for motion starting and ending.

Replay can normalize each frame by its mean, estimate noise from successive differences and compare variation with a quiet reference. Each heatmap row represents one channel relative to its median. The score measures signal variation on a 0–100 scale. It is not a probability.

### Import your own data

Use **Replay lab → Import CSV**. Choose a continuous clip of 2 seconds to 10 minutes, up to 24 MiB.

- **Amplitudes** require `time_s` in 0.05-second increments and columns `sc_1` through `sc_32`. Scores are recomputed.
- **HomeHAR-style I/Q** requires `CSI_DATA` packets, microsecond `local_timestamp` and a final `data` column with 64 signed I/Q pairs in the expected order. See the [format notes](docs/guide-bn.md#csv-input) for details.

Use data from a single link. A quiet first three seconds helps when using the start of a clip as the baseline. Other ESP-IDF packet layouts need conversion. Router ping times and RSSI logs do not contain these channel measurements.

## Build and verify

Node.js 20 or newer is sufficient for the offline build and unit tests. Run from the repository root.

```sh
node build.cjs
node docs/plot.cjs
node --test tests/engine.test.cjs tests/analysis.test.cjs
```

For optional end-to-end checks, install Google Chrome and run the following in the project folder.

```sh
npm install --no-save --package-lock=false playwright-core@1.56.1
node tests/browser.cjs
node tests/replay-browser.cjs
```

The build uses the checked-in sample data. Only the optional `node prepare-data.cjs` regeneration step fetches the pinned source recordings. Run the build and chart commands again after regenerating data.

## Project and credits

I maintain WaveSense at [arafatislam41/WaveSense](https://github.com/arafatislam41/WaveSense). My next hardware milestone is to verify the packet layout and sample timing on an ESP32-S3, then compare measurements in an empty room and during controlled walks.

- **Recordings** are three adapted 40-second excerpts from [HomeHAR](https://huggingface.co/datasets/gadgadgad/HomeHAR) by Gad Gad, Iqra Batool, Mostafa M. Fouda, Shikhar Verma and Zubair Md Fadlullah, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [attribution and processing log](data/NOTICE.md).
- **Fonts** are bundled under the SIL Open Font License. See [Manrope](assets/manrope-LICENSE.txt) and [IBM Plex Mono](assets/ibm-plex-mono-LICENSE.txt).