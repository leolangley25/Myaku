const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("stream");
const { parseAppleHealth, nightOf, wallClock } = require("../server/integrations/apple-health");
const whoop = require("../server/integrations/whoop");
const google = require("../server/integrations/google-health");
const { mergeByDate, plausible } = require("../server/integrations/oauth");

test("Apple Health: a night split across midnight is one night, and sources are not double counted", async () => {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<HealthData>",
    ' <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" startDate="2026-09-02 10:00:00 -0500" endDate="2026-09-02 10:05:00 -0500" value="300"/>',
    ' <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" sourceName="Watch" startDate="2026-09-02 06:00:00 -0500" endDate="2026-09-02 06:01:00 -0500" value="40"/>',
    ' <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" sourceName="Watch" startDate="2026-09-02 13:00:00 -0500" endDate="2026-09-02 13:01:00 -0500" value="60"/>',
    ' <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" sourceName="Watch" startDate="2026-09-02 20:00:00 -0500" endDate="2026-09-02 20:01:00 -0500" value="50"/>',
    ' <Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Watch" startDate="2026-09-02 00:00:00 -0500" endDate="2026-09-02 23:59:00 -0500" value="52"/>',
    ' <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="iPhone" startDate="2026-09-01 23:00:00 -0500" endDate="2026-09-02 07:00:00 -0500" value="HKCategoryValueSleepAnalysisInBed"/>',
    ' <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-09-01 23:20:00 -0500" endDate="2026-09-01 23:55:00 -0500" value="HKCategoryValueSleepAnalysisAsleepCore"/>',
    ' <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-09-02 00:00:00 -0500" endDate="2026-09-02 06:40:00 -0500" value="HKCategoryValueSleepAnalysisAsleepDeep"/>',
    ' <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-09-01 23:55:00 -0500" endDate="2026-09-02 00:00:00 -0500" value="HKCategoryValueSleepAnalysisAwake"/>',
    "</HealthData>",
  ].join("\n");

  const { records, rows } = await parseAppleHealth(Readable.from([xml]));
  assert.equal(records, 8);
  assert.equal(rows.length, 1);
  const r = rows[0];
  assert.equal(r.date, "2026-09-02");
  assert.equal(r.hrv, 50);
  assert.equal(r.rhr, 52);
  assert.equal(r.sleepMinutes, 435);
  // Asleep over the watch's own sleep period (23:20 to 06:40), not over the phone's
  // bedtime record, which is a different device keeping a different clock.
  assert.ok(Math.abs(r.sleepEfficiency - (435 / 440) * 100) < 1e-9);
  // The night runs from the first asleep segment to the last, on the wall clock.
  assert.equal(r.sleepStart, "2026-09-01 23:20");
  assert.equal(r.sleepEnd, "2026-09-02 06:40");
});

const sleepRecord = (source, start, end, value) =>
  ` <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="${source}" sourceVersion="10.0" creationDate="${end}" startDate="${start}" endDate="${end}" value="HKCategoryValueSleepAnalysis${value}"/>`;

