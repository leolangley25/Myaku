# Myaku Night Band — Blueprint v0.2

A wrist device, built from scratch, that logs one night at a time and hands it to Myaku.
It is a research instrument, not a product. Its purpose is to give the **Life channel**
signals that do not depend on the athlete remembering to log, and to show the electrical,
mechanical, firmware, and signal-processing work along the way.

## Research Question

**Can signals measured overnight, without the athlete doing anything, track and eventually
fill in the Life channel?**

Each Life part gets its own question, because a sensor can plausibly reach some of them and
not others:

| Life Part | Candidate Night Signals | Plausibility |
|---|---|---|
| Arousal (the check-in's calm to keyed-up axis) | Skin conductance while falling asleep and in wake periods, heart rate, restlessness | Highest |
| Felt sleep quality | Wake periods, restlessness, skin conductance, light after lights-out | High |
| Recovery | Overnight HRV and heart rate | Medium |
| Mood | Skin conductance, skin temperature, daily light | Low to medium |
| Load | Skin conductance and HRV the night after a heavy day | Low to medium |
| Say over the week | None | Not sensible: control is an appraisal, not a body state |

Two directions are tested: the night **after** a day (does the night carry the day?) and the
night **before** a day (does the night predict how the day will feel?).

## What Automating Life Means Here

1. **Context.** Measured signals shown beside the felt ones under Life · Measured, each against
   the athlete's own normal. Automates nothing yet, but every later step needs it.
2. **Prompts.** An unusual night triggers a short check-in at the right moment. This automates
   when the athlete is asked.
3. **Filling gaps.** On a day with no check-in, a personal model estimates the Life parts it has
   earned the right to estimate, clearly marked as estimated. This automates what is recorded.
4. **Not replacing check-ins.** Say over the week, and the meaning of a hard day, stay with the
   athlete. Filling gaps keeps the Life channel going on missed days; it never speaks for the
   athlete on days they answered.

The research target is step 3, and the honest test is a hard one. An estimate has to beat the
**athlete's own usual** (and yesterday's answer), because "same as normal" is already a good
guess for most days. Models are trained on earlier weeks and tested on later ones, never mixed,
so the result is what would have happened in real use.

## Device Checks (A Quality Step, Not The Question)

Before any of this, each sensor has to be shown to work:

- **Heart rate and HRV:** compared with the Fitbit Air worn on the other wrist. This is the one
  signal with a ready-made reference, so it is the first proof that the device, firmware, and
  processing are sound.
- **Skin conductance:** there is no reference wearable for it, so it is checked against known
  physiology: a deep breath, a sudden noise, or a cold hand should produce a response within
  one to three seconds. The finger jack compares wrist and finger on the same nights.
- **Temperature and light:** checked against a thermometer and a phone's light meter.

## Design Decisions

| Decision | Choice | Why |
|---|---|---|
| When it records | Overnight only | Training sweat and movement ruin skin conductance by day. Nights are still and cool, and wearing it to bed is a habit, not a task. |
| What it stores | Raw signals on a microSD card | Raw data can be reprocessed when the analysis improves. On-device summaries cannot. |
| Where processing happens | On the laptop, after upload | Faster to iterate in Python or Node than in firmware. The device only has to sample and save. |
| How data reaches Myaku | Wi-Fi upload each morning | Safari on the iPhone has no Bluetooth access, so the device talks to the laptop server directly. |
| How nights line up with sleep | Clock synced over Wi-Fi, Fitbit sleep stages as the timeline | Skin conductance means different things in deep sleep and while awake, so it has to be read by stage. |

## Architecture

```mermaid
flowchart LR
  subgraph Band["Night Band (wrist)"]
    PPG["PPG sensor<br/>heart rate, HRV"] --> MCU
    EDA["Skin conductance<br/>+ 16-bit ADC"] --> MCU
    TMP["Skin temperature"] --> MCU
    LUX["Light sensor"] --> MCU
    IMU["Motion sensor"] --> MCU
    MCU["XIAO ESP32-S3"] --> SD[("microSD<br/>raw night file")]
  end
  MCU -- "Wi-Fi, each morning" --> API["Myaku server<br/>POST /api/device/night"]
  FIT["Fitbit Air<br/>via Google Health"] --> API
  API --> PROC["Processing<br/>beats, HRV, SCRs, stages"]
  PROC --> LIFE["Myaku<br/>Life · Measured"]
```

## Bill Of Materials (Version 1)

| Part | Role | Interface | Approx. Cost |
|---|---|---|---|
| Seeed XIAO ESP32-S3 | Microcontroller, Wi-Fi, LiPo charging | — | $8 |
| MAX30102 breakout | PPG (red and infrared) for heart rate and HRV | I2C `0x57` | $6 |
| Grove GSR sensor | Skin conductance front end | Analog out | $8 |
| ADS1115 breakout | 16-bit ADC for the skin conductance signal | I2C `0x49` (ADDR to VDD) | $5 |
| TMP117 breakout | Skin temperature, ±0.1 °C | I2C `0x48` | $10 |
| VEML7700 breakout | Ambient light in lux | I2C `0x10` | $5 |
| LSM6DS3TR-C breakout | Motion, for artifacts and sleep and wake | I2C `0x6A` | $8 |
| microSD breakout + 8 GB card | Raw night storage | SPI | $8 |
| 400–500 mAh LiPo with protection | Power for one night with margin | XIAO battery pads | $8 |
| Stainless snap electrodes, wire, switched 3.5 mm TRS jack | Wrist electrodes, plus finger electrodes when plugged in | — | $8 |
| Elastic strap, hook-and-loop, 3D printed case | Wearing it | — | $5 + print |

**About $80.** Tools assumed: soldering iron, multimeter, and access to a 3D printer (a
school makerspace is enough).

Upgrades for later versions:
- **MAX30101** adds a green LED, which reads better at the wrist than red and infrared.
- **MAX86150** adds a single-lead ECG for spot-checking the optical beats.
- **A custom constant-voltage skin conductance circuit** (about 0.5 V across the skin,
  measuring the current) replaces the Grove module once version 1 shows the idea is worth it.

## I2C Address Map

| Address | Device |
|---|---|
| `0x10` | VEML7700 |
| `0x48` | TMP117 (ADD0 to GND) |
| `0x49` | ADS1115 (**ADDR to VDD** — its default `0x48` collides with the TMP117) |
| `0x57` | MAX30102 |
| `0x6A` | LSM6DS3TR-C (SDO to GND) |

## Wiring (XIAO ESP32-S3)

| XIAO Pin | GPIO | Connects To |
|---|---|---|
| D4 | 5 | I2C SDA (all I2C breakouts) |
| D5 | 6 | I2C SCL (all I2C breakouts) |
| D8 | 7 | microSD SCK |
| D9 | 8 | microSD MISO |
| D10 | 9 | microSD MOSI |
| D2 | 3 | microSD CS |
| D1 | 2 | MAX30102 INT (FIFO almost full) |
| D0 | 1 | Button (start night, end night) |
| 3V3, GND | — | Power to every breakout |
| BAT+, BAT− pads | — | LiPo |

The Grove GSR's analog output goes to **ADS1115 A0**, not to the XIAO's own ADC, which is
too coarse for the small overnight responses.

## Sampling And Storage

| Signal | Rate | Per Night (8 h) |
|---|---|---|
| PPG, infrared channel | 100 Hz, 18-bit | ~11.5 MB |
| Skin conductance | 8 Hz, 16-bit | ~0.5 MB |
| Motion, 3 axes | 25 Hz, 16-bit | ~4.1 MB |
| Skin temperature | Every 30 s | <0.1 MB |
| Light | Every 30 s | <0.1 MB |

About 16 MB a night, written as one binary file per night with a header (device ID,
firmware version, start time, sample rates). An 8 GB card holds years. 100 Hz gives 10 ms
beat timing, refined by interpolating each peak.

Power, as a first guess to be measured: about 20–25 mA average with Wi-Fi off overnight,
so about 200 mAh a night. A 400–500 mAh cell leaves room for the morning upload.

## Firmware

