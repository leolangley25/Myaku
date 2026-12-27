/* Google Health API, which is where Fitbit and Pixel Watch data now lives.
 *
 * The legacy Fitbit Web API stops being supported on September 30, 2026 and is
 * turned off on October 30, and tokens do not carry over, so a Fitbit device —
 * including the Fitbit Air — is read through this API rather than through Fitbit's own.
 *
 * Field names follow the v4 discovery document and the documented example
 * responses: a sleep point holds interval { startTime, startUtcOffset, endTime,
 * endUtcOffset, civilStartTime?, civilEndTime? }, summary { minutesAsleep,
 * minutesInSleepPeriod, ... } and metadata { mainSleep, nap, processed }; a daily
 * resting heart rate holds { date, beatsPerMinute }; a daily HRV holds { date,
 * averageHeartRateVariabilityMilliseconds }. Whole numbers are 64-bit integers,
 * which the API sends as strings ("407"), so every number is read through num().
 * Lookups stay tolerant of nesting, because none of this has yet been checked
 * against a live account.
 */

const { postForm, getJson, mergeByDate } = require("./oauth");

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://health.googleapis.com/v4/users/me/dataTypes";
const SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
];

/* Environment variables first, then credentials saved from Data Sources. */
function config(origin, stored = null) {
  const id = process.env.GOOGLE_HEALTH_CLIENT_ID || (stored && stored.id);
  const secret = process.env.GOOGLE_HEALTH_CLIENT_SECRET || (stored && stored.secret);
  if (!id || !secret) return null;
  return { id, secret, redirect: process.env.GOOGLE_HEALTH_REDIRECT_URI || `${origin}/api/integrations/google/callback` };
}

function authorizeUrl(cfg, state, challenge) {
  const u = new URL(AUTH_URL);
  u.search = new URLSearchParams({
    response_type: "code",
    client_id: cfg.id,
    redirect_uri: cfg.redirect,
    scope: SCOPES.join(" "),
    state,
    // offline plus consent is what makes Google issue a refresh token on every
    // connection rather than only the first.
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return u.toString();
}

const normalizeToken = (t) => ({
  accessToken: t.access_token,
  refreshToken: t.refresh_token || null,
  expiresAt: t.expires_in ? Date.now() + Number(t.expires_in) * 1000 : null,
  scope: t.scope || null,
});

async function exchange(cfg, code, verifier) {
  return normalizeToken(await postForm(TOKEN_URL, {
    grant_type: "authorization_code",
    code,
    client_id: cfg.id,
    client_secret: cfg.secret,
    redirect_uri: cfg.redirect,
    code_verifier: verifier,
  }));
}

async function refresh(cfg, refreshToken) {
  return normalizeToken(await postForm(TOKEN_URL, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: cfg.id,
    client_secret: cfg.secret,
  }));
}

/* ---------------- defensive lookups ---------------- */

function civilDate(value) {
  if (!value) return null;
  if (typeof value === "string") return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
  // A civil date-time nests its date one level down.
  if (typeof value === "object" && value.date) return civilDate(value.date);
  if (typeof value === "object" && value.year) {
    return `${value.year}-${String(value.month).padStart(2, "0")}-${String(value.day).padStart(2, "0")}`;
  }
  return null;
}

const matches = (key, patterns) => patterns.some((p) => (p instanceof RegExp ? p.test(key) : p === key));

/* 64-bit integers arrive as strings to keep their precision, doubles as numbers. */
function num(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  return null;
}

function findNumber(obj, patterns, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 6) return null;
  for (const [k, v] of Object.entries(obj)) {
    if (matches(k, patterns) && num(v) != null) return num(v);
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") {
      const found = findNumber(v, patterns, depth + 1);
      if (found != null) return found;
    }
  }
  return null;
}

