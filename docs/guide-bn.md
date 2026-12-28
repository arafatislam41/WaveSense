# WaveSense · WiFi CSI Lab

**Md. Arafat Islam** · [WaveSense on GitHub](https://github.com/arafatislam41/WaveSense) · [English](../README.md)

## চালু করার নিয়ম

**WaveSense.html** ডাবল ক্লিক করে Chrome বা Edge-এ খোলো। সিমুলেশন ও রেকর্ডিং চালাতে ইন্টারনেট, ESP32, রাউটারের পাসওয়ার্ড, ক্যামেরা বা আলাদা সফটওয়্যার লাগবে না। অন্য কম্পিউটারে নিতে শুধু ওই HTML ফাইলটি কপি করলেই হবে। নিজের সেভ করা ক্লিপ নিতে আলাদা করে CSV এক্সপোর্ট করো।

ESP32-S3 যুক্ত করতে [Live CSI সেটআপ](live-bn.md) দেখো।

## প্রথমে যা চেষ্টা করতে পারো

1. **Replay lab → Drinking → Play** চাপো। এটা HomeHAR-এর ESP32-C6 দিয়ে আগে রেকর্ড করা আসল ডেটা। **Empty room** আর **Desk work** একই সেটিংসে চালিয়ে দেখো। এই তিনটি ক্লিপের কোনোটিই তোমার ঘরের লাইভ ডেটা নয়।
2. **Motion score** গ্রাফে সবুজ পটভূমি মানে ডিটেক্টর পরিবর্তন পেয়েছে। হলুদ রেখা সীমা দেখায়। নিচের হিটম্যাপে প্রতিটি সারি একটি চ্যানেল। বেগুনি মানে ওই চ্যানেলের মধ্যমানের নিচে, সবুজ মানে উপরে। প্রতিটি ক্লিপের রঙের স্কেল আলাদা।
3. গ্রাফে ক্লিক বা ড্র্যাগ করো। ০.২৫× থেকে ৪× গতিতে চালাও। **Detected intervals** থেকে যেকোনো অংশে যেতে পারবে। **Print report** দিয়ে প্রিন্ট বা ব্রাউজার থেকে PDF সেভ করো।
4. **Interference test** বেছে **Suppress random noise** চালু ও বন্ধ করে F1 তুলনা করো। এখানে বেগুনি দাগ মানে সিমুলেটরে কখন হাঁটা হয়েছে। প্রথম ৮ সেকেন্ড খালি, এরপর ৮–১৭, ২৯–৩৯ ও ৪৭–৫১ সেকেন্ডে হাঁটা আছে। ১৭–২৯ সেকেন্ডে গেইন ওঠানামা করে। ৩৯ সেকেন্ডের পর অতিরিক্ত শব্দ আছে।
5. **Monitor → Room setup → Room loop → Apply** চাপো। ছোট স্ক্রিনে 3D দৃশ্যের নিচে স্লাইডার আইকন খুঁজে নাও। গতি ও শব্দ বদলাও। শব্দের মাত্রা পাল্টালে **Calibrate empty room** দিয়ে ৩ সেকেন্ডের জন্য আবার ক্যালিব্রেট করো।
6. **Record** চাপো। Empty, Standing ও Walking পাল্টে অন্তত ২ সেকেন্ড পর Stop চাপো। ক্লিপটি Replay lab-এ খুলবে। Replay lab ট্যাব চাপলেও চলতি রেকর্ডিং শেষ হবে। ১০ মিনিট হলে নিজেই থামবে।

## কোন ডেটা কোথায় থাকে

- Monitor সিমুলেটেড। প্রথমে ১৫ সেকেন্ডের তৈরি নমুনা থাকে। Event log সর্বশেষ ৫০০ ঘটনা দেখায়। Monitor-এর Export CSV শেষ ১০ মিনিট পর্যন্ত নমুনা দেয়। রিফ্রেশ বা New session করলে এই চলতি সেশন মুছে যায়।
- My clips সর্বোচ্চ ১০টি রেকর্ডিং বা ইমপোর্ট রাখা যায়। একই ব্রাউজার প্রোফাইল ও ফাইল লোকেশনে IndexedDB ব্যবহার করা হয়। ব্রাউজারের ডেটা মুছলে, ইনকগনিটো সেশন শেষ হলে অথবা ফাইল অন্যত্র নিলে ক্লিপ হারাতে পারো। Temporary লেখা থাকলে ট্যাব বন্ধ করার আগেই CSV সেভ করো।
- Replay lab খুললে Monitor থেমে থাকে। Monitor-এ ফিরে এলে আগের Pause অবস্থা বজায় থাকে। Replay lab-এর Export CSV কেবল নির্বাচিত ক্লিপের নমুনা, প্রসেসিং সেটিংস ও পুনর্গণিত ফল সেভ করে।
- দুটি ডিটেক্টরের স্কোর এক নাও হতে পারে। Monitor চলতি সিগন্যালের পরিবর্তন মাপে। Replay lab বাছাই করা রেফারেন্সের তুলনায় পরিবর্তন মাপে। কোনোটির স্কোরই একজন মানুষ উপস্থিত থাকার সম্ভাবনা নয়। স্থির দাঁড়িয়ে থাকলে No motion দেখা স্বাভাবিক।
- 3D মডেল ও তরঙ্গ উদাহরণ হিসেবে আঁকা হয়। বাস্তব হাত-পায়ের ভঙ্গি, পরিচয় বা অবস্থান মাপা হয় না। রেকর্ডিংয়ে শুধু সিগন্যাল রাখা হয়।

## CSV input

**Import CSV** accepts 2 seconds to 10 minutes, up to 24 MiB. Use one link per recording.

- WaveSense exports or a UTF-8 table with time_s and sc_1 through sc_32. Supply uniformly spaced 50 ms samples with finite nonnegative magnitudes. Analysis ignores imported decisions, scores and scene labels.
- HomeHAR-format raw input requires type as the first column, local_timestamp in microseconds, data as the last column, and CSI_DATA rows with 64 signed I/Q pairs in FFT order with DC at bin 32. MAC and channel must be consistent when provided. Use a clean contiguous extract without firmware logs, timestamp resets or changing packet formats. Isolated missing 50 ms windows are interpolated up to 5% of bins. Longer gaps fail validation.
- Other ESP-IDF layouts, RSSI logs, router speed tests and plain WiFi adapters are not supported as CSI input. Use a quiet first three seconds for a custom reference. The supplied empty-room reference is from one specific setup.

## Reproducibility

The embedded real samples are 40-second extracts from HomeHAR. [Dataset source and conversion notes](../data/NOTICE.md) include attribution, CC BY 4.0 terms and excluded packets. The detector is independent of the dataset authors. The dataset activity labels describe entire clips. There are no frame-level motion labels for these extracts. Time flagged is the share of bins above the hysteretic decision boundary. It cannot be interpreted as classification accuracy.

The Monitor model generates 32 synthetic magnitudes at a nominal 20 Hz. It uses temporal variance over 12 frames per channel, a calibrated noise floor, exponential smoothing and five points of hysteresis. A seeded generator makes the simulation repeatable. The route and signal-strength relationship is illustrative. The simulated clock can stop while the tab is hidden.

Replay optionally divides each frame by its mean and scales it to 25. The noise filter subtracts an estimate of uncorrelated noise power from the 12-bin variance using successive differences. Fast changes may also be attenuated. The median reference variation sets a baseline. Threshold decisions use a five-point hysteresis. Heatmap bounds use the 98th percentile of absolute deviations from each channel median.

The interference test computes frame-level precision, recall and F1 using only the simulated time labels. Transitions are included. The filtered and unfiltered scores are compared with the same gain and sensitivity settings. Twelve additional seeded versions are checked by the tests. These scores cannot validate real-world performance.

## Development

Edit files in src and rebuild from the project directory with Node.js 20 or later.

```powershell
node build.cjs
node --test tests/engine.test.cjs tests/analysis.test.cjs
```

Optional browser checks require Chrome and playwright-core 1.56.1 on the Node module path.

```powershell
node tests/browser.cjs
node tests/replay-browser.cjs
```

The bundled data is already prepared. To regenerate it, run `node prepare-data.cjs` with network access or pass a directory containing the three original data1 CSVs. Rebuild the HTML afterward. The dashboard makes no background network requests. Source and license links only open when clicked.

Manrope and IBM Plex Mono are included under the SIL Open Font License. See assets for the license texts.