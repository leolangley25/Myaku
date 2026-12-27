/* Apple Health, through the export file an iPhone produces.
 *
 * HealthKit lives on the device and has no web API, so a web server cannot read it
 * directly; only a native iOS app can. Until that app exists, the Health app's
 * "Export All Health Data" archive is the one route that works today, and it
 * contains the full history rather than a sync window.
 *
 * The export can run to hundreds of megabytes, so it is read line by line from the
 * upload stream and never held in memory. Each Record element sits on one line.
 *
 * Heart rate variability here is SDNN, which Apple Watch reports, not the RMSSD
 * that Whoop and Google Health report. The two are different statistics and are
 * not interchangeable, so these rows keep their own source label.
 */

const readline = require("readline");

const TYPES = {
  hrv: "HKQuantityTypeIdentifierHeartRateVariabilitySDNN",
  rhr: "HKQuantityTypeIdentifierRestingHeartRate",
  sleep: "HKCategoryTypeIdentifierSleepAnalysis",
};

function attr(line, name) {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(line);
  return m ? m[1] : null;
}

/* Export timestamps look like "2026-09-01 23:10:00 -0500". The wall-clock parts
   are what matter for naming a night, so they are read directly rather than
   converted through UTC. */
function wallClock(stamp) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(stamp || "");
  if (!m) return null;
  const [, y, mo, d, h, mi, s, sign, oh, om] = m;
  const wall = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  const offset = (sign === "-" ? -1 : 1) * (+oh * 60 + +om);
  return { wall, instant: wall - offset * 60000, date: `${y}-${mo}-${d}` };
}

/* A night is named for the morning it ends on. Shifting by six hours before taking
   the date means a segment ending at 23:40 and one ending at 06:30 land on the same
   night instead of being split across two days. */
const nightOf = (wall) => new Date(wall + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

/* A wall-clock moment as the stamp the database stores. */
const stampOf = (wall) => new Date(wall).toISOString().slice(0, 16).replace("T", " ");

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/* Minutes covered by a set of intervals, counting any overlap once. Some sources
   write a whole-night "asleep" record and stage records over the top of it. */
function unionMinutes(list) {
  const sorted = list.map((x) => [x.s, x.e]).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur = null;
  sorted.forEach(([s, e]) => {
    if (cur && s <= cur[1]) cur[1] = Math.max(cur[1], e);
    else {
      if (cur) total += cur[1] - cur[0];
      cur = [s, e];
    }
  });
  if (cur) total += cur[1] - cur[0];
  return total / 60000;
}

/* Asleep segments further apart than this are separate sleeps, so an afternoon nap
   is not added onto the night before it. */
const SESSION_GAP = 90 * 60000;

/* Each source's segments become sleeps, and each night keeps the sleep with the most
   time asleep from any one source. A watch and a phone often both record the same
   night, and adding them would double it.

   Efficiency is asleep over the time the sleep spans, taken from the same source:
   its own awake and in-bed records around the sleep, or the gaps between its asleep
   segments. Mixing one device's asleep with another's in-bed compares two clocks, so
   another source's in-bed time is only used when this one recorded none at all. */
function nightsFrom(segments) {
  const allBed = [];
  Object.values(segments).forEach((list) => list.forEach((x) => x.kind === "bed" && allBed.push(x)));
  const nights = {};
  Object.values(segments).forEach((list) => {
    list.sort((a, b) => a.s - b.s);
    const sessions = [];
    let cur = null;
    list.filter((x) => x.kind === "asleep").forEach((x) => {
      if (cur && x.s <= cur.e + SESSION_GAP) {
        cur.parts.push(x);
        if (x.e > cur.e) {
          cur.e = x.e;
          cur.we = x.we;
        }
      } else {
        cur = { s: x.s, e: x.e, ws: x.ws, we: x.we, parts: [x] };
        sessions.push(cur);
      }
    });
    sessions.forEach((ses) => {
      const minutes = unionMinutes(ses.parts);
      const span = { s: ses.s, e: ses.e };
      const near = (x) => x.e > ses.s - SESSION_GAP && x.s < ses.e + SESSION_GAP;
      const around = list.filter((x) => x.kind !== "asleep" && near(x));
      let period = null;
      if (around.length || (ses.e - ses.s) / 60000 > minutes + 1) {
        period = unionMinutes([span, ...around]);
      } else {
        const bed = allBed.filter(near);
        if (bed.length) period = unionMinutes([span, ...bed]);
      }
      const night = nightOf(ses.we);
      const prev = nights[night];
      if (!prev || minutes > prev.minutes) nights[night] = { minutes, period, ws: ses.ws, we: ses.we };
    });
  });
  return nights;
}

async function parseAppleHealth(stream) {
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  const hrv = {};
  const rhr = {};
  const segments = {}; // source -> [{ s, e, ws, we, kind }]
  let records = 0;

  for await (const line of rl) {
    if (!line.includes("<Record ")) continue;
    const type = attr(line, "type");
    if (type !== TYPES.hrv && type !== TYPES.rhr && type !== TYPES.sleep) continue;
    records++;

    if (type === TYPES.hrv || type === TYPES.rhr) {
      const start = wallClock(attr(line, "startDate"));
      const value = Number(attr(line, "value"));
      if (!start || !Number.isFinite(value)) continue;
      const bucket = type === TYPES.hrv ? hrv : rhr;
      (bucket[start.date] = bucket[start.date] || []).push(value);
      continue;
    }

    const start = wallClock(attr(line, "startDate"));
    const end = wallClock(attr(line, "endDate"));
    const value = attr(line, "value") || "";
    if (!start || !end || end.instant <= start.instant) continue;

    /* iOS 16 and later split asleep into Core, Deep, REM and Unspecified; earlier
       versions wrote a single Asleep. Every one of them starts the same way. */
    const kind = value === "HKCategoryValueSleepAnalysisInBed" ? "bed"
      : value.startsWith("HKCategoryValueSleepAnalysisAsleep") ? "asleep"
      : value === "HKCategoryValueSleepAnalysisAwake" ? "awake"
      : null;
    if (!kind) continue;
    const source = attr(line, "sourceName") || "unknown";
    (segments[source] = segments[source] || []).push({ s: start.instant, e: end.instant, ws: start.wall, we: end.wall, kind });
  }

  const rows = {};
  const row = (date) => (rows[date] = rows[date] || { date });

  Object.entries(hrv).forEach(([date, values]) => (row(date).hrv = median(values)));
  Object.entries(rhr).forEach(([date, values]) => (row(date).rhr = values.reduce((a, b) => a + b, 0) / values.length));

  Object.entries(nightsFrom(segments)).forEach(([night, n]) => {
    if (n.minutes < 30) return;
    const r = row(night);
    r.sleepMinutes = n.minutes;
    if (n.period && n.period >= n.minutes) r.sleepEfficiency = Math.min(100, (n.minutes / n.period) * 100);
    // The night runs from the first moment asleep to the last.
    r.sleepStart = stampOf(n.ws);
    r.sleepEnd = stampOf(n.we);
  });

  return {
    records,
    rows: Object.values(rows).sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

module.exports = { parseAppleHealth, wallClock, nightOf, unionMinutes, TYPES };
