/* Myaku — the coach's storage and routes.
 *
 * server/coach.js decides; this file remembers. A plan is written down the first time
 * a day has one, and is not decided again that day, so reopening the app cannot
 * reshuffle it. Later the same row collects what was picked, whether it was done, and
 * what the athlete's data did next.
 */

const coach = require("../coach");
const { compute } = require("../divergence");
const bodyModel = require("../body");
const schedule = require("../schedule");
const { sendError } = require("../errors");
const v = require("../validate");

const LOOK_BACK_DAYS = 16;

function mountCoach({ app, db, q, requireAuth, localDate, localMinutes, snapshot, prefsFor }) {
  const s = {
    on: db.prepare("SELECT * FROM plans WHERE user_id = ? AND date = ?"),
    byId: db.prepare("SELECT * FROM plans WHERE id = ? AND user_id = ?"),
    all: db.prepare("SELECT * FROM plans WHERE user_id = ? ORDER BY date"),
    insert: db.prepare(`
      INSERT OR IGNORE INTO plans (user_id, date, status, rule, label, level, severity, why, evidence_json, options_json,
        primary_action, propensity, hold_chance, channels_json, measure)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    pick: db.prepare(`UPDATE plans SET status = 'picked', pick = ?, pick_title = ?, measure = ?, picked_at = datetime('now'),
        picked_local = ?, remind_at = NULL, done = NULL, helped = NULL WHERE id = ?`),
    undo: db.prepare("UPDATE plans SET status = 'offered', pick = NULL, pick_title = NULL, picked_at = NULL, picked_local = NULL, remind_at = NULL, done = NULL, helped = NULL WHERE id = ?"),
    dismiss: db.prepare("UPDATE plans SET status = 'dismissed', pick = NULL, pick_title = NULL, remind_at = NULL WHERE id = ?"),
    remind: db.prepare("UPDATE plans SET remind_at = ? WHERE id = ?"),
    done: db.prepare("UPDATE plans SET done = ?, helped = CASE WHEN ? = 1 THEN helped ELSE NULL END WHERE id = ?"),
    helped: db.prepare("UPDATE plans SET helped = ? WHERE id = ?"),
    judged: db.prepare("UPDATE plans SET before_value = ?, after_value = ?, spread = ?, effect = ?, verdict = ? WHERE id = ?"),

    experiments: db.prepare("SELECT * FROM experiments WHERE user_id = ? ORDER BY id"),
    experiment: db.prepare("SELECT * FROM experiments WHERE id = ? AND user_id = ?"),
    startExperiment: db.prepare(`INSERT INTO experiments (user_id, action, title, how, measure, design, start_date, days_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    saveDays: db.prepare("UPDATE experiments SET days_json = ? WHERE id = ?"),
    stopExperiment: db.prepare("UPDATE experiments SET status = 'stopped' WHERE id = ?"),
    finishExperiment: db.prepare("UPDATE experiments SET status = 'done', verdict = ?, line = ?, before_value = ?, after_value = ?, effect = ? WHERE id = ?"),

    research: db.prepare("UPDATE users SET research_mode = ? WHERE id = ?"),
    researchOn: db.prepare("SELECT research_mode FROM users WHERE id = ?"),
    planOn: db.prepare("UPDATE reminder_prefs SET plan_on = ? WHERE user_id = ?"),
  };

  const planFrom = (r) => ({
    id: r.id, date: r.date, status: r.status, rule: r.rule, label: r.label, level: r.level, severity: r.severity, why: r.why,
    evidence: JSON.parse(r.evidence_json || "[]"), options: JSON.parse(r.options_json || "[]"),
    primary: r.primary_action, propensity: r.propensity, holdChance: r.hold_chance,
    pick: r.pick, pickTitle: r.pick_title, pickedLocal: r.picked_local, remindAt: r.remind_at,
    done: r.done, helped: r.helped, measure: r.measure,
    before: r.before_value, after: r.after_value, spread: r.spread, effect: r.effect, verdict: r.verdict,
  });
  const experimentFrom = (r) => ({
    id: r.id, action: r.action, title: r.title, how: r.how, measure: r.measure, design: r.design, start: r.start_date,
    days: JSON.parse(r.days_json), status: r.status, verdict: r.verdict, line: r.line, before: r.before_value, after: r.after_value, effect: r.effect,
  });

  const historyOf = (uid) => s.all.all(uid).map(planFrom);
  const experimentsOf = (uid) => s.experiments.all(uid).map(experimentFrom);
  const researching = (uid) => !!(s.researchOn.get(uid) || {}).research_mode;

  /* ---------------- reading the week ---------------- */

  function read(uid, today, minutes) {
    const snap = snapshot(uid);
    const cal = q.calibration.get(uid) || {};
    const events = q.allEvents.all(uid);
    const history = historyOf(uid);
    const experiments = experimentsOf(uid);
    const prefs = q.prefs.get(uid) || {};
    const season = schedule.season({ events, metrics: snap.metrics, today });
    const context = coach.context({
      divergence: compute({ ...snap, today }),
      body: bodyModel.compute({ metrics: snap.metrics, daily: snap.daily, goalMinutes: cal.sleep_goal_minutes }),
      daily: snap.daily, weekly: snap.weekly, journal: snap.journal,
      events, season, caffeine: q.caffeineAll.all(uid), cal, today, minutes,
      moment: coach.receptiveMoment(history, prefs.checkin_time),
    });
    return { snap, season, history, experiments, context };
  }

  /* What the data did after each recent step. Rows with nothing measured stay open for
     a while, because a watch can take days to sync. */
  function judge(uid, today, data) {
    historyOf(uid)
      .filter((h) => h.date < today && h.date > coach.shift(today, -LOOK_BACK_DAYS) && (h.verdict == null || h.verdict === "missing"))
      .forEach((h) => {
        const r = coach.outcome({ measure: h.measure, date: h.date, today }, data);
        if (r) s.judged.run(r.before ?? null, r.after ?? null, r.spread ?? null, r.effect ?? null, r.verdict, h.id);
      });
    experimentsOf(uid).filter((e) => e.status === "running").forEach((e) => {
      const r = coach.experimentResult(e, data, today);
      if (r) s.finishExperiment.run(r.verdict, r.line, r.before ?? null, r.after ?? null, r.effect ?? null, e.id);
    });
  }

  /* Today's row, decided now if the day does not have one yet. */
  function ensure(uid, today, minutes) {
    const stored = s.on.get(uid, today);
    judge(uid, today, snapshot(uid));
    const week = read(uid, today, minutes);
    if (stored) return { ...week, row: planFrom(stored), decision: null };

    const decision = coach.decide({
      context: week.context, history: week.history, experiments: week.experiments, seed: `user-${uid}`, research: researching(uid),
    });
    if (decision.status === "offered" || decision.status === "held") {
      const first = decision.options[0];
      s.insert.run(uid, today, decision.status, decision.rule, decision.label, decision.level, decision.severity, decision.why,
        JSON.stringify(decision.evidence), JSON.stringify(decision.options), decision.primary, decision.propensity,
        decision.holdChance, JSON.stringify(decision.channels), first.measure);
      return { ...week, row: planFrom(s.on.get(uid, today)), decision };
    }
    return { ...week, row: null, decision };
  }

  /* ---------------- what the page is told ---------------- */

  const usable = (plan, minutes) =>
    plan.options.filter((o) => o.id === plan.pick || !o.expiresAt || coach.toMinutes(o.expiresAt) > minutes);

  function viewPlan(plan, minutes) {
    const options = usable(plan, minutes);
    if (!options.length) return null;
    return {
      id: plan.id, date: plan.date, status: plan.status, label: plan.label, level: plan.level, why: plan.why,
      evidence: plan.evidence, options, pick: plan.pick, remindAt: plan.remindAt, done: plan.done, helped: plan.helped,
      fromTip: plan.rule === "tip",
    };
  }

  function viewExperiment(e, today) {
    const day = e.days.findIndex((d) => d.date === today);
    const design = coach.DESIGNS[e.design];
    return {
      id: e.id, action: e.action, title: e.title, how: e.how, design: e.design, designLabel: design.label,
      status: e.status, verdict: e.verdict, line: e.line, measure: coach.MEASURES[e.measure].label,
      total: e.days.length, dayNumber: day < 0 ? null : day + 1, today: day < 0 ? null : e.days[day],
      waiting: e.status === "running" && day < 0 && today > e.days[e.days.length - 1].date,
      /* Off days are kept from view until they arrive, so nobody plans around them. */
      days: e.days.map((d) => ({ date: d.date, on: d.date <= today ? d.on : null, done: d.done })),
    };
  }

  function lionFor({ context, season }) {
    const at = (key) => coach.levelOf(context.z[key], context.cfg);
    return { body: at("body"), brain: at("brain"), life: at("life"), ahead: coach.hillOf(season) };
  }

  const remindable = (uid) => {
    const prefs = q.prefs.get(uid);
    return !!(prefs && prefs.enabled) && q.subsFor.all(uid).length > 0;
  };

  app.get("/api/plan/today", requireAuth, (req, res) => {
    const uid = req.session.userId;
    const today = localDate(req);
    const minutes = localMinutes(req);
    const state = ensure(uid, today, minutes);
    const research = researching(uid);
    const running = state.experiments.find((e) => e.status === "running");

    const base = {
      date: today,
      research,
      lion: lionFor(state),
      followUp: coach.followUp(state.history, today),
      win: coach.win(state.history, today),
      experiment: running ? viewExperiment(running, today) : null,
      remindable: remindable(uid),
    };

    const plan = state.row && state.row.status !== "held" ? viewPlan(state.row, minutes) : null;
    if (plan) return res.json({ ...base, status: plan.status, plan });

    const status = state.row ? "quiet" : state.decision.status;
    /* A day held back for research and a day with nothing to say look exactly the same,
       and the page says in both cases that this can happen. */
    if (research && ["quiet", "resting"].includes(status)) return res.json({ ...base, status: "blank", plan: null });
    res.json({ ...base, status, plan: null, reason: (state.decision && state.decision.reason) || null, tip: status === "quiet" && state.decision ? state.decision.tip : null });
  });

  /* The optional idea on an ordinary day, once the athlete has asked for it. */
  app.post("/api/plan/tip", requireAuth, (req, res) => {
    const uid = req.session.userId;
    const today = localDate(req);
    const minutes = localMinutes(req);
    const state = ensure(uid, today, minutes);
    if (state.row || researching(uid) || !state.decision || state.decision.status !== "quiet") {
      return sendError(res, 409, "There is no extra idea to add today");
    }
    const tip = state.decision.tip;
    s.insert.run(uid, today, "offered", "tip", "One Optional Idea", 1, 0, "Your week looks ordinary, so this is only an idea.",
      "[]", JSON.stringify([tip]), tip.id, 1, 0, JSON.stringify(state.context.z), tip.measure);
    const row = planFrom(s.on.get(uid, today));
    s.pick.run(tip.id, tip.title, tip.measure, coach.hhmm(minutes), row.id);
    res.json({ ok: true, plan: viewPlan(planFrom(s.on.get(uid, today)), minutes) });
  });

  app.post("/api/plan/:id", requireAuth, (req, res) => {
    const uid = req.session.userId;
    const row = s.byId.get(v.intIn(req.params.id, 1, Number.MAX_SAFE_INTEGER) ?? 0, uid);
    if (!row || row.status === "held") return sendError(res, 404, "That step was not found");
    const plan = planFrom(row);
    const b = req.body || {};
    const today = localDate(req);
    const minutes = localMinutes(req);
    const isToday = plan.date === today;

    if (b.action === "pick" || b.action === "undo" || b.action === "dismiss" || b.action === "remind") {
      if (!isToday) return sendError(res, 409, "That step belongs to an earlier day");
    }

    if (b.action === "pick") {
      const option = usable(plan, minutes).find((o) => o.id === b.option);
      if (!option) return sendError(res, 400, "Choose one of the steps offered today");
      s.pick.run(option.id, option.title, option.measure, coach.hhmm(minutes), plan.id);
    } else if (b.action === "undo") {
      s.undo.run(plan.id);
    } else if (b.action === "dismiss") {
      s.dismiss.run(plan.id);
    } else if (b.action === "remind") {
      if (plan.status !== "picked") return sendError(res, 409, "Pick a step before setting a reminder");
      if (b.at === null) s.remind.run(null, plan.id);
      else {
        const at = v.time(b.at, null);
        if (!at) return sendError(res, 400, "Choose a time for the reminder");
        /* A cue past midnight would land on tomorrow's plan, so it comes just before. */
        s.remind.run(coach.toMinutes(at) < 300 ? "23:45" : at, plan.id);
      }
    } else if (b.action === "done") {
      if (plan.status !== "picked") return sendError(res, 409, "Pick a step before marking it");
      const done = b.done === true ? 1 : b.done === false ? 0 : null;
      if (done == null) return sendError(res, 400, "Say whether you did it");
      s.done.run(done, done, plan.id);
    } else if (b.action === "helped") {
      if (plan.done !== 1) return sendError(res, 409, "Mark the step as done first");
      s.helped.run(b.helped === true ? 1 : b.helped === false ? 0 : 2, plan.id);
    } else {
      return sendError(res, 400, "Nothing to change was sent");
    }
    res.json({ ok: true, plan: viewPlan(planFrom(s.byId.get(plan.id, uid)), minutes), remindable: remindable(uid) });
  });

  /* ---------------- what works, and experiments ---------------- */

  app.get("/api/plan/works", requireAuth, (req, res) => {
    const uid = req.session.userId;
    const today = localDate(req);
    judge(uid, today, snapshot(uid));
    const { snap, history, experiments, context } = read(uid, today, localMinutes(req));
    const running = experiments.find((e) => e.status === "running");
    const tried = new Set(experiments.filter((e) => e.status === "done").map((e) => e.action));

    const tryNext = Object.keys(coach.TRIABLE)
      .filter((id) => !(running && running.action === id))
      .filter((id) => id !== "caffeine_cutoff" || context.night.logsCaffeine)
      .map((id) => {
        const t = coach.TRIABLE[id];
        const recent = coach.valuesFor(t.measure, snap).filter((x) => x.date > coach.shift(today, -7)).length;
        const fromBody = coach.MEASURES[t.measure].from === "metrics";
        const option = coach.optionFor(id, context);
        return {
          id, ask: t.ask, title: option.title, how: option.how, measure: coach.MEASURES[t.measure].label, again: tried.has(id),
          ready: recent >= 3,
          needs: recent >= 3 ? null : fromBody ? "Needs a few nights from your wearable." : "Needs a few daily check-ins this week.",
        };
      })
      .sort((a, b) => Number(b.ready) - Number(a.ready) || Number(a.again) - Number(b.again));

    const research = researching(uid);
    res.json({
      today,
      works: coach.works(history, experiments).map((w) => ({ ...w, label: coach.VERDICT_LABEL[w.verdict] })),
      experiment: running ? viewExperiment(running, today) : null,
      finished: experiments.filter((e) => e.status === "done").reverse().map((e) => viewExperiment(e, today)),
      tryNext,
      designs: Object.entries(coach.DESIGNS).map(([id, d]) => ({ id, ...d })),
      recent: history.filter((h) => h.status !== "held").slice(-14).reverse().map((h) => ({
        id: h.id, date: h.date, label: h.label, status: h.status,
        title: h.pickTitle || (h.options.find((o) => o.id === h.primary) || {}).title,
        done: h.done, helped: h.helped, verdict: h.verdict, line: h.pick ? coach.outcomeLine(h) : null,
      })),
      research: { on: research, chance: coach.HOLD_CHANCE, ...coach.trialSummary(history) },
    });
  });

  app.post("/api/experiments", requireAuth, (req, res) => {
    const uid = req.session.userId;
    const today = localDate(req);
    const b = req.body || {};
    const trial = Object.hasOwn(coach.TRIABLE, String(b.action)) ? coach.TRIABLE[b.action] : null;
    const design = Object.hasOwn(coach.DESIGNS, String(b.design)) ? b.design : "switch";
    if (!trial) return sendError(res, 400, "Choose one of the listed experiments");
    if (experimentsOf(uid).some((e) => e.status === "running")) {
      return sendError(res, 409, "Finish or stop the experiment you have running first");
    }
    const { context } = read(uid, today, localMinutes(req));
    const option = coach.optionFor(b.action, context);
    const days = coach.experimentDays({ design, start: today, seed: `user-${uid}-${b.action}` });
    const made = s.startExperiment.run(uid, b.action, option.title, option.how, trial.measure, design, today, JSON.stringify(days));
    res.json({ ok: true, experiment: viewExperiment(experimentFrom(s.experiment.get(Number(made.lastInsertRowid), uid)), today) });
  });

  app.post("/api/experiments/:id", requireAuth, (req, res) => {
    const uid = req.session.userId;
    const today = localDate(req);
    const row = s.experiment.get(v.intIn(req.params.id, 1, Number.MAX_SAFE_INTEGER) ?? 0, uid);
    if (!row || row.status !== "running") return sendError(res, 404, "That experiment is not running");
    const b = req.body || {};
    const e = experimentFrom(row);
    if (b.action === "stop") s.stopExperiment.run(e.id);
    else if (b.action === "mark") {
      const date = v.date(b.date, today);
      const day = e.days.find((d) => d.date === date);
      if (!day || date > today || date < coach.shift(today, -2)) return sendError(res, 400, "Only the last few days can be marked");
      day.done = b.done === true;
      s.saveDays.run(JSON.stringify(e.days), e.id);
    } else return sendError(res, 400, "Nothing to change was sent");
    res.json({ ok: true, experiment: viewExperiment(experimentFrom(s.experiment.get(e.id, uid)), today) });
  });

  /* ---------------- research mode ---------------- */

  app.post("/api/plan/settings/research", requireAuth, (req, res) => {
    const on = (req.body || {}).enabled === true;
    s.research.run(on ? 1 : 0, req.session.userId);
    res.json({ ok: true, enabled: on });
  });

  /* Every decision point as a table, for anyone analysing their own season. */
  app.get("/api/plan/export.csv", requireAuth, (req, res) => {
    const columns = ["date", "rule", "level", "severity", "status", "holdChance", "primary", "propensity", "pick", "done", "helped",
      "measure", "before", "after", "spread", "effect", "verdict"];
    const cell = (x) => (x == null ? "" : /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
    const lines = historyOf(req.session.userId).map((h) => columns.map((c) => cell(h[c])).join(","));
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="myaku-steps-${localDate(req)}.csv"`,
    });
    res.send([columns.join(","), ...lines].join("\n") + "\n");
  });

  /* ---------------- for the scheduler and the assistant ---------------- */

  /* What the scheduler may send, if anything. A step the athlete set a reminder for
     goes out at that time. A step they have not seen goes out once, at the hour they
     usually answer, and an ordinary day sends nothing. */
  function reminderFor(uid, date, minutes) {
    const prefs = q.prefs.get(uid);
    if (!prefs) return null;
    let row = s.on.get(uid, date);
    const moment = coach.receptiveMoment(historyOf(uid), prefs.checkin_time);
    const at = coach.toMinutes(moment);
    if (!row && prefs.plan_on && at != null && minutes >= at && minutes < at + 20) {
      const made = ensure(uid, date, minutes).row;
      row = made ? s.on.get(uid, date) : null;
    }
    if (!row) return null;
    const plan = planFrom(row);
    if (plan.status === "picked") {
      if (!plan.remindAt || plan.done != null) return null;
      const option = plan.options.find((o) => o.id === plan.pick);
      return option ? { kind: "step", at: plan.remindAt, title: option.title, body: option.how } : null;
    }
    if (plan.status !== "offered" || !prefs.plan_on) return null;
    const first = usable(plan, minutes)[0];
    return first ? { kind: "plan", at: moment, title: "One Idea For Tonight", body: `${coach.cap(first.title.replace(/\.$/, ""))}. ${plan.why}` } : null;
  }

  function sweep(uid, date) {
    judge(uid, date, snapshot(uid));
  }

  function facts(uid, today, minutes) {
    const { row, history, experiments } = ensure(uid, today, minutes);
    const research = researching(uid);
    const plan = row && row.status !== "held" && row.status !== "dismissed" ? row : null;
    const running = experiments.find((e) => e.status === "running");
    return {
      step: plan ? { title: plan.pickTitle || plan.options[0].title, how: (plan.options.find((o) => o.id === (plan.pick || plan.primary)) || plan.options[0]).how, why: plan.why, picked: !!plan.pick, evidence: plan.evidence.map((e) => e.text) } : null,
      blankDays: research,
      works: coach.works(history, experiments).filter((w) => w.verdict !== "early").map((w) => ({ title: w.title, label: coach.VERDICT_LABEL[w.verdict], line: w.line })),
      experiment: running ? running.title : null,
    };
  }

  const setPlanReminders = (uid, on) => s.planOn.run(on ? 1 : 0, uid);

  return { reminderFor, sweep, facts, setPlanReminders, prefsFor };
}

module.exports = { mountCoach };