test("Apple Health: overlapping records count once, naps stay off the night, and HRV with children is read", async () => {
  const xml = [
    "<HealthData>",
    // A third-party app writes one whole-night record and stages over the top of it.
    sleepRecord("AutoSleep", "2026-09-03 23:00:00 -0700", "2026-09-04 07:00:00 -0700", "InBed"),
    sleepRecord("AutoSleep", "2026-09-03 23:30:00 -0700", "2026-09-04 06:30:00 -0700", "AsleepUnspecified"),
    sleepRecord("AutoSleep", "2026-09-04 01:00:00 -0700", "2026-09-04 02:00:00 -0700", "AsleepDeep"),
    // An afternoon nap the same day, which is not part of the night.
    sleepRecord("AutoSleep", "2026-09-04 15:00:00 -0700", "2026-09-04 15:50:00 -0700", "AsleepUnspecified"),
    // Heart rate variability carries child elements over several lines.
    ' <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" sourceName="Watch" unit="ms" creationDate="2026-09-04 07:01:00 -0700" startDate="2026-09-04 06:55:00 -0700" endDate="2026-09-04 07:00:00 -0700" value="48.25">',
    "  <MetadataEntry key=\"HKAlgorithmVersion\" value=\"2\"/>",
    "  <HeartRateVariabilityMetadataList>",
    '   <InstantaneousBeatsPerMinute bpm="58" time="6:55:01.11 AM"/>',
    '   <InstantaneousBeatsPerMinute bpm="61" time="6:55:02.07 AM"/>',
    "  </HeartRateVariabilityMetadataList>",
    " </Record>",
    "</HealthData>",
  ].join("\n");
  const { rows } = await parseAppleHealth(Readable.from([xml]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, "2026-09-04");
  assert.equal(rows[0].sleepMinutes, 420, "the deep stage inside the whole-night record is not added twice");
  assert.ok(Math.abs(rows[0].sleepEfficiency - (420 / 480) * 100) < 1e-9, "in bed comes from the same app");
  assert.equal(rows[0].hrv, 48.25);
});

test("Apple Health: a night from an iPhone alone, with no watch, still counts", async () => {
  const xml = [
    "<HealthData>",
    sleepRecord("iPhone", "2026-09-05 23:10:00 -0400", "2026-09-06 06:50:00 -0400", "AsleepUnspecified"),
    "</HealthData>",
  ].join("\n");
  const { rows } = await parseAppleHealth(Readable.from([xml]));
  assert.equal(rows[0].sleepMinutes, 460);
  assert.equal(rows[0].sleepEfficiency, undefined, "one record with nothing around it says nothing about efficiency");
  assert.equal(rows[0].hrv, undefined);
});

test("Apple Health: timestamps keep the wall clock, and late segments join the next morning", () => {
  const w = wallClock("2026-09-01 23:40:00 -0500");
  assert.equal(w.date, "2026-09-01");
  assert.equal(nightOf(w.wall), "2026-09-02");
  assert.equal(nightOf(wallClock("2026-09-02 06:30:00 -0500").wall), "2026-09-02");
  assert.equal(wallClock("not a date"), null);
});

test("Whoop: naps and unscored sleeps are excluded, and recovery joins its sleep", () => {
  const hour = 3600000;
  const rows = whoop.mapWhoop(
    [
      {
        id: "s1", nap: false, score_state: "SCORED", start: "2026-09-02T04:30:00.000Z", end: "2026-09-02T12:00:00.000Z", timezone_offset: "-05:00",
        score: {
          stage_summary: { total_light_sleep_time_milli: 4 * hour, total_slow_wave_sleep_time_milli: 1.5 * hour, total_rem_sleep_time_milli: 1.5 * hour },
          sleep_efficiency_percentage: 91,
        },
      },
      { id: "nap", nap: true, score_state: "SCORED", end: "2026-09-02T19:00:00.000Z", timezone_offset: "-05:00", score: { stage_summary: { total_light_sleep_time_milli: 9 * hour } } },
      { id: "pending", score_state: "PENDING_SCORE", end: "2026-09-03T12:00:00.000Z" },
    ],
    [{ sleep_id: "s1", score_state: "SCORED", created_at: "2026-09-02T12:30:00.000Z", score: { hrv_rmssd_milli: 72.5, resting_heart_rate: 50 } }]
  );
  assert.deepEqual(rows, [{
    date: "2026-09-02", sleepMinutes: 420, sleepEfficiency: 91, hrv: 72.5, rhr: 50,
    sleepStart: "2026-09-01 23:30", sleepEnd: "2026-09-02 07:00",
  }]);
});

test("Whoop: the local date uses the offset supplied with each record", () => {
  assert.equal(whoop.localDate("2026-09-02T03:00:00Z", "-05:00"), "2026-09-01");
  assert.equal(whoop.localDate("2026-09-02T03:00:00Z", "+09:00"), "2026-09-02");
  assert.equal(whoop.localDate("garbage", "-05:00"), null);
});

test("Google Health: nested payloads and both date shapes are read, and older days are filtered out", () => {
  const rows = google.mapGoogle(
    {
      sleep: [
        { name: "a", sleep: { interval: { startTime: "2026-09-02T04:00:00Z", civilEndTime: { year: 2026, month: 9, day: 2 } }, summary: { minutesAsleep: 400, minutesInBed: 450 } } },
        { name: "b", sleep: { interval: { civilEndTime: "2026-08-01" }, summary: { minutesAsleep: 380 } } },
      ],
      restingHeartRate: [{ dailyRestingHeartRate: { date: { year: 2026, month: 9, day: 2 }, beatsPerMinute: 54 } }],
      heartRateVariability: [{ dailyHeartRateVariability: { date: "2026-09-02", averageHeartRateVariabilityMilliseconds: 61 } }],
    },
    "2026-08-15"
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, "2026-09-02");
  assert.equal(rows[0].sleepMinutes, 400);
  assert.ok(Math.abs(rows[0].sleepEfficiency - 88.888) < 0.01);
  assert.equal(rows[0].rhr, 54);
  assert.equal(rows[0].hrv, 61);
});

test("Google Health: civil start and end times give a night its schedule, and UTC instants are not guessed at", () => {
  const rows = google.mapGoogle({
    sleep: [
      {
        sleep: {
          interval: {
            civilStartTime: { date: { year: 2026, month: 9, day: 1 }, time: { hours: 23, minutes: 15 } },
            civilEndTime: "2026-09-02T06:45:00",
          },
          summary: { minutesAsleep: 420, minutesInBed: 450 },
        },
      },
      { sleep: { interval: { startTime: "2026-09-03T04:00:00Z", civilEndTime: { year: 2026, month: 9, day: 3 } }, summary: { minutesAsleep: 400 } } },
    ],
  });
  assert.equal(rows[0].date, "2026-09-02");
  assert.equal(rows[0].sleepStart, "2026-09-01 23:15");
  assert.equal(rows[0].sleepEnd, "2026-09-02 06:45");
  assert.equal(rows[1].date, "2026-09-03");
  assert.equal(rows[1].sleepStart, undefined);
});

/* Shaped like the documented example responses: 64-bit integers as strings, UTC
   instants with their offsets beside them, and no civil times on the interval. */
test("Google Health: the documented response shape is read, string numbers and offsets included", () => {
  const night = (start, end, offset, asleep, inBed, metadata) => ({
    name: "users/1/dataTypes/sleep/dataPoints/" + start,
    dataSource: { recordingMethod: "DERIVED", device: { displayName: "Fitbit Air" }, platform: "FITBIT" },
    sleep: {
      interval: { startTime: start, startUtcOffset: offset, endTime: end, endUtcOffset: offset },
      type: "STAGES",
      metadata: { stagesStatus: "SUCCEEDED", processed: true, ...metadata },
      summary: { minutesInSleepPeriod: String(inBed), minutesAsleep: String(asleep), minutesAwake: String(inBed - asleep) },
    },
  });
  const rows = google.mapGoogle({
    sleep: [
      // 23:40 to 07:10 Pacific, the main sleep, named by the morning it ends.
      night("2026-09-02T06:40:00Z", "2026-09-02T14:10:00Z", "-25200s", 407, 450, { mainSleep: true }),
      // An afternoon nap the same day is longer than nothing but is not the night.
      night("2026-09-02T21:00:00Z", "2026-09-02T21:40:00Z", "-25200s", 38, 40, { nap: true }),
      // Still being processed, so its total is about to change.
      night("2026-09-03T06:00:00Z", "2026-09-03T13:00:00Z", "-25200s", 300, 420, { mainSleep: true, processed: false }),
      // East of UTC: the night ends on the 4th locally while the UTC date is still the 3rd.
      night("2026-09-03T14:00:00Z", "2026-09-03T21:30:00Z", "32400s", 400, 450, { mainSleep: true }),
    ],
    restingHeartRate: [{ dailyRestingHeartRate: { date: { year: 2026, month: 9, day: 2 }, beatsPerMinute: "54" } }],
    heartRateVariability: [{ dailyHeartRateVariability: { date: { year: 2026, month: 9, day: 2 }, averageHeartRateVariabilityMilliseconds: 61.5, deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds: 70.1, nonRemHeartRateBeatsPerMinute: "52" } }],
  });
  assert.deepEqual(rows.map((r) => r.date), ["2026-09-02", "2026-09-04"]);
  const [a, b] = rows;
  assert.equal(a.sleepMinutes, 407);
  assert.ok(Math.abs(a.sleepEfficiency - (407 / 450) * 100) < 1e-9);
  assert.equal(a.sleepStart, "2026-09-01 23:40");
  assert.equal(a.sleepEnd, "2026-09-02 07:10");
  assert.equal(a.rhr, 54);
  assert.equal(a.hrv, 61.5);
  assert.equal(b.sleepEnd, "2026-09-04 06:30");
});

test("Google Health: a zero hour left out of a civil time is midnight, not missing", () => {
  assert.equal(google.civilStamp({ date: { year: 2026, month: 9, day: 2 }, time: { minutes: 15 } }), "2026-09-02 00:15");
  assert.equal(google.civilStamp({ date: { year: 2026, month: 9, day: 2 } }), null);
  assert.equal(google.shifted("2026-09-02T14:10:00Z", "-25200s"), "2026-09-02 07:10");
  assert.equal(google.shifted("2026-09-02T14:10:00Z", undefined), null);
  assert.equal(google.num("407"), 407);
  assert.equal(google.num("abc"), null);
});

test("Google Health: sync filters by date, falls back once if the filter is refused, and names an unlinked account", async () => {
  const realFetch = globalThis.fetch;
  const seen = [];
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  try {
    globalThis.fetch = async (url) => {
      const u = new URL(url);
      seen.push(u.pathname.split("/")[5] + (u.searchParams.get("filter") ? " filtered" : ""));
      if (u.pathname.includes("/sleep/") && u.searchParams.get("filter")) return reply(400, { error: { code: 400, status: "INVALID_ARGUMENT" } });
      return reply(200, { dataPoints: [], nextPageToken: "" });
    };
    assert.deepEqual(await google.sync("token", "2026-09-01T00:00:00.000Z"), []);
    assert.deepEqual(seen.sort(), [
      "daily-heart-rate-variability filtered", "daily-resting-heart-rate filtered", "sleep", "sleep filtered",
    ]);

    globalThis.fetch = async () => reply(400, {
      error: { code: 400, message: "The account is not linked to Google Health.", status: "FAILED_PRECONDITION", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "ACCOUNT_NOT_LINKED" }] },
    });
    await assert.rejects(google.sync("token", "2026-09-01T00:00:00.000Z"), /Google Health app/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("merging never overwrites a value with nothing, and implausible rows are caught", () => {
  const merged = mergeByDate([{ date: "2026-09-01", hrv: 60 }], [{ date: "2026-09-01", hrv: null, rhr: 50 }]);
  assert.deepEqual(merged, [{ date: "2026-09-01", hrv: 60, rhr: 50 }]);
  assert.equal(plausible({ hrv: 60, rhr: 50, sleepMinutes: 420, sleepEfficiency: 90 }), true);
  assert.equal(plausible({ hrv: 900 }), false);
  assert.equal(plausible({ rhr: 10 }), false);
});
