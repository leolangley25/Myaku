/* Myaku — setup.
 *
 * The point of this flow is that nobody lands on an empty app, and that setup
 * gives something back before a single thing is logged. By the end of it:
 *
 *   Sleep timing on busy and free days gives social jetlag and a sign of short
 *   nights. Five screening questions give a sleep difficulty band. A normal day,
 *   placed on the check-in's own squares, becomes the Life channel's starting
 *   reference. The check-in gets a moment the athlete already has in their day.
 *
 * Every step past the second can be skipped, because an onboarding flow that
 * cannot be skipped is one people abandon rather than finish. What is answered is
 * saved as it goes, so a flow abandoned halfway still leaves a better start than
 * no flow at all. Opened from About You, the same flow edits the answers.
 */

(function () {
  const STEP_KEY = "myaku.welcome.step";
  const WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
  const LAST_SETUP_STEP = 8;
  const TOTAL_LABEL = "Nine";
  const STEP = { welcome: 0, who: 1, nights: 2, sleep: 3, normal: 4, body: 5, moment: 6, season: 7, ready: 8, done: 9 };

  const steps = [...document.querySelectorAll(".step")];
  const next = document.getElementById("next");
  const back = document.getElementById("back");
  const skip = document.getElementById("skip");
  const $ = (id) => document.getElementById(id);

  const params = new URLSearchParams(location.search);
  const editing = params.get("edit") === "1";

  let step = 0;
  let audience = "college";
  let seasonPhase = "inseason";
  let sleepGoal = 480;
  let moment = null;
  const sleepAnswers = {};
  const pads = {};

  /* Who the app is for. The model never changes; the wording and the questions
     around it do, because a club swimmer has no semester and a masters runner has
     no coach setting their week. */
  const AUDIENCES = [
    { id: "college", title: "College Athlete", sub: "A full season, a team schedule, and classes on top of it." },
    { id: "highschool", title: "High School Athlete", sub: "School, practice, and a body still growing." },
    { id: "club", title: "Club Or Travel Team", sub: "Training and competing outside a school season." },
    { id: "recreational", title: "Training On My Own", sub: "Your own plan, your own schedule, no team calendar." },
    { id: "masters", title: "Masters Athlete", sub: "Competing around work and everything else." },
  ];

  const PHASES = [
    { id: "preseason", label: "Preseason" },
    { id: "inseason", label: "In Season" },
    { id: "postseason", label: "Postseason" },
    { id: "offseason", label: "Off Season" },
  ];

  /* Adults are advised seven hours or more, and teenagers eight to ten, so the
     choices and the default move with who is using it. */
  const GOALS = [
    { minutes: 420, label: "7 h" },
    { minutes: 450, label: "7.5 h" },
    { minutes: 480, label: "8 h" },
    { minutes: 510, label: "8.5 h" },
    { minutes: 540, label: "9 h" },
  ];

  /* The five scored items of the Athlete Sleep Screening Questionnaire (Bender and
     colleagues, 2018, CC BY 4.0), in its own order and scoring. The first hours
     option reads "6 Hours Or Less" rather than the original "5 to 6 hours" so that
     shorter sleepers have an answer; it scores the same, the highest. */
  const SLEEP_QUESTIONS = [
    { key: "hours", ask: "In the recent past, how many hours of actual sleep did you get a night?", options: ["6 Hours Or Less", "6 To 7 Hours", "7 To 8 Hours", "8 To 9 Hours", "More Than 9 Hours"] },
    { key: "satisfaction", ask: "How satisfied are you with the quality of your sleep?", options: ["Very Satisfied", "Somewhat Satisfied", "Neither", "Somewhat Dissatisfied", "Very Dissatisfied"] },
    { key: "latency", ask: "In the recent past, how long has it usually taken you to fall asleep?", options: ["15 Minutes Or Less", "16 To 30 Minutes", "31 To 60 Minutes", "Over An Hour"] },
    { key: "waking", ask: "How often do you have trouble staying asleep?", options: ["Never", "1–2 Nights A Week", "3–4 Nights A Week", "5–7 Nights A Week"] },
    { key: "medicine", ask: "In the recent past, how often have you taken medicine to help you sleep?", options: ["Never", "1–2 Times A Week", "3–4 Times A Week", "5–7 Times A Week"] },
  ];

  const BREATHING_QUESTIONS = [
    { key: "snore", ask: "Are you typically a loud snorer?" },
    { key: "apnea", ask: "Have you been told you choke, gasp, or stop breathing in your sleep?" },
  ];

  /* Moments the athlete already has. The time is only a starting suggestion. */
  const MOMENTS = [
    { id: "after_practice", title: "After Practice", sub: "While the day is still fresh.", time: "19:00" },
    { id: "after_class", title: "After Class Or Work", sub: "On the way home, or the first quiet minute.", time: "17:00" },
    { id: "after_dinner", title: "After Dinner", sub: "Once the day is mostly done.", time: "20:00" },
    { id: "before_bed", title: "Before Bed", sub: "The last thing before the phone goes down.", time: "22:00" },
  ];

  const isStudent = () => audience === "college" || audience === "highschool";

  function setStatus(el, tone, text) {
    el.className = `status-line${tone ? " " + tone : ""}`;
    el.textContent = text;
  }

  try {
    step = Math.min(LAST_SETUP_STEP, Math.max(0, Number(sessionStorage.getItem(STEP_KEY)) || 0));
  } catch {
    step = 0;
  }
  // Opened from About You, it always starts on the answers.
  if (editing) step = STEP.who;
  if (params.get("connected") || params.get("error")) step = STEP.body;

  /* ---------------- step rendering ---------------- */

  $("steps").innerHTML = Array.from({ length: LAST_SETUP_STEP + 1 }, () => "<span></span>").join("");

  function show(index) {
    step = index;
    try {
      /* The results screen is never remembered, so leaving and coming back
         reopens the flow rather than its last page. */
      if (step <= LAST_SETUP_STEP) sessionStorage.setItem(STEP_KEY, String(step));
      else sessionStorage.removeItem(STEP_KEY);
    } catch {
      /* the step just will not survive a reload */
    }

    steps.forEach((s, i) => (s.hidden = i !== step));
    document.querySelectorAll("#steps span").forEach((bar, i) => bar.classList.toggle("on", i <= Math.min(step, LAST_SETUP_STEP)));
    $("step-count").textContent = step > LAST_SETUP_STEP ? "All Done" : `Step ${WORDS[step]} Of ${TOTAL_LABEL}`;

    back.hidden = step === 0 || step > LAST_SETUP_STEP;
    skip.hidden = step < STEP.nights || step >= LAST_SETUP_STEP;
    next.hidden = step > LAST_SETUP_STEP;
    next.textContent = step === LAST_SETUP_STEP ? "Finish" : "Continue";
    $("nav-buttons").hidden = step > LAST_SETUP_STEP;

    /* Pads measure their own size when bound, so they are built the first time
       their step is actually on screen. */
    if (step === STEP.normal) renderNormalDay();

    Motion.swapIn(steps[step]);
    const heading = steps[step].querySelector("h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: Motion.reduced() ? "auto" : "smooth" });
  }

  /* An option list where one answer is chosen, used for every multiple choice in
     setup. Arrow keys move between options, the way a radio group should. */
  function choiceList(host, { name, options, selected, onPick }) {
    /* Options are plain strings or { title, sub }. Strings are checked for first,
       because every string has a built-in sub() method that would print as text. */
    const parts = (o) => (typeof o === "string" ? { title: o, sub: "" } : { title: o.title, sub: o.sub || "" });
    host.innerHTML = options.map((o, i) => `<button type="button" class="option" role="radio" data-choice="${M.esc(name)}" data-index="${i}"
        aria-checked="${i === selected}" aria-pressed="${i === selected}" tabindex="${i === (selected ?? 0) ? 0 : -1}">
        <span class="intro-dot" style="background:${i === selected ? "var(--primary)" : "var(--outline)"}" aria-hidden="true"></span>
        <span class="row-main"><span class="row-title">${M.esc(parts(o).title)}</span>${parts(o).sub ? `<span class="row-sub">${M.esc(parts(o).sub)}</span>` : ""}</span>
      </button>`).join("");
    const buttons = [...host.querySelectorAll(`[data-choice="${CSS.escape(name)}"]`)];
    const pick = (i, focus) => {
      onPick(i);
      buttons.forEach((b, j) => {
        const on = j === i;
        b.setAttribute("aria-checked", String(on));
        b.setAttribute("aria-pressed", String(on));
        b.tabIndex = on ? 0 : -1;
        b.querySelector(".intro-dot").style.background = on ? "var(--primary)" : "var(--outline)";
      });
      if (focus) buttons[i].focus();
    };
    buttons.forEach((b, i) => {
      b.addEventListener("click", () => pick(i));
      b.addEventListener("keydown", (e) => {
        const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (!move) return;
        e.preventDefault();
        pick(Math.max(0, Math.min(buttons.length - 1, i + move)), true);
      });
    });
  }

  /* ---------------- who you are ---------------- */

  function renderAudience() {
    choiceList($("audience-options"), {
      name: "audience",
      options: AUDIENCES,
      selected: AUDIENCES.findIndex((a) => a.id === audience),
      onPick: (i) => {
        audience = AUDIENCES[i].id;
        if (audience === "highschool" && sleepGoal < 480) sleepGoal = 540;
        renderGoals();
        renderNightLabels();
      },
    });
  }

  function renderPhases() {
    $("phase-chips").innerHTML = PHASES.map(
      (p) => `<button type="button" class="chip" data-phase="${p.id}" aria-pressed="${p.id === seasonPhase}">${p.label}</button>`
    ).join("");
    document.querySelectorAll("[data-phase]").forEach((b) =>
      b.addEventListener("click", () => {
        seasonPhase = b.dataset.phase;
        renderPhases();
      })
    );
  }

  /* ---------------- nights ---------------- */

  function renderNightLabels() {
    $("busy-title").textContent = isStudent() ? "School Nights" : "Work Nights";
  }

  function renderGoals() {
    $("goal-chips").innerHTML = GOALS.map(
      (g) => `<button type="button" class="chip" data-goal="${g.minutes}" aria-pressed="${g.minutes === sleepGoal}">${g.label}</button>`
    ).join("");
    document.querySelectorAll("[data-goal]").forEach((b) =>
      b.addEventListener("click", () => {
        sleepGoal = Number(b.dataset.goal);
        renderGoals();
        renderTimingLive();
      })
    );
    $("goal-note").textContent = audience === "highschool"
      ? "Teenagers are advised eight to ten hours, which is more than most schedules allow for."
      : "Adults are advised seven hours or more. Myaku measures your nights against whatever you set here.";
  }

  const toMin = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const span = (bed, wake) => {
    const b = toMin(bed);
    const w = toMin(wake);
    if (b == null || w == null) return null;
    const length = (w - b + 1440) % 1440;
    return length < 180 ? null : { length, mid: (b + length / 2) % 1440 };
  };
  const hm = (minutes) => {
    const m = Math.round(Math.abs(minutes));
    return Math.floor(m / 60) ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ""}` : `${m % 60} m`;
  };

  /* The same arithmetic the server uses for the results screen, said as soon as
     both nights are filled in, so the step gives something back on the spot. */
  function renderTimingLive() {
    const busy = span($("school-bed").value, $("school-wake").value);
    const free = span($("free-bed").value, $("free-wake").value);
    const el = $("timing-live");
    el.classList.remove("finding-good", "finding-warn");
    if (!busy || !free) {
      el.textContent = busy ? `That is ${hm(busy.length)} on busy nights. Add your free nights to compare.` : "";
      return;
    }
    const shiftBy = Math.round(((free.mid - busy.mid + 720 + 1440) % 1440) - 720);
    if (Math.abs(shiftBy) >= 60) {
      el.textContent = `Your sleep shifts ${hm(shiftBy)} ${shiftBy > 0 ? "later" : "earlier"} on free days, like crossing about ${Math.round(Math.abs(shiftBy) / 60)} time zones every weekend.`;
      el.classList.add("finding-warn");
    } else {
      el.textContent = "Your sleep keeps nearly the same timing on free days, which keeps your body clock steady.";
      el.classList.add("finding-good");
    }
  }
  ["school-bed", "school-wake", "free-bed", "free-wake"].forEach((id) => $(id).addEventListener("input", renderTimingLive));

  /* ---------------- how you sleep ---------------- */

  function renderSleepQuestions() {
    $("sleep-questions").innerHTML = SLEEP_QUESTIONS.map((q, i) => `<div class="card"${i ? ' style="margin-top:12px;"' : ""}>
        <p class="body" style="margin-bottom:10px;">${M.esc(q.ask)}</p>
        <div class="option-list compact tight" data-sleep="${q.key}" role="radiogroup" aria-label="${M.esc(q.ask)}"></div>
      </div>`).join("");
    SLEEP_QUESTIONS.forEach((q) =>
      choiceList(document.querySelector(`[data-sleep="${q.key}"]`), {
        name: "sleep-" + q.key,
        options: q.options,
        selected: sleepAnswers[q.key],
        onPick: (i) => (sleepAnswers[q.key] = i),
      })
    );

    $("breathing-questions").innerHTML = BREATHING_QUESTIONS.map((q) => `<div style="margin-top:10px;">
        <p class="body" style="margin-bottom:8px;">${M.esc(q.ask)}</p>
        <div class="segmented" role="group" aria-label="${M.esc(q.ask)}">
          <button type="button" data-yes="${q.key}" data-value="1" aria-pressed="${sleepAnswers[q.key] === 1}">Yes</button>
          <button type="button" data-yes="${q.key}" data-value="0" aria-pressed="${sleepAnswers[q.key] === 0}">No</button>
        </div>
      </div>`).join("");
    document.querySelectorAll("[data-yes]").forEach((b) =>
      b.addEventListener("click", () => {
        sleepAnswers[b.dataset.yes] = Number(b.dataset.value);
        document.querySelectorAll(`[data-yes="${b.dataset.yes}"]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      })
    );
  }

  /* ---------------- a normal day ---------------- */

  const band = (v, words) => words[v <= 2 ? 0 : v <= 4 ? 1 : v <= 6 ? 2 : v <= 8 ? 3 : 4];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  let normalSaved = null;

  function renderNormalDay() {
    if (pads.load) return;
    $("normal-load-host").innerHTML = M.padMarkup({
      id: "normal-load", tint: "strain",
      top: "My Call", bottom: "Not My Call", left: "Light Day", right: "Crushing Day",
      corners: { tl: "Easy, My Call", tr: "Hard, My Call", bl: "Easy, Not Mine", br: "Hard, Not Mine" },
      label: "How heavy is a normal day, and how much of it is your call?",
    });
    $("normal-mood-host").innerHTML = M.padMarkup({
      id: "normal-mood", tint: "affect", top: "Wired", bottom: "Calm", left: "Unpleasant", right: "Pleasant",
      label: "How does a normal day usually feel?",
    });
    $("normal-state-host").innerHTML = M.padMarkup({
      id: "normal-state", tint: "state", top: "Sharp", bottom: "Foggy", left: "Drained", right: "Recovered",
      label: "How do your body and head usually feel?",
    });

    pads.load = M.bindPad("normal-load", {
      xMin: 0, xMax: 10, yMin: 0, yMax: 10, step: 1,
      onChange: (load, control) => {
        $("normal-load-read").textContent = `${cap(band(load, ["a light day", "a manageable day", "a full day", "a heavy day", "a crushing day"]))}, ${
          band(control, ["with almost none of it your call", "with little of it your call", "with some of it your call", "with most of it your call", "all on your terms"])}.`;
        return load >= 6 && control <= 4 ? "var(--red)" : "var(--green)";
      },
    });
    pads.mood = M.bindPad("normal-mood", {
      onChange: (valence, arousal) => {
        $("normal-mood-read").textContent = M.affectPhrase(valence, arousal) + ".";
        return valence >= 0 ? "var(--green)" : arousal >= 0 ? "var(--orange)" : "var(--ch-cog)";
      },
    });
    pads.state = M.bindPad("normal-state", {
      xMin: 0, xMax: 10, yMin: 0, yMax: 10, step: 1,
      onChange: (recovery, focus) => {
        $("normal-state-read").textContent = `Your body feels ${band(recovery, ["drained", "tired", "okay", "fresh", "fully recovered"])} and your head feels ${
          band(focus, ["foggy", "slow", "okay", "clear", "sharp"])}.`;
        return focus <= 4 ? "var(--ch-cog)" : recovery <= 4 ? "var(--ch-auto)" : "var(--green)";
      },
    });

    /* An earlier answer, when this is opened again from About You. */
    if (normalSaved) {
      if (normalSaved.load != null && normalSaved.control != null) pads.load.set(normalSaved.load, normalSaved.control);
      if (normalSaved.valence != null && normalSaved.arousal != null) pads.mood.set(normalSaved.valence, normalSaved.arousal);
      if (normalSaved.recovery != null && normalSaved.focus != null) pads.state.set(normalSaved.recovery, normalSaved.focus);
    }
  }

  function normalDay() {
    if (!pads.load) return {};
    const load = pads.load.get();
    const mood = pads.mood.get();
    const state = pads.state.get();
    const out = {};
    if (load.x != null) Object.assign(out, { load: load.x, control: load.y });
    if (mood.x != null) Object.assign(out, { valence: mood.x, arousal: mood.y });
    if (state.x != null) Object.assign(out, { recovery: state.x, focus: state.y });
    return out;
  }

  /* ---------------- body data ---------------- */

  const CONNECT_MESSAGES = {
    denied: "The connection was cancelled, so nothing was shared.",
    state: "That connection attempt expired, so please try again.",
    exchange: "The provider did not complete the connection, so please try again.",
    "not-configured": "That provider is not set up yet. Data Sources walks you through it.",
  };

  async function renderConnect() {
    const banner = $("connect-banner");
    if (params.get("connected")) {
      banner.innerHTML = `<div class="banner ok">Connected. Your past data is importing in the background.</div>`;
    } else if (params.get("error")) {
      banner.innerHTML = `<div class="banner error">${M.esc(CONNECT_MESSAGES[params.get("error")] || "The connection did not complete, so please try again.")}</div>`;
    }

    let providers = [];
    try {
      ({ providers } = await M.api("/api/integrations"));
    } catch {
      return;
    }

    const oauth = providers.filter((p) => p.kind === "oauth");
    const option = ({ href, title, sub, dot, disabled }) => `
      <${disabled ? "div" : "a"} class="option" ${disabled ? 'aria-disabled="true"' : `href="${href}"`}>
        <span class="intro-dot" style="background:${dot}" aria-hidden="true"></span>
        <span class="row-main"><span class="row-title">${M.esc(title)}</span><span class="row-sub">${M.esc(sub)}</span></span>
        ${disabled ? "" : '<span class="chevron" aria-hidden="true"></span>'}
      </${disabled ? "div" : "a"}>`;

    /* A provider that is not set up yet links to the guided setup in Data Sources
       rather than sitting there greyed out. */
    $("connect-options").innerHTML = [
      ...oauth.map((p) =>
        option({
          href: p.available ? `/api/integrations/${p.id}/start?return=welcome` : `sources.html?setup=${p.id}&from=welcome`,
          title: p.connected ? `${p.label} Connected` : p.available ? `Connect ${p.label}` : `Set Up ${p.label}`,
          sub: p.connected
            ? "Connected. You can manage it later from Data Sources."
            : p.available
              ? p.id === "google" ? "For Fitbit Air, Fitbit, and Pixel Watch." : "Recovery, sleep, and heart rate variability."
              : "A one-time setup in Data Sources, about ten minutes, then connect.",
          dot: p.id === "whoop" ? "var(--ch-auto)" : "var(--ch-cog)",
          disabled: p.connected,
        })
      ),
      option({
        href: "sources.html?from=welcome",
        title: "Import From Apple Health",
        sub: "Upload the export file from the Health app on your iPhone.",
        dot: "var(--ch-psy)",
      }),
    ].join("");
  }

  /* ---------------- the check-in moment ---------------- */

  function renderMoments() {
    const options = MOMENTS.map((m) => ({ ...m, title: m.id === "after_class" && !isStudent() ? "After Work" : m.title }));
    choiceList($("moment-options"), {
      name: "moment",
      options,
      selected: MOMENTS.findIndex((m) => m.id === moment),
      onPick: (i) => {
        moment = MOMENTS[i].id;
        let time = MOMENTS[i].time;
        /* Before bed means half an hour before the bedtime given two steps ago. */
        const bed = toMin($("school-bed").value);
        if (moment === "before_bed" && bed != null) {
          const t = (bed - 30 + 1440) % 1440;
          time = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
        }
        $("moment-time").value = time;
      },
    });
  }

  function saveMoment() {
    const time = $("moment-time").value;
    if (!moment && !time) return Promise.resolve();
    return M.api("/api/reminders/moment", { method: "POST", body: { anchor: moment, time, timezone: M.timezone() } }).catch(() => {});
  }

  const pushStatus = $("push-status");

  async function renderPush() {
    const blocked = M.push.blocker();
    const sub = await M.push.current().catch(() => null);
    if (sub) {
      setStatus(pushStatus, "ok", "Reminders are on for this device.");
      $("push-on").textContent = "Reminders Are On";
    } else if (blocked) {
      setStatus(pushStatus, "", blocked);
    }
  }

  $("push-on").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await saveMoment();
      await M.push.subscribe();
      await M.api("/api/reminders", { method: "POST", body: { enabled: true, timezone: M.timezone() } });
      setStatus(pushStatus, "ok", "Reminders are on. You can change the times from More.");
      btn.textContent = "Reminders Are On";
    } catch (err) {
      setStatus(pushStatus, "error", err.message);
      btn.disabled = false;
    }
  });

  /* ---------------- the calendar ---------------- */

  async function importCalendar(body) {
    const status = $("cal-status");
    setStatus(status, "", "Reading that calendar.");
    try {
      const r = await M.api("/api/calendar/import", { method: "POST", body });
      setStatus(status, "ok", `Imported ${r.count} entr${r.count === 1 ? "y" : "ies"}.`);
    } catch (err) {
      setStatus(status, "error", err.message);
    }
  }

  $("cal-import").addEventListener("click", () => {
    const url = $("cal-url").value.trim();
    if (!url) return setStatus($("cal-status"), "error", "Paste a calendar link first.");
    importCalendar({ url });
  });

  $("cal-file").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 5_000_000) return setStatus($("cal-status"), "error", "That file is too large to import.");
    importCalendar({ text: await file.text() });
    e.target.value = "";
  });

  /* ---------------- saving ---------------- */

  /* Saved as it goes rather than at the end, so an abandoned setup still leaves
     the app with something to compare against. */
  function saveSetup() {
    const t = (id) => $(id).value || null;
    return M.api("/api/setup", {
      method: "POST",
      body: {
        audience,
        seasonPhase,
        sport: $("sport").value.trim(),
        trainingDays: $("training-days").value || null,
        schoolBed: t("school-bed"),
        schoolWake: t("school-wake"),
        freeBed: t("free-bed"),
        freeWake: t("free-wake"),
        typicalBedtime: t("school-bed"),
        wakeTime: t("school-wake"),
        sleepGoalMinutes: sleepGoal,
        sleepAnswers: { ...sleepAnswers },
        normalDay: normalDay(),
      },
    }).catch(() => {});
  }

  /* ---------------- what setup gave back ---------------- */

  function result(title, lines, tone) {
    return `<div class="card result-card${tone ? " " + tone : ""}">
      <div class="card-title">${M.esc(title)}</div>
      ${lines.map((l) => `<p class="body" style="margin-top:6px;">${M.esc(l)}</p>`).join("")}
    </div>`;
  }

  function renderDayZero(start) {
    const z = start.dayZero || {};
    const cards = [];
    if (z.timing && z.timing.lines.length) {
      cards.push(result("Your Sleep Timing", z.timing.lines, z.timing.jetlagMinutes != null && Math.abs(z.timing.jetlagMinutes) >= 60 ? "warn" : ""));
    }
    if (z.sleep && z.sleep.band) {
      const lines = [`${z.sleep.score} out of ${z.sleep.max}. ${z.sleep.advice}`];
      if (z.sleep.breathing) lines.push("Loud snoring or pauses in breathing are worth raising with a doctor, whatever the score.");
      cards.push(result(z.sleep.label, lines, z.sleep.band === "none" ? "good" : "warn"));
    } else if (z.sleep && z.sleep.breathing) {
      cards.push(result("Worth A Doctor's Check", ["Loud snoring or pauses in breathing are worth raising with a doctor."], "warn"));
    }
    if (z.normal) cards.push(result("Your Starting Point", [z.normal.line], ""));
    if (!cards.length) {
      cards.push(result("Nothing Yet", ["You skipped the questions these come from. Answer them any time in More, under About You, and they appear here."], ""));
    }
    $("day-zero").innerHTML = cards.join("");

    const l = start.ladder;
    if (l) {
      $("ladder-count").textContent = `${l.done} of ${l.total} done`;
      $("ladder-bar").innerHTML = l.rungs.map((r) => `<span class="${r.done ? "on" : ""}" title="${M.esc(r.title)}"></span>`).join("");
    }
  }

  async function finish() {
    await saveSetup();
    await saveMoment();
    try {
      await M.api("/api/onboarding/complete", { method: "POST" });
    } catch {
      /* the api layer handles a signed-out session */
    }
    try {
      sessionStorage.removeItem(STEP_KEY);
    } catch {
      /* nothing to remove */
    }
    if (editing) {
      $("go-today").href = "more.html";
      $("go-today").querySelector(".row-title").textContent = "Back To More";
    }
    M.api("/api/start").then(renderDayZero).catch(() => {});
    show(STEP.done);
  }

  /* ---------------- navigation ---------------- */

  next.addEventListener("click", async () => {
    if (step === LAST_SETUP_STEP) {
      next.disabled = true;
      await finish();
      next.disabled = false;
      return;
    }
    /* The steps that collect answers save them before moving on. */
    if ([STEP.who, STEP.nights, STEP.sleep, STEP.normal].includes(step)) await saveSetup();
    if (step === STEP.moment) await saveMoment();
    show(step + 1);
  });

  back.addEventListener("click", () => show(Math.max(0, step - 1)));

  skip.addEventListener("click", () => {
    if (step === LAST_SETUP_STEP) return finish();
    show(step + 1);
  });

  /* ---------------- earlier answers ---------------- */

  M.api("/api/me")
    .then((me) => {
      const cal = me.calibration || {};
      if (cal.audience) audience = cal.audience;
      if (cal.season_phase) seasonPhase = cal.season_phase;
      if (cal.sleep_goal_minutes) sleepGoal = cal.sleep_goal_minutes;
      $("sport").value = cal.sport || "";
      $("training-days").value = cal.training_days ?? "";
      $("school-bed").value = cal.school_bed || cal.typical_bedtime || "";
      $("school-wake").value = cal.school_wake || cal.wake_time || "";
      $("free-bed").value = cal.free_bed || "";
      $("free-wake").value = cal.free_wake || "";
      const answers = { hours: cal.sleep_q_hours, satisfaction: cal.sleep_q_satisfaction, latency: cal.sleep_q_latency, waking: cal.sleep_q_waking, medicine: cal.sleep_q_medicine, snore: cal.sleep_q_snore, apnea: cal.sleep_q_apnea };
      Object.entries(answers).forEach(([k, val]) => { if (val != null) sleepAnswers[k] = val; });
      if (cal.base_load != null || cal.base_valence != null || cal.base_recovery != null) {
        normalSaved = {
          load: cal.base_load, control: cal.base_control, valence: cal.base_valence, arousal: cal.base_arousal,
          recovery: cal.base_recovery, focus: cal.base_focus,
        };
      }
      renderAudience();
      renderPhases();
      renderGoals();
      renderNightLabels();
      renderTimingLive();
      renderSleepQuestions();
      renderMoments();
    })
    .catch(() => {});

  M.api("/api/reminders")
    .then((r) => {
      const prefs = r.prefs || {};
      if (prefs.checkinAnchor) moment = prefs.checkinAnchor;
      if (prefs.checkinTime) $("moment-time").value = prefs.checkinTime;
      renderMoments();
    })
    .catch(() => {});

  renderAudience();
  renderPhases();
  renderGoals();
  renderNightLabels();
  renderSleepQuestions();
  renderMoments();
  renderConnect();
  renderPush();
  show(step);
})();
