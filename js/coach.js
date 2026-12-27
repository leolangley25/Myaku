/* Myaku — the step card, the follow-up, and the experiment strip.
 *
 * One step a day, offered rather than ordered. The card always says why, from the
 * athlete's own data, always has another option, and always has a way to say no. The
 * server decides what to offer; this file only shows it and sends the answer back.
 */

const Coach = (() => {
  const esc = (s) => M.esc(s);
  const COLORS = { body: "var(--ch-auto)", brain: "var(--ch-cog)", life: "var(--ch-psy)", ahead: "var(--primary)" };

  const clock = (hhmm) => {
    const [h, m] = String(hhmm).split(":").map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };

  const head = (label, title) => `<p class="step-label">${esc(label)}</p><h2 class="step-title">${esc(title)}</h2>`;
  const post = (path, body) => M.api(path, { method: "POST", body });

  /* ---------------- why ---------------- */

  function why(plan, option) {
    const source = option.source
      ? `${option.evidence} · <a class="inline-link" href="${esc(option.source.url)}"${/^https/.test(option.source.url) ? ' target="_blank" rel="noopener"' : ""}>${esc(option.source.label)}</a>`
      : esc(option.evidence);
    return `<div class="step-why">
      <p class="step-why-title">Why This Step</p>
      <ul>${plan.evidence.map((e) => `<li style="--c:${COLORS[e.channel] || "var(--primary)"}">${esc(e.text)}</li>`).join("")}</ul>
      <p class="step-why-line">${esc(plan.why)}</p>
      <p class="footnote secondary">${source}</p>
    </div>`;
  }

  /* ---------------- today's step ---------------- */

  function step(host, data, { onPick = () => {}, waiting = null } = {}) {
    let { status, plan } = data;
    let shown = plan ? plan.pick || plan.options[0].id : null;
    let choosing = false;
    let remindable = data.remindable;
    let busy = false;

    const optionOf = (id) => plan.options.find((o) => o.id === id) || plan.options[0];
    const fail = (err) => {
      const line = host.querySelector(".status-line");
      if (line) { line.className = "status-line error"; line.textContent = err.message; }
    };

    async function send(body) {
      if (busy) return false;
      busy = true;
      try {
        const r = await post(`/api/plan/${plan.id}`, body);
        plan = r.plan;
        status = plan.status;
        remindable = r.remindable;
        choosing = false;
        draw(true);
        return true;
      } catch (err) {
        fail(err);
        return false;
      } finally {
        busy = false;
      }
    }

    const on = (sel, fn) => host.querySelectorAll(sel).forEach((el) => el.addEventListener("click", () => fn(el)));

    function draw(moved) {
      if (status === "offered") offered();
      else if (status === "picked") picked();
      else if (status === "dismissed") dismissed();
      else idle();
      if (moved) {
        const title = host.querySelector(".step-title");
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
        Motion.swapIn(host);
      }
    }

    function offered() {
      const o = optionOf(shown);
      const others = plan.options.filter((x) => x.id !== o.id);
      host.innerHTML = `
        ${head(`${o.momentLabel} · Your One Step`, o.title)}
        <p class="step-how">${esc(o.how)}</p>
        ${plan.evidence.length ? why(plan, o) : `<p class="footnote secondary" style="margin-top:14px;">${esc(plan.why)}</p>`}
        <div class="step-actions">
          <button type="button" class="btn btn-filled" data-do="pick">I Will Do This</button>
          ${others.length ? `<button type="button" class="btn btn-gray" data-do="other" aria-expanded="${choosing}">Pick Another</button>` : ""}
        </div>
        ${choosing ? `<div class="step-others" role="group" aria-label="Other Steps">${others.map((x) => `
          <button type="button" class="step-other" data-swap="${x.id}">
            <span class="row-title">${esc(x.title)}</span><span class="row-sub">${esc(x.how)}</span>
          </button>`).join("")}</div>` : ""}
        <button type="button" class="link-btn" data-do="dismiss">Not Today</button>
        <p class="status-line" aria-live="polite"></p>`;
      on('[data-do="pick"]', async () => { if (await send({ action: "pick", option: o.id })) onPick(); });
      on('[data-do="dismiss"]', () => send({ action: "dismiss" }));
      on('[data-do="other"]', () => { choosing = !choosing; draw(false); host.querySelector('[data-do="other"]').focus(); });
      on("[data-swap]", (el) => { shown = el.dataset.swap; choosing = false; draw(true); });
    }

    function picked() {
      const o = optionOf(plan.pick);
      if (plan.done === 1) {
        host.innerHTML = `${head("Done Today", o.title)}
          <p class="step-how">That is in. Your next readings will show whether it made a difference for you.</p>
          <div class="step-actions"><a class="btn btn-gray" href="plan.html">What Works For You</a></div>
          <p class="status-line" aria-live="polite"></p>`;
        return;
      }
      host.innerHTML = `
        ${head(`${o.momentLabel} · You Said Yes`, o.title)}
        <p class="step-how">${esc(o.how)}</p>
        <div class="step-remind">
          ${plan.remindAt
            ? `<p class="body">Reminder set for ${clock(plan.remindAt)}.</p><button type="button" class="link-btn" data-do="unremind">Remove It</button>`
            : `<label class="sr-only" for="step-time">Reminder Time</label>
               <input class="field" id="step-time" type="time" value="${esc(o.remindAt || "20:00")}" />
               <button type="button" class="btn btn-gray" data-do="remind">Set A Reminder</button>`}
        </div>
        ${plan.remindAt && !remindable ? '<p class="footnote secondary" style="margin-top:8px;">Reminders are off on every device, so <a class="inline-link" href="reminders.html">turn them on</a> to receive this.</p>' : ""}
        <div class="step-actions">
          ${o.link ? `<a class="btn btn-filled" href="${esc(o.link)}">Start It Now</a>` : ""}
          <button type="button" class="btn ${o.link ? "btn-gray" : "btn-filled"}" data-do="done">I Did It</button>
        </div>
        <button type="button" class="link-btn" data-do="undo">Change My Mind</button>
        <p class="status-line" aria-live="polite"></p>`;
      on('[data-do="done"]', () => send({ action: "done", done: true }));
      on('[data-do="undo"]', () => send({ action: "undo" }));
      on('[data-do="unremind"]', () => send({ action: "remind", at: null }));
      on('[data-do="remind"]', () => send({ action: "remind", at: host.querySelector("#step-time").value }));
    }

    function dismissed() {
      host.innerHTML = `${head("Not Today", "Left For Today")}
        <p class="step-how">Nothing else will be suggested until tomorrow.</p>
        <button type="button" class="link-btn" data-do="undo">Bring It Back</button>
        <p class="status-line" aria-live="polite"></p>`;
      on('[data-do="undo"]', () => send({ action: "undo" }));
    }

    /* The days with no step. Each one says why it is quiet, because an empty card reads
       as something broken. */
    function idle() {
      const tip = data.tip;
      const text = {
        quiet: ["Today", "Nothing To Fix Today", "Your week looks like your usual, so there is no step to take."],
        resting: data.reason === "passed"
          ? ["Today", "Taking A Quiet Day", "The last few steps were not for you, so Myaku is stepping back for a couple of days."]
          : ["Today", "Let It Land", "Your last step needs a day or so to show in your readings, so there is no new one yet."],
        blank: ["Today", "No Step Today", "Research mode leaves some days blank on purpose, and this may be one of them."],
        waiting: ["This Week", "A Few Readings Missing", "One part of your week has nothing in it yet, so there is no step to build on."],
        learning: ["Your First Weeks", "Getting To Know You", "Steps begin once Myaku knows your normal, or when your calendar shows a big day coming."],
      }[status] || ["Today", "Nothing To Fix Today", "There is no step to take today."];
      host.innerHTML = `${head(text[0], text[1])}
        <p class="step-how">${text[2]}</p>
        ${status === "waiting" && waiting && waiting.length ? `<ul class="guidance">${waiting.map((g) => `<li>${esc(g)}</li>`).join("")}</ul>` : ""}
        ${status === "quiet" && tip ? `<div data-tip><button type="button" class="link-btn" data-do="tip">Show Me An Idea</button></div>` : ""}
        <p class="status-line" aria-live="polite"></p>`;
      on('[data-do="tip"]', () => {
        host.querySelector("[data-tip]").innerHTML = `<div class="step-tip">
          <p class="row-title">${esc(tip.title)}</p><p class="row-sub">${esc(tip.how)}</p>
          <button type="button" class="btn btn-gray btn-sm" data-do="take">I Will Do This</button></div>`;
        on('[data-do="take"]', async () => {
          try {
            const r = await post("/api/plan/tip", {});
            plan = r.plan;
            status = plan.status;
            draw(true);
            onPick();
          } catch (err) { fail(err); }
        });
      });
    }

    draw(false);
  }

  /* ---------------- how it went ---------------- */

  /* Asked in two taps. The measured change comes after the answer, so the number does
     not decide it for them. */
  function followUp(host, item, { onDone = () => {} } = {}) {
    let done = item.done;
    const when = item.date === M.shiftKey(M.todayKey(), -1) ? "Yesterday's Step" : `Your Step On ${new Date(item.date + "T00:00:00").toLocaleDateString(undefined, { weekday: "long" })}`;
    const ask = async (body, next) => {
      try {
        await post(`/api/plan/${item.id}`, body);
        next();
      } catch (err) {
        host.querySelector(".status-line").textContent = err.message;
      }
    };
    const buttons = (list) => `<div class="step-actions tight">${list.map(([v, t]) => `<button type="button" class="btn btn-gray btn-sm" data-v="${v}">${t}</button>`).join("")}</div><p class="status-line" aria-live="polite"></p>`;

    function close(line) {
      host.innerHTML = `<p class="step-label">${when}</p><p class="body">${esc(line)}</p>${item.line && done === 1 ? `<p class="footnote secondary" style="margin-top:6px;">${esc(item.line)}</p>` : ""}`;
      Motion.swapIn(host);
      onDone();
    }
    function second() {
      host.innerHTML = `<p class="step-label">${when}</p><p class="title-3">Did It Help?</p><p class="footnote secondary">${esc(item.title)}</p>${buttons([["yes", "It Did"], ["unsure", "Not Sure"], ["no", "Not Really"]])}`;
      host.querySelectorAll("[data-v]").forEach((b) => b.addEventListener("click", () => {
        const helped = { yes: true, no: false }[b.dataset.v];
        ask({ action: "helped", helped }, () => close(b.dataset.v === "yes" ? "Good to know. It will come up sooner next time." : b.dataset.v === "no" ? "Good to know. It will come up less often." : "That is a fair answer. Your readings will add to it."));
      }));
    }
    if (done === 1) return second();
    host.innerHTML = `<p class="step-label">${when}</p><p class="title-3">Did You Do It?</p><p class="footnote secondary">${esc(item.title)}</p>${buttons([["yes", "I Did"], ["no", "Not This Time"]])}`;
    host.querySelectorAll("[data-v]").forEach((b) => b.addEventListener("click", () => {
      const yes = b.dataset.v === "yes";
      ask({ action: "done", done: yes }, () => {
        done = yes ? 1 : 0;
        if (yes) { second(); Motion.swapIn(host); } else close("No problem. Skipped days help show what the step really does.");
      });
    }));
  }

  function win(host, item) {
    host.innerHTML = `<p class="step-label">After Your Step</p><p class="title-3">${esc(item.title)}</p>
      ${item.line ? `<p class="body secondary" style="margin-top:4px;">${esc(item.line)}</p>` : ""}
      <a class="inline-link" href="plan.html">What Works For You</a>`;
  }

  /* ---------------- experiments ---------------- */

  function experiment(host, e, { onChange = () => {}, compact = false } = {}) {
    const cells = e.days.map((d) => {
      const state = d.on == null ? "ahead" : d.on ? "on" : "off";
      const word = d.on == null ? "Not Here Yet" : d.on ? (d.done ? "On, Done" : "On Day") : "Off Day";
      return `<span class="xp-day ${state}${d.done ? " done" : ""}${e.today && d.date === e.today.date ? " now" : ""}" title="${word}"></span>`;
    }).join("");
    const t = e.today;
    host.innerHTML = `
      <p class="step-label">Your Experiment${e.dayNumber ? ` · Day ${e.dayNumber} Of ${e.total}` : ""}</p>
      <p class="title-3">${esc(e.title)}</p>
      ${compact ? "" : `<p class="body secondary" style="margin-top:4px;">${esc(e.how || "")}</p>`}
      <div class="xp-days" role="img" aria-label="${e.dayNumber ? `Day ${e.dayNumber} of ${e.total}.` : `${e.total} days.`}">${cells}</div>
      <p class="body">${e.waiting ? "The last day is in, and the answer comes with your next reading."
        : !t ? "This one starts tomorrow, so there is nothing to do yet."
        : t.on ? (t.done ? "Done for today, so that one counts." : "Today is an on day, so give it a go.")
        : "Today is an off day, so do what you normally would."}</p>
      <div class="step-actions tight">
        ${t && t.on ? `<button type="button" class="btn btn-gray btn-sm" data-mark="${t.done ? "no" : "yes"}">${t.done ? "Undo That" : "I Did It"}</button>` : ""}
        ${compact ? '<a class="btn btn-gray btn-sm" href="plan.html">See Experiment</a>' : '<button type="button" class="btn btn-danger btn-sm" data-stop>Stop It</button>'}
      </div>
      <p class="status-line" aria-live="polite"></p>`;
    const act = async (body) => {
      try {
        const r = await post(`/api/experiments/${e.id}`, body);
        onChange(r.experiment);
      } catch (err) {
        host.querySelector(".status-line").textContent = err.message;
      }
    };
    const mark = host.querySelector("[data-mark]");
    if (mark) mark.addEventListener("click", () => act({ action: "mark", date: t.date, done: mark.dataset.mark === "yes" }));
    const stop = host.querySelector("[data-stop]");
    if (stop) stop.addEventListener("click", () => {
      if (stop.dataset.sure) return act({ action: "stop" });
      stop.dataset.sure = "1";
      stop.textContent = "Tap Again To Stop";
    });
  }

  return { step, followUp, win, experiment, clock };
})();