function findDate(obj, keys, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 6) return null;
  for (const key of keys) {
    if (key in obj) {
      const d = civilDate(obj[key]);
      if (d) return d;
    }
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") {
      const found = findDate(v, keys, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

/* A civil date and time, which carries no zone and so is already the athlete's
   own wall clock. In JSON a zero is left out, so a time of { minutes: 15 } is
   a quarter past midnight rather than a missing time. */
function civilStamp(value) {
  if (!value) return null;
  const pad = (n) => String(n).padStart(2, "0");
  if (typeof value === "string") {
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value);
    return m ? `${m[1]} ${m[2]}:${m[3]}` : null;
  }
  if (typeof value === "object") {
    const date = civilDate(value);
    const time = value.time && typeof value.time === "object" ? value.time : value.hours != null ? value : null;
    if (!date || !time) return null;
    return `${date} ${pad(time.hours || 0)}:${pad(time.minutes || 0)}`;
  }
  return null;
}

/* A UTC instant moved onto the athlete's clock by the offset sent beside it, such
   as "-25200s". Without that offset the instant is not converted at all: a guessed
   zone would put the night in the wrong hours, and no time is better than a wrong one. */
function shifted(instant, offset) {
  const at = Date.parse(instant || "");
  const m = /^(-?\d+(?:\.\d+)?)s$/.exec(String(offset == null ? "" : offset).trim());
  if (Number.isNaN(at) || !m) return null;
  const local = new Date(at + Number(m[1]) * 1000).toISOString();
  return `${local.slice(0, 10)} ${local.slice(11, 16)}`;
}

function findStamp(obj, keys, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 6) return null;
  for (const key of keys) {
    if (key in obj) {
      const s = civilStamp(obj[key]);
      if (s) return s;
    }
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") {
      const found = findStamp(v, keys, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

/* ---------------- mapping ---------------- */

function mapGoogle({ sleep = [], restingHeartRate = [], heartRateVariability = [] }, since) {
  const nights = {};
  sleep.forEach((dp) => {
    const p = (dp && dp.sleep) || dp;
    if (!p || typeof p !== "object") return;
    const meta = p.metadata || {};
    /* A nap is not the night, and a session still being processed has a total
       that is about to change. The next sync overlaps three days and collects it. */
    if (meta.nap === true || meta.processed === false) return;
    const iv = p.interval || {};
    const sleepStart = civilStamp(iv.civilStartTime) || shifted(iv.startTime, iv.startUtcOffset) || findStamp(p, ["civilStartTime"]);
    const sleepEnd = civilStamp(iv.civilEndTime) || shifted(iv.endTime, iv.endUtcOffset) || findStamp(p, ["civilEndTime"]);
    // The end of the night names it, matching how every other source is keyed.
    const date = civilDate(iv.civilEndTime) || (sleepEnd && sleepEnd.slice(0, 10))
      || findDate(p, ["civilEndTime", "endTime", "civilStartTime", "startTime"]);
    const summary = p.summary || {};
    const minutes = num(summary.minutesAsleep) ?? findNumber(p, ["minutesAsleep"]);
    if (!date || minutes == null) return;
    /* Time in bed is the sleep period, and efficiency is asleep over in bed, which
       is the formula Google documents for its own score. */
    const inBed = num(summary.minutesInSleepPeriod) ?? findNumber(p, ["minutesInSleepPeriod", "minutesInBed"]);
    let efficiency = findNumber(p, ["efficiency"]);
    if (efficiency == null && inBed) efficiency = Math.min(100, (minutes / inBed) * 100);
    const main = meta.mainSleep === true || meta.main === true;
    const prev = nights[date];
    // The main sleep of a day wins; without that mark, the longest session does.
    if (!prev || (main && !prev.main) || (main === prev.main && minutes > prev.sleepMinutes)) {
      nights[date] = { date, main, sleepMinutes: minutes, sleepEfficiency: efficiency, sleepStart, sleepEnd };
    }
  });

  const rhr = restingHeartRate
    .map((dp) => {
      const p = (dp && dp.dailyRestingHeartRate) || dp;
      return { date: findDate(p, ["date"]), rhr: findNumber(p, ["beatsPerMinute"]) };
    })
    .filter((r) => r.date && r.rhr != null);

  const hrv = heartRateVariability
    .map((dp) => {
      const p = (dp && dp.dailyHeartRateVariability) || dp;
      return { date: findDate(p, ["date"]), hrv: findNumber(p, [/rmssd/i, /heartRateVariabilityMill/i]) };
    })
    .filter((r) => r.date && r.hrv != null);

  return mergeByDate(Object.values(nights), rhr, hrv).filter((r) => !since || r.date >= since);
}

/* Pages come newest first, so a page cap can only ever drop the oldest days. The
   date filter keeps a routine sync to a page or two instead of the whole history.
   It has not been tried against a live account, so if Google rejects it as a bad
   request, the same list is fetched once without it and filtered here instead. */
async function listAll(type, token, { pageSize, maxPages, filter }) {
  const out = [];
  let pageToken = null;
  let pages = 0;
  let useFilter = !!filter;
  while (pages < maxPages) {
    const u = new URL(`${API}/${type}/dataPoints`);
    u.searchParams.set("pageSize", String(pageSize));
    if (useFilter) u.searchParams.set("filter", filter);
    if (pageToken) u.searchParams.set("pageToken", pageToken);
    let page;
    try {
      page = await getJson(u, token);
    } catch (err) {
      if (!(useFilter && pages === 0 && err.status === 400 && err.reason !== "ACCOUNT_NOT_LINKED")) throw err;
      useFilter = false;
      continue;
    }
    out.push(...(page.dataPoints || []));
    pageToken = page.nextPageToken || null;
    pages++;
    if (!pageToken) break;
  }
  return out;
}

async function sync(token, sinceIso) {
  const since = sinceIso ? sinceIso.slice(0, 10) : null;
  const after = (field) => (since ? `${field} >= "${since}"` : null);
  try {
    // Sleep sessions are capped at twenty-five a page by the API.
    const [sleep, restingHeartRate, heartRateVariability] = await Promise.all([
      listAll("sleep", token, { pageSize: 25, maxPages: 20, filter: after("sleep.interval.civil_end_time") }),
      listAll("daily-resting-heart-rate", token, { pageSize: 400, maxPages: 5, filter: after("daily_resting_heart_rate.date") }),
      listAll("daily-heart-rate-variability", token, { pageSize: 400, maxPages: 5, filter: after("daily_heart_rate_variability.date") }),
    ]);
    return mapGoogle({ sleep, restingHeartRate, heartRateVariability }, since);
  } catch (err) {
    /* Google accepts sign-in from any Google account, including one that has never
       opened the Google Health app, and only refuses when data is read. */
    if (err.reason === "ACCOUNT_NOT_LINKED") {
      err.message = "Google Health is not set up on this Google account yet, so sign in to the Google Health app on your phone and sync again";
    }
    throw err;
  }
}

module.exports = {
  id: "google",
  label: "Google Health",
  usesPkce: true,
  config, authorizeUrl, exchange, refresh, sync, mapGoogle, civilDate, civilStamp, shifted, findNumber, num,
};
