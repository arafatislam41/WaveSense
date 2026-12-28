# HomeHAR excerpts

Home HAR — WiFi CSI Human Activity Recognition (Home Environment), published by gadgadgad. The dataset card credits the accompanying research to Gad Gad, Iqra Batool, Mostafa M. Fouda, Shikhar Verma and Zubair Md Fadlullah.

- Dataset and original files at [Hugging Face](https://huggingface.co/datasets/gadgadgad/HomeHAR/tree/a3de82d9ba251c7113c8c48d308c043d399ecaf6/data1)
- Reused and adapted under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
- Source revision a3de82d9ba251c7113c8c48d308c043d399ecaf6.
- Original labels are session activity descriptions. They are not frame-by-frame annotations or predictions by WaveSense.

| File in data1 | Accepted packets | Corrupt rows removed | Missing 50 ms bins filled |
| --- | ---: | ---: | ---: |
| empty.csv | 7690 | 1 | 1 |
| work.csv | 7732 | 0 | 0 |
| drink.csv | 8311 | 1 | 0 |

WaveSense takes the first 40 seconds of each session relative to its first packet timestamp. The preprocessing script removes truncated watchdog messages, computes magnitudes from I/Q pairs at zero-based positions 8–23 and 33–48, averages inside 50 ms windows, fills an isolated missing bin by averaging its two neighbours and rounds to three decimal places. No MAC addresses or original timestamps are retained. The resulting 32-channel 20 Hz data is a project-specific adaptation. It differs from the paper's training pipeline.

The code, settings and detector results in WaveSense are independent of the dataset authors. Keep attribution with redistributed data and derived CSV exports.