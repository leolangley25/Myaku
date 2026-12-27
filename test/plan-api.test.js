const test = require("node:test");
const assert = require("node:assert/strict");
const { startServer, client } = require("./helpers");

let server, base, db;
test.before(async () => {
  ({ server, base } = await startServer());
  db = require("../server/db");
});
test.after(() => server.close());

const TODAY = new Date().toISOString().slice(0, 10);
const day = (n) => new Date(Date.parse(TODAY + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const at = (time) => ({ headers: { "X-Local-Date": TODAY, "X-Local-Time": time } });

let made = 0;
async function athlete() {
  const c = client(base);
  const email = `coach${++made}@example.com`;
  const r = await c.post("/api/signup", { name: "Test Athlete", email, password: "correct-horse-9" });
  assert.equal(r.status, 200, r.text);
  return { c, uid: db.prepare("SELECT id FROM users WHERE email = ?").get(email).id };
}
const addEvent = (uid, date, kind, title) =>
  db.prepare("INSERT INTO events (user_id, date, kind, title, source) VALUES (?, ?, ?, ?, 'manual')").run(uid, date, kind, title);

test("signed out, there is no plan to read", async () => {
  assert.equal((await client(base).get("/api/plan/today")).status, 401);
});

test("a new account is told it is learning, with a lion that claims nothing", async () => {
  const { c } = await athlete();
  const { json } = await c.get("/api/plan/today", at("18:00"));
  assert.equal(json.status, "learning");
  assert.equal(json.plan, null);
  assert.deepEqual(json.lion, { body: null, brain: null, life: null, ahead: null });
});

test("an exam tomorrow makes a step before any baseline exists, and it holds all day", async () => {
  const { c, uid } = await athlete();
  addEvent(uid, day(1), "exam", "Biology Final");
  const first = (await c.get("/api/plan/today", at("18:00"))).json;
  assert.equal(first.status, "offered");
  assert.match(first.plan.evidence[0].text, /Biology Final/);
  const again = (await c.get("/api/plan/today", at("21:00"))).json;
  assert.deepEqual(again.plan.options.map((o) => o.id), first.plan.options.map((o) => o.id));
});

test("a step can be picked, given a time, undone, and passed on", async () => {
  const { c, uid } = await athlete();
  addEvent(uid, day(1), "game", "Home Opener");
  const { plan } = (await c.get("/api/plan/today", at("18:00"))).json;
  const url = `/api/plan/${plan.id}`;
  const option = plan.options[1].id;

  assert.equal((await c.post(url, { action: "remind", at: "22:00" }, at("18:01"))).status, 409);
  assert.equal((await c.post(url, { action: "pick", option: "made_up" }, at("18:01"))).status, 400);
  const picked = await c.post(url, { action: "pick", option }, at("18:01"));
  assert.equal(picked.json.plan.pick, option);
  assert.equal((await c.post(url, { action: "remind", at: "22:00" }, at("18:02"))).json.plan.remindAt, "22:00");
  assert.equal((await c.post(url, { action: "remind", at: "00:40" }, at("18:02"))).json.plan.remindAt, "23:45");
  assert.equal((await c.post(url, { action: "undo" }, at("18:03"))).json.plan.status, "offered");
  assert.equal((await c.post(url, { action: "dismiss" }, at("18:04"))).json.plan.status, "dismissed");
  assert.equal((await c.post(url, { action: "nonsense" }, at("18:04"))).status, 400);
});

test("one athlete cannot touch another's step", async () => {
  const a = await athlete();
  const b = await athlete();
  addEvent(a.uid, day(1), "game", "Home Opener");
  const { plan } = (await a.c.get("/api/plan/today", at("18:00"))).json;
  assert.equal((await b.c.post(`/api/plan/${plan.id}`, { action: "dismiss" }, at("18:01"))).status, 404);
});

test("the next day asks how it went, and the answer reaches what works", async () => {
  const { c, uid } = await athlete();
  const metric = db.prepare("INSERT INTO daily_metrics (user_id, date, sleep_minutes, source) VALUES (?, ?, ?, 'manual')");
  for (let i = 9; i >= 1; i--) metric.run(uid, day(-i), 400 + (i % 3) * 6);
  metric.run(uid, TODAY, 475);
  const option = { id: "earlier_lights_out", title: "Lights out by 11:00 PM.", how: "Wind down first.", measure: "sleep_minutes" };
  db.prepare(`INSERT INTO plans (user_id, date, status, rule, options_json, primary_action, pick, pick_title, measure)
    VALUES (?, ?, 'picked', 'sleep_debt', ?, ?, ?, ?, 'sleep_minutes')`).run(uid, day(-1), JSON.stringify([option]), option.id, option.id, option.title);

  const today = (await c.get("/api/plan/today", at("09:00"))).json;
  assert.equal(today.followUp.title, option.title);
  assert.match(today.followUp.line, /^Sleep: 7h 55m, against 6h/);

  const url = `/api/plan/${today.followUp.id}`;
  assert.equal((await c.post(url, { action: "helped", helped: true }, at("09:01"))).status, 409);
  await c.post(url, { action: "done", done: true }, at("09:01"));
  await c.post(url, { action: "helped", helped: true }, at("09:02"));

  const after = (await c.get("/api/plan/today", at("09:03"))).json;
  assert.equal(after.followUp, null);
  assert.equal(after.win.title, option.title);
  const { works } = (await c.get("/api/plan/works", at("09:03"))).json;
  assert.equal(works[0].id, option.id);
  assert.equal(works[0].better, 1);
});

test("one experiment runs at a time, and its off days stay hidden until they come", async () => {
  const { c } = await athlete();
  const started = await c.post("/api/experiments", { action: "good_things", design: "switch" }, at("18:00"));
  assert.equal(started.status, 200, started.text);
  const e = started.json.experiment;
  assert.equal(e.total, 10);
  assert.equal(e.dayNumber, 1);
  assert.ok(e.days.slice(1).every((d) => d.on === null));
  assert.equal((await c.post("/api/experiments", { action: "detach_hour" }, at("18:00"))).status, 409);
  assert.equal((await c.post("/api/experiments", { action: "constructor" }, at("18:00"))).status, 400);
  assert.equal((await c.post(`/api/experiments/${e.id}`, { action: "mark", date: TODAY, done: true }, at("18:01"))).json.experiment.days[0].done, true);
  assert.equal((await c.post(`/api/experiments/${e.id}`, { action: "mark", date: day(3), done: true }, at("18:01"))).status, 400);
  await c.post(`/api/experiments/${e.id}`, { action: "stop" }, at("18:02"));
  assert.equal((await c.get("/api/plan/works", at("18:03"))).json.experiment, null);
});

test("in research mode a held day never gives itself away, but the export records it", async () => {
  const { c, uid } = await athlete();
  await c.post("/api/plan/settings/research", { enabled: true });
  db.prepare(`INSERT INTO plans (user_id, date, status, rule, options_json, primary_action, hold_chance, measure)
    VALUES (?, ?, 'held', 'life_heavy', '[{"id":"detach_hour","title":"Take one hour fully off."}]', 'detach_hour', 0.3, 'recovery')`).run(uid, TODAY);
  const held = await c.get("/api/plan/today", at("18:00"));
  assert.equal(held.json.status, "blank");
  assert.ok(!/held|detach|one hour/i.test(held.text), held.text);
  const works = await c.get("/api/plan/works", at("18:00"));
  assert.equal(works.json.recent.length, 0);
  const csv = await c.get("/api/plan/export.csv", at("18:00"));
  assert.match(csv.headers.get("content-type"), /text\/csv/);
  assert.match(csv.text, new RegExp(`${TODAY},life_heavy,1,,held,0\\.3,detach_hour`));
});

test("the daily step can be silenced on its own", async () => {
  const { c } = await athlete();
  assert.equal((await c.get("/api/reminders")).json.prefs.planOn, true);
  await c.post("/api/reminders", { planOn: false });
  assert.equal((await c.get("/api/reminders")).json.prefs.planOn, false);
});

test("plans and experiments leave with the account", async () => {
  const { c, uid } = await athlete();
  addEvent(uid, day(1), "exam", "Biology Final");
  await c.get("/api/plan/today", at("18:00"));
  await c.post("/api/experiments", { action: "good_things" }, at("18:00"));
  const exported = (await c.get("/api/account/export")).json;
  assert.equal(exported.plans.length, 1);
  assert.equal(exported.experiments.length, 1);
  assert.equal((await c.post("/api/account/delete", { password: "correct-horse-9" })).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM plans WHERE user_id = ?").get(uid).n, 0);
});
