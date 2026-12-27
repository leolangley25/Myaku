/* Myaku — Today.
 *
 * The first screen opens with the lion and one step, because "what should I do" is the
 * question a tired athlete actually has. Then what is left to log, where they are, and
 * the channels behind it. Each channel is a door into its own page rather than a number
 * to decode here, and each card names the part that moved it.
 *
 * A new athlete gets a different first answer — how close they are to a first
 * reading — because "Still Calibrating" on its own is a reason to close the app,
 * and a progress bar is a reason to come back.
 */

(function () {
  M.boot("today");

  const $ = (id) => document.getElementById(id);

  const ICON = {
    pvt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5"/></svg>',
    checkin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4.5 12.5l4.5 4.5 10-10"/></svg>',
    weekly: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    journal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 4h11a1 1 0 011 1v15H7a1 1 0 01-1-1V4z"/><path d="M9 9h6M9 13h6"/></svg>',
    tick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  };

  const SOURCE_LABELS = {
    whoop: "Whoop",
    google: "Google Health",
    apple_health: "your Apple Health export",
    csv: "your spreadsheet",
    manual: "your manual entries",
    demo: "the demo season",
  };

  const PAGES = { autonomic: "body.html", cognitive: "brain.html", psychological: "life.html" };
  // "Channel" means nothing on its own, so each card also names where its readings come from.
  const SOURCE_OF = { autonomic: "Wearable", cognitive: "Reaction Test", psychological: "Check-Ins" };

  $("date-line").textContent = M.prettyDate(M.todayKey());

  /* ---------------- where you are ---------------- */

  function nextUnlock(progress) {
    const need = progress.weeksNeeded;
    const started = Object.values(progress.channels).filter((c) => c.weeks > 0);
    if (!started.length) return "Start with any of the three below. Each one begins its own clock the day you first use it.";
    const remaining = Math.max(1, Math.min(...started.map((c) => (c.needed || need) - c.weeks)));
    return `Your first reading arrives in about ${remaining} more week${remaining === 1 ? "" : "s"}.`;
  }

  function renderLearning(progress) {
    const meter = (label, weeks, need = progress.weeksNeeded) => {
      const shown = Math.min(weeks, need);
      return `<div class="meter-row">
        <span class="meter-label">${M.esc(label)}</span>
        <span class="meter-count">${shown} of ${need} weeks</span>
        <div class="meter" role="progressbar" aria-label="${M.esc(label)} history" aria-valuemin="0" aria-valuemax="${need}" aria-valuenow="${shown}">
          <span style="width:${Math.round((shown / need) * 100)}%"></span>
        </div>
      </div>`;
    };
    $("state-line").innerHTML = `
      <p class="title-1">Learning Your Normal</p>
      <p class="body" style="margin-top:10px;opacity:0.85;">
        Myaku only ever compares you against yourself. Brain and Life need four weeks: three to learn your normal,
        and one to compare against it. Body needs two, because how much a week usually moves is borrowed until yours is known.
        Your readings below are real from the first day.
      </p>
      ${meter("Body", progress.channels.autonomic.weeks, progress.channels.autonomic.needed)}
      ${meter("Brain", progress.channels.cognitive.weeks)}
      ${meter("Life", progress.channels.psychological.weeks)}
      <p class="footnote" style="margin-top:16px;opacity:0.85;">${M.esc(nextUnlock(progress))}</p>`;
    Motion.swapIn($("state-line"));
  }

  /* The first three weeks. Where the engine has nothing to name yet, Today shows
     how far along the athlete is, what the next rung unlocks, and what Myaku can
     already say from where they started. Setup is counted as the first rungs on
     purpose: a task shown as underway is finished far more often than one that
     starts from zero. */
  function renderStart(start) {
    const l = start.ladder;
    const dayN = l.day >= 0 ? l.day + 1 : null;
    // Matched by key: the next rung arrives as its own copy, not the same object.
    const isNext = (r) => !!l.next && r.key === l.next.key;
    $("state-line").innerHTML = `
      <p class="eyebrow-small">${dayN ? (dayN <= 21 ? `Day ${dayN} Of 21` : "Still Building") : "Day One"}</p>
      <p class="title-1">${dayN && dayN > 21 ? "Building Your Normal" : "Your First Three Weeks"}</p>
      <p class="body" style="margin-top:10px;opacity:0.85;">
        Myaku compares you only against yourself. Until it has about three weeks of your own history, it reads you against where you started, and says so.
      </p>
      <div class="spread" style="margin-top:16px;">
        <span class="footnote secondary">${l.done} of ${l.total} done</span>
        <span class="footnote secondary">${dayN && dayN <= 21 ? `${21 - dayN} days to go` : ""}</span>
      </div>
      <div class="ladder-bar" aria-hidden="true">${l.rungs.map((r) => `<span class="${r.done ? "on" : ""}"></span>`).join("")}</div>
      <ol class="ladder-list" aria-label="Your First Three Weeks">${l.rungs.map((r) => `<li class="${r.done ? "done" : isNext(r) ? "next" : ""}">
        <span class="ladder-mark" aria-hidden="true">${r.done ? ICON.tick : ""}</span>
        <span class="row-main">
          <span class="row-title">${M.esc(r.title)}${r.done ? '<span class="sr-only"> (done)</span>' : ""}</span>
          ${isNext(r) && r.how ? `<span class="row-sub">${M.esc(r.how)}</span>` : ""}
        </span>
        ${isNext(r) && r.href ? `<a class="btn btn-tinted btn-sm" href="${r.href}">Start</a>` : ""}
      </li>`).join("")}</ol>`;
    Motion.swapIn($("state-line"));
  }

  function renderFirstWeek(start) {
    const w = start && start.firstWeek;
    $("first-week-section").hidden = !w;
    if (!w) return;
    const COLORS = { autonomic: "var(--ch-auto)", cognitive: "var(--ch-cog)", psychological: "var(--ch-psy)" };
    $("first-week-title").textContent = w.title;
    $("first-week-range").textContent = `${M.prettyDate(w.from)} to ${M.prettyDate(w.to)}${w.complete ? "." : ", still filling in."}`;
    $("first-week-rows").innerHTML = w.sections.length
      ? w.sections.map((sec) => `<div class="row" style="align-items:flex-start;">
          <span class="intro-dot" style="background:${COLORS[sec.channel]};margin-top:7px;" aria-hidden="true"></span>
          <span class="row-main"><span class="row-title">${M.esc(sec.title)}</span><span class="row-sub">${M.esc(sec.line)}</span></span>
        </div>`).join("")
      : `<div class="row"><span class="row-main"><span class="row-sub">Nothing logged in your first days yet.</span></span></div>`;
    $("first-week-sharpen").textContent = w.sharpen;
  }

  function renderFound(start) {
    const found = (start && start.discoveries) || [];
    $("found-section").hidden = !found.length;
    $("found-rows").innerHTML = found.map((line) => `<div class="row" style="align-items:flex-start;">
      <span class="row-main"><span class="row-sub" style="color:var(--on-surface);">${M.esc(line)}</span></span>
    </div>`).join("");
  }

  function renderState(d) {
    const s = d.state;
    /* A week with a channel missing is not a reading at all, so it says what to
       log rather than how far to trust a pattern it has not named. */
    const waiting = s.key === "waiting";
    $("state-line").innerHTML = `
      <p class="title-1">${M.esc(s.name)}</p>
      <p class="body" style="margin-top:10px;opacity:0.85;">${M.esc(s.detail)}</p>
      <div class="hstack" style="margin-top:16px;flex-wrap:wrap;gap:12px;">
        ${M.pill(waiting ? "Incomplete Week" : M.confidenceLabel(d.confidence), s.tone)}
        <a class="inline-link" href="method.html#patterns">What Patterns Mean</a>
      </div>
      ${waiting ? "" : `<p class="footnote secondary" style="margin-top:8px;">${M.esc(M.confidenceSentence(d.confidence))}</p>`}`;
    Motion.swapIn($("state-line"));
    $("support-section").hidden = !s.support;
  }

  /* ---------------- the lion and the one step ---------------- */

  /* One sentence per part, from the same place the channel cards take theirs. */
  function lionDetails(d) {
    const out = {};
    const part = { body: "autonomic", brain: "cognitive", life: "psychological" };
    Object.entries(part).forEach(([name, key]) => {
      const ch = (d && d.channels[key]) || {};
      if (ch.z == null || ch.current === false) return;
      const top = Channel.topPart(key, ch.parts, d.thresholds);
      out[name] = top ? top.worse : Explain.channelSentence(key, ch.z, d.thresholds);
    });
    return out;
  }

  async function renderCoach(d) {
    let plan;
    try {
      plan = await M.api("/api/plan/today");
    } catch {
      $("step").innerHTML = '<p class="step-how">Your step could not be loaded just now, so try again shortly.</p>';
      return;
    }
    const lion = Lion.mount($("lion"), { levels: plan.lion, details: lionDetails(d) });
    Coach.step($("step"), plan, { onPick: lion.nod, waiting: d && d.state && d.state.key === "waiting" ? d.state.guidance : null });

    const follow = $("follow-card");
    $("follow-section").hidden = !(plan.followUp || plan.win);
    if (plan.followUp) Coach.followUp(follow, plan.followUp);
    else if (plan.win) Coach.win(follow, plan.win);

    const drawExperiment = (e) => {
      $("experiment-section").hidden = !e;
      if (e) Coach.experiment($("experiment-card"), e, { compact: true, onChange: () => M.api("/api/plan/today").then((p) => drawExperiment(p.experiment)).catch(() => {}) });
    };
    drawExperiment(plan.experiment);
  }

  /* ---------------- getting started ---------------- */

  function renderChecklist(progress) {
    if (progress.confidence === "established") return;
    const c = progress.checklist;
    const items = [
      { done: c.bodyData, title: "Connect Body Data", sub: "A wearable, an Apple Health export, or a few nights by hand.", href: "sources.html" },
      { done: c.firstTest, title: "Take The Reaction Test", sub: "Three minutes, and the part a wearable cannot see.", href: "pvt.html" },
      { done: c.firstCheckin, title: "Do A Check-In", sub: "Under a minute, and only the first square is required.", href: "checkin.html" },
      { done: c.reminders, title: "Turn On Reminders", sub: "So consistency does not have to depend on memory.", href: "reminders.html" },
    ];
    const done = items.filter((i) => i.done).length;
    if (done === items.length) return;

    $("checklist-section").hidden = false;
    $("checklist-count").textContent = `${done} of ${items.length} done.`;
    $("checklist").innerHTML = items
      .map((i) => `<a class="check-item${i.done ? " done" : ""}" href="${i.href}">
        <span class="check-box" aria-hidden="true">${ICON.tick}</span>
        <span class="row-main">
          <span class="row-title">${M.esc(i.title)}${i.done ? '<span class="sr-only"> (done)</span>' : ""}</span>
          <span class="row-sub">${M.esc(i.sub)}</span>
        </span>
        <span class="chevron" aria-hidden="true"></span>
      </a>`)
      .join("");
  }

  /* ---------------- channels ---------------- */

  /* A ring shows how far a channel has moved; the sentence under it says which
     part moved it, so the card answers "why" before anyone has to tap through. */
  /* The week a channel's reading actually comes from. When nothing has been
     logged in the last seven days, the engine still shows the newest week it has,
     and calling that "the last seven days" would be untrue. */
  function staleSince(ch, anchor) {
    const points = (ch.points || []).filter((p) => p.z != null);
    if (!points.length || !anchor) return null;
    const latest = points[points.length - 1].week;
    const windowStart = M.shiftKey ? M.shiftKey(anchor, -6) : null;
    return windowStart && latest < windowStart ? latest : null;
  }

  /* A channel the engine cannot read yet shows its early reading instead: this
     week against where the athlete started, or their first values. */
  function renderChannels(d, start) {
    const el = $("channel-cards");
    const early = (start && start.early) || {};
    el.innerHTML = Object.entries(M.CHANNELS)
      .map(([key, meta]) => {
        const ch = d.channels[key] || {};
        const e = early[key];
        const useEarly = ch.z == null && e && e.status !== "none";
        const b = Explain.channelBand(key, ch.z, d.thresholds);
        const untouched = ch.z == null && !(ch.points || []).length && (!e || e.status === "none");
        const word = useEarly ? (e.status === "early" ? e.word : "First Readings") : untouched ? "Not Started" : b.word;
        const top = Channel.topPart(key, ch.parts, d.thresholds);
        const stale = staleSince(ch, d.anchor);
        const sub = useEarly
          ? `${e.line}${e.status === "early" ? " Early reading." : ""}`
          : ch.z == null
            ? "Nothing logged yet. Start this channel from the list above."
            : stale
              ? `Nothing new in seven days, so this is from the week starting ${M.prettyDate(stale)}.`
              : top ? top.worse : Explain.channelSentence(key, ch.z, d.thresholds);
        return `<a class="channel-card" href="${PAGES[key]}" aria-label="${M.esc(meta.label)}: ${M.esc(word)}. ${M.esc(sub)}">
          <span class="channel-card-ring" aria-hidden="true">${M.ring(ch.z, meta.color, 60)}</span>
          <span class="channel-card-main">
            <span class="channel-card-label" style="color:${meta.color}">${meta.label} <span class="channel-card-source">· ${SOURCE_OF[key]}</span></span>
            <span class="channel-card-word${useEarly && e.tone ? " tone-" + e.tone : ""}">${M.esc(word)}</span>
            <span class="channel-card-sub">${M.esc(sub)}</span>
          </span>
          <span class="chevron" aria-hidden="true"></span>
        </a>`;
      })
      .join("");

    M.animateRings(el);

    $("rings-note").textContent = {
      calibrating: "Early readings compare this week with where you started. Body fills in from its second week, and Brain and Life after about three weeks of your own.",
      provisional: "Each gauge shows your last seven days against your normal, and early readings can still shift.",
      established: "Each gauge shows your last seven days against your own normal. The top is typical, and further right means more strain.",
      paused: "Nothing new has arrived in the last seven days, so each gauge shows the last week it had.",
    }[d.confidence] || "";
  }

  /* The gaps, which are the only thing here that no single-channel app can
     tell you, so each one is named as well as stated. */
  function renderGaps(d) {
    const rows = Object.entries(d.gaps)
      .map(([key, value]) => ({ key, value, meaning: Explain.gapMeaning(key) }))
      .filter((g) => g.meaning.title && g.value != null && Math.abs(g.value) >= d.thresholds.gap);

    $("readings-section").hidden = !rows.length;
    $("readings-list").innerHTML = rows
      .map((g) => `<div class="row" style="align-items:flex-start;">
          <span class="row-main">
            <span class="row-title">${M.esc(g.meaning.title)}</span>
            <span class="row-sub">${M.esc(Explain.gapSentence(g.key, g.value, d.thresholds.gap))}</span>
          </span>
        </div>`)
      .join("");
  }

  /* ---------------- today ---------------- */

  /* What feeds the channels, straight after the step. Quieter than the step, since a
     day with nothing logged is still a day worth helping with. */
  async function renderActions(progress) {
    const journal = await M.api("/api/journal?date=" + M.todayKey()).catch(() => ({}));
    const w = progress.thisWeek;
    const hour = new Date().getHours();

    const tasks = [
      {
        key: "checkin", title: "Daily Check-In", href: "checkin.html", icon: ICON.checkin,
        sub: "Under a minute.", done: !!progress.today.checkin,
        /* Evenings are when a day can actually be rated. */
        weight: hour >= 16 ? 3 : 2,
      },
      {
        key: "pvt", title: "Reaction Test", href: "pvt.html", icon: ICON.pvt,
        sub: `Three minutes, ${w.pvt} of ${w.pvtTarget} this week.`,
        done: !!progress.today.pvt || w.pvt >= w.pvtTarget,
        weight: hour < 12 ? 3 : 1,
      },
      {
        key: "weekly", title: "Weekly Reflection", href: "weekly.html", icon: ICON.weekly,
        sub: "Once a week, about five minutes.", done: !!w.weekly,
        /* It only becomes the next thing late in the week. */
        weight: [0, 5, 6].includes(new Date().getDay()) ? 2.5 : 0.5,
      },
      {
        key: "journal", title: "Journal", href: "journal.html", icon: ICON.journal,
        sub: "Optional.", done: !!(journal.entry && journal.entry.content),
        weight: hour >= 20 ? 1.5 : 0.2,
      },
    ];

    const open = tasks.filter((t) => !t.done).sort((a, b) => b.weight - a.weight);
    const next = open[0];
    const others = tasks.filter((t) => t !== next);

    const pills = others
      .map((t) => `<a class="task-pill${t.done ? " done" : ""}" href="${t.href}">${M.esc(t.title)}</a>`)
      .join("");

    $("up-next").innerHTML = next
      ? `<a class="up-next-main" href="${next.href}">
           <span aria-hidden="true" style="display:grid;">${next.icon}</span>
           <span class="up-next-text">
             <span class="up-next-title">${M.esc(next.title)}</span>
             <span class="up-next-sub">${M.esc(next.sub)}</span>
           </span>
           <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
         </a>
         <div class="task-pills">${pills}</div>`
      : `<div class="up-next-done">
           <span class="tone-dot" style="background:var(--green)"></span>
           <span><strong>Done For Today</strong><br /><span class="footnote secondary">Everything that feeds your channels is in.</span></span>
         </div>
         <div class="task-pills">${pills}</div>`;
  }

  /* ---------------- tonight ---------------- */

  /* The same caffeine model the Caffeine page and the server use, so the number
     here always matches the one a tap away. */
  const doseLevel = (mg, elapsed) => (elapsed >= 0 ? mg * Math.min(1, elapsed / 0.75) * Math.pow(0.5, elapsed / 5) : 0);
  const hoursOf = (hhmm) => {
    const [h, m] = String(hhmm || "").split(":").map(Number);
    return (h || 0) + (m || 0) / 60;
  };
  const clock = (minutes) => {
    const v = ((Math.round(minutes) % 1440) + 1440) % 1440;
    const h = Math.floor(v / 60);
    return `${h % 12 || 12}:${String(v % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };

  async function renderTonight() {
    const [body, caffeine, insights] = await Promise.all([
      M.api("/api/body").catch(() => null),
      M.api("/api/caffeine").catch(() => null),
      M.api("/api/caffeine/insights").catch(() => null),
    ]);
    const tiles = [];
    let planned = null;

    if (body && body.hasData && body.sleep) {
      const s = body.sleep;
      let wake = null;
      try { wake = localStorage.getItem("myaku.wake." + M.todayKey()); } catch { /* private mode */ }
      if (!/^\d{2}:\d{2}$/.test(wake || "")) wake = s.timing ? s.timing.usualWake : "07:00";
      const wakeMinutes = hoursOf(wake) * 60;
      planned = wakeMinutes - s.inBedNeeded;
      tiles.push({ key: "In Bed By", val: clock(planned), sub: `To Wake At ${clock(wakeMinutes)}`, words: true });
      if (s.week.average != null) {
        tiles.push({ key: "Sleep This Week", val: Explain.duration(s.week.average), sub: `Goal ${Explain.duration(body.goal)}`, words: true });
      }
    }

    if (caffeine && insights) {
      const entries = caffeine.entries || [];
      const yesterday = insights.yesterday || [];
      const level = (hour) =>
        entries.reduce((t, e) => t + doseLevel(Number(e.mg), hour - hoursOf(e.logged_at)), 0) +
        yesterday.reduce((t, e) => t + doseLevel(Number(e.mg), hour + 24 - hoursOf(e.logged_at)), 0);
      /* The same bedtime as the tile beside it. Two different bedtimes on one card
         used to leave caffeine measured at a time the plan never mentioned. */
      let bedHour = insights.bedHour;
      if (planned != null) {
        bedHour = (((Math.round(planned) % 1440) + 1440) % 1440) / 60;
        if (bedHour < 12) bedHour += 24;
      }
      const atBed = Math.round(Math.max(...[0, 0.25, 0.5, 0.75].map((k) => level(bedHour + k))));
      const zone = atBed < 30 ? "Clear" : atBed < 75 ? "Borderline" : "High";
      tiles.push({ key: "Caffeine At Bedtime", val: `${atBed}<span class="stat-unit"> mg</span>`, sub: `${zone} At ${clock(bedHour * 60)}` });
    }

    $("tonight-section").hidden = !tiles.length;
    $("tonight-tiles").innerHTML = tiles.map((t) => `<div class="tile">
      <div class="tile-key">${t.key}</div>
      <div class="tile-val${t.words ? " words" : ""}">${t.val}</div>
      <div class="tile-sub">${t.sub}</div>
    </div>`).join("");
  }

  /* ---------------- wearable readings ---------------- */

  /* The raw numbers a wearable already shows, kept here because they are what most
     people want to look at first. The Body page reads them properly. */
  const SIGNALS = [
    {
      key: "sleep_minutes", label: "Sleep", color: "var(--ch-auto)",
      format: (v) => Explain.duration(v),
      compareOpts: {
        higherIsWorse: false, tolerance: 0.06,
        formatBase: (v) => Explain.duration(v),
        formatDelta: (v) => `${Math.round(v)} min`,
      },
    },
    {
      key: "sleep_efficiency", label: "Sleep Efficiency", color: "var(--ch-auto)",
      format: (v) => Math.round(v) + '<span class="unit">%</span>',
      compareOpts: { higherIsWorse: false, unit: "%", tolerance: 0.02 },
    },
    {
      key: "hrv_ms", label: "Heart Rate Variability", color: "var(--ch-cog)",
      format: (v) => Math.round(v) + '<span class="unit">ms</span>',
      compareOpts: { higherIsWorse: false, unit: " ms", tolerance: 0.06 },
    },
    {
      key: "rhr_bpm", label: "Resting Heart Rate", color: "var(--ch-psy)",
      format: (v) => Math.round(v) + '<span class="unit">bpm</span>',
      compareOpts: { higherIsWorse: true, unit: " bpm", tolerance: 0.03 },
    },
  ];

  async function renderSignals() {
    let days = [];
    try {
      ({ days } = await M.api("/api/metrics"));
    } catch {
      return;
    }

    const el = $("readings");
    if (!days || !days.length) {
      el.innerHTML = `<div style="grid-column:1/-1;">
        <p class="body">No body data yet.</p>
        <p class="footnote secondary" style="margin-top:6px;">
          Connect a wearable, import from Apple Health, or enter a few nights by hand. Any of them gives your Body channel a start.
        </p>
        <a class="btn btn-tinted" href="sources.html" style="margin-top:14px;">Connect Body Data</a>
      </div>`;
      $("signals-note").textContent = "";
      return;
    }

    const latest = days[days.length - 1];
    // The fourteen days before the latest one, which is the window a person
    // would themselves call "lately".
    const priorWindow = days.slice(Math.max(0, days.length - 15), days.length - 1);

    el.innerHTML = SIGNALS.map((s) => {
      const value = latest[s.key];
      const history = priorWindow.map((d) => d[s.key]).filter((v) => v != null);
      const cmp = Explain.compare(value, history, s.compareOpts);
      return `<div class="reading">
        <div class="reading-key">${M.esc(s.label)}</div>
        <div class="reading-val">${value == null ? "—" : s.format(value)}</div>
        <div class="reading-note ${cmp.tone}">${M.esc(cmp.sentence || (value == null ? "Not recorded that night." : "Not enough history to compare yet."))}</div>
        <div class="reading-spark" aria-hidden="true" data-spark="${s.key}" data-color="${s.color}"></div>
      </div>`;
    }).join("");

    el.querySelectorAll("[data-spark]").forEach((box) => {
      const key = box.getAttribute("data-spark");
      Charts.sparkline(box, { values: days.slice(-14).map((d) => d[key]), color: box.getAttribute("data-color") });
    });

    const stale = latest.date < M.shiftKey(M.todayKey(), -2);
    $("signals-note").textContent =
      `From ${SOURCE_LABELS[latest.source] || "your connected source"}, recorded ${M.prettyDate(latest.date)}. ` +
      (stale ? "Nothing newer has arrived, so check your connection in Data Sources." : "Each line is your last fourteen days.") +
      " Sleep efficiency is the share of your time in bed spent asleep.";
  }

  /* A wearable that has not synced in six hours is synced now, quietly, and the
     readings redraw when it lands. */
  async function refreshStaleSources(me) {
    const stale = (me.integrations || []).filter(
      (i) => ["whoop", "google"].includes(i.provider) && Date.now() - M.parseStamp(i.last_synced_at || "1970-01-01 00:00:00") > 6 * 60 * 60 * 1000
    );
    for (const source of stale) {
      try {
        await M.api(`/api/integrations/${source.provider}/sync`, { method: "POST" });
        renderSignals();
      } catch {
        /* the Data Sources page shows the error in full */
      }
    }
  }

  async function renderPhase() {
    try {
      const { phases } = await M.api("/api/phases");
      const t = M.todayKey();
      const active = phases.find((p) => p.start_date <= t && t <= p.end_date);
      if (!active) return;
      $("phase-section").hidden = false;
      $("phase-pill").innerHTML = M.pill(active.label, "warn");
      $("phase-note").textContent = "You marked this as a busy period, so a raised reading here is less surprising.";
    } catch { /* ignore */ }
  }

  /* The week ahead, but only when there is one worth naming. An empty calendar
     says nothing, and a quiet fortnight does not need a card. */
  async function renderSqueeze() {
    try {
      const season = await M.api("/api/schedule");
      if (!season.next) return;
      const counts = Object.entries(season.next.counts || {})
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([kind, n]) => `${n} ${kind}${n === 1 ? "" : "s"}`)
        .join(", ");
      $("squeeze-section").hidden = false;
      $("squeeze-body").innerHTML = `
        <p class="body">${M.esc(M.prettyDate(season.next.start))} to ${M.esc(M.prettyDate(season.next.end))}, with ${M.esc(counts)}.</p>
        <p class="footnote secondary" style="margin-top:8px;">That is heavier than your usual week. Nothing has happened yet, and knowing early is the point.</p>
        <a class="inline-link" href="schedule.html">See The Weeks Ahead</a>`;
    } catch {
      /* a calendar is optional, so silence is the right failure here */
    }
  }

  async function init() {
    let me;
    try {
      me = await M.api("/api/me");
    } catch {
      return;
    }
    if (!me.user.onboarded) {
      location.replace("welcome.html");
      return;
    }
    $("greeting").textContent = `${M.greeting()}, ${String(me.user.name).split(" ")[0]}`;

    renderSignals();
    renderTonight();
    renderPhase();
    renderSqueeze();

    try {
      const [d, progress, start] = await Promise.all([
        M.api("/api/divergence"), M.api("/api/progress"), M.api("/api/start").catch(() => null),
      ]);
      if (d.state) renderState(d);
      else if (start) renderStart(start);
      else renderLearning(progress);
      renderCoach(d);
      /* The ladder covers what the old checklist did, so it only shows without one. */
      if (!start) renderChecklist(progress);
      renderFirstWeek(start);
      renderFound(start);
      renderChannels(d, start);
      renderGaps(d);
      renderActions(progress);
    } catch {
      $("state-line").textContent = "Your channels could not be loaded just now, so try again shortly.";
      renderCoach(null);
    }

    refreshStaleSources(me);
  }

  init();
})();