```
IDLE ──button / bedtime──▶ SYNC (Wi-Fi on, NTP time, Wi-Fi off)
                              │
                              ▼
                           LOGGING (sensors on, FIFO → SD in blocks)
                              │  button / wake time / band removed
                              ▼
                           UPLOAD (Wi-Fi on, POST night file, mark sent)
                              │
                              ▼
                           IDLE (charge)
```

- The PPG's FIFO fills at its own pace and is read in bursts on its interrupt, so beats
  are never dropped while the SD card is busy.
- Writes go to the card in 4 KB blocks to save power and wear.
- A night that fails to upload stays on the card and is retried the next morning.
- The device authenticates with a **device token** created in Data Sources, stored hashed on
  the server and revocable, because it has no browser session.

## Processing (On The Laptop)

1. **Beats:** band-pass the PPG, find each peak, refine it, and reject beats near motion
   or with impossible intervals.
2. **HRV:** RMSSD in five-minute windows, kept only when still. A nightly value is taken
   over the Fitbit's deep-sleep windows, so both devices are compared on the same stretch.
3. **Skin conductance:** low-pass, split into the slow level and the quick responses, and
   count responses per stage: falling asleep, awake periods, light, deep, REM.
4. **Temperature, light, motion:** nightly mean skin temperature, minutes of light after
   lights-out, and restless minutes.
5. **Into Myaku:** one row per night of these features, shown under **Life · Measured**,
   each against the athlete's own normal, and counted toward nothing until it earns its place.

## Mechanical Design

- **Case:** a top shell for the board, battery, and card, and a bottom plate against the
  skin. Designed in Onshape or Fusion, printed in PLA for fit, then PETG.
- **PPG window:** an opening in the bottom plate with a foam gasket around the sensor, so
  room light and LED light cannot leak around it. The sensor sits slightly proud of the plate
  for steady skin contact.
- **Temperature sensor:** its own pocket with a thermal pad to the skin, away from the battery
  and board, which warm up.
- **Electrodes:** two stainless snaps on the palm side of the strap, 2–3 cm apart, with a little
  foam behind them for even pressure.
- **Finger option:** a switched 3.5 mm jack. Plugging in finger leads disconnects the wrist
  electrodes, so wrist and finger readings can be compared on the same nights.
- **Strap:** elastic with hook-and-loop, so the fit is the same every night.

## Safety

- **Never wear it while it is plugged in to charge.** Battery power only while on the body.
- Use a protected LiPo cell, and do not charge it unattended or under a pillow.
- Skin conductance passes a tiny current through the skin. Keep the excitation voltage low,
  as the Grove module and standard designs do.
- Stop if the electrodes irritate the skin.
- This is a research instrument for its builder, not a medical device.
- Data from anyone other than the builder needs a faculty mentor and ethics approval first.

## Milestones

| Milestone | What Gets Built | Done When |
|---|---|---|
| M0 · Bench | Each sensor on a breadboard | Every device answers at its address and gives sensible readings |
| M1 · Desk Logger | All sensors logging to the card on battery | Eight hours logged, and the file parses on the laptop |
| M2 · Wearable v1 | Perfboard, printed case, strap | Three nights slept in it without it waking you |
| M3 · Device Checks | Two weeks of nights beside the Fitbit, plus skin conductance bench tests | HRV agreement reported, and responses seen where physiology says they should be |
| M4 · Life · Measured | Device token, upload route, nightly features shown beside check-ins | A night appears next to that day's check-in |
| M5 · Prompts | A check-in prompt after an unusual night | Prompted check-ins logged, and whether they were answered |
| M6 · Filling Gaps | A personal model per Life part, trained on earlier weeks, tested on later ones | Each part reported as beating, or not beating, the athlete's own usual |

M6 needs a season, not a month: about 85 nights to see a modest link (a correlation near 0.3),
and only strong links show up in 30. The predictions for M6 are written down before it starts.

## Open Decisions

- **Board:** XIAO ESP32-S3 (Wi-Fi, recommended) or XIAO nRF52840 Sense (motion sensor built in,
  longer battery life, but Bluetooth only, which the iPhone web app cannot use).
- **PPG sensor:** MAX30102 to start, or MAX30101 for the green LED from day one.
- **Raw versus summaries:** raw is the plan; revisit if battery life falls short.
