/* Myaku — What Works.
 *
 * The answer to "does any of this help me", kept in one place: every step the athlete
 * has finished, what their readings did afterwards, and the experiments they have run on
 * themselves. Skipped steps are counted too, since a hard week often eases by itself.
 */

(function () {
  M.boot("today");

  const $ = (id) => document.getElementById(id);
  let design = "switch";

  const DONE = (r) => (r.date === M.todayKey() && r.status === "offered" ? "Today" : r.status === "dismissed" ? "Passed On" : r.status === "offered" ? "Not Picked" : r.done === 1 ? "Done" : r.done === 0 ? "Skipped" : "Picked");
  const RESULT = { helped: "It Helped", worse: "It Did Not Help", unclear: "No Clear Change" };

  function renderWorks(list) {
    $("works").innerHTML = list.length
      ? list.map((w) => `<div class="work-row">
          <span class="row-title">${M.esc(w.title)}</span>
          <span class="work-word ${w.verdict}">${w.label}</span>
          <span class="row-sub">${M.esc(w.line)}${w.tested ? ` ${M.esc(w.tested.line)}` : ""}</span>
        </div>`).join("")
      : '<div class="row"><span class="row-main"><span class="row-title">Nothing Here Yet</span><span class="row-sub">Finish a step from Today and it will show up here with what your readings did next.</span></span></div>';
  }

  function renderDesigns(designs) {
    $("designs").innerHTML = designs.map((d) => `<button type="button" class="step-other option" role="radio" aria-checked="${d.id === design}" aria-pressed="${d.id === design}" data-design="${d.id}">
      <span class="row-title">${d.label}</span><span class="row-sub">${d.note}</span></button>`).join("");
    document.querySelectorAll("[data-design]").forEach((b) => b.addEventListener("click", () => {
      design = b.dataset.design;
      renderDesigns(designs);
      document.querySelector(`[data-design="${design}"]`).focus();
    }));
  }

  function renderNext(list) {
    $("try-next").innerHTML = list.map((t) => `<div class="row" style="align-items:flex-start;">
      <span class="row-main">
        <span class="row-title">${M.esc(t.ask)}</span>
        <span class="row-sub">${M.esc(t.title)}${/[.]$/.test(t.title) ? "" : "."} Measured by ${M.esc(t.measure.toLowerCase())}.${t.needs ? ` ${t.needs}` : ""}</span>
      </span>
      <button type="button" class="btn btn-tinted btn-sm" data-start="${t.id}" ${t.ready ? "" : "disabled"} aria-label="Start: ${M.esc(t.title)}">${t.again ? "Run Again" : "Start"}</button>
    </div>`).join("");
    document.querySelectorAll("[data-start]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        await M.api("/api/experiments", { method: "POST", body: { action: b.dataset.start, design } });
        await load();
        $("running-section").scrollIntoView({ block: "center" });
      } catch (err) {
        b.disabled = false;
        $("try-status").className = "status-line error";
        $("try-status").textContent = err.message;
      }
    }));
  }

  function renderResearch(r) {
    $("research").checked = r.on;
    const line = $("research-line");
    line.hidden = !r.on && !r.held;
    line.textContent = r.enough
      ? `On days with a step, your readings moved ${Math.abs(r.difference).toFixed(1)} of your usual spread ${r.difference >= 0 ? "further the right way" : "less the right way"} than on blank days.`
      : `${r.given} ${r.given === 1 ? "day" : "days"} with a step and ${r.held} blank so far. It takes eight of each to compare.`;
  }

  $("research").addEventListener("change", async (e) => {
    try {
      await M.api("/api/plan/settings/research", { method: "POST", body: { enabled: e.target.checked } });
      load();
    } catch {
      e.target.checked = !e.target.checked;
    }
  });

  async function load() {
    let d;
    try {
      d = await M.api("/api/plan/works");
    } catch {
      $("works").innerHTML = '<p class="empty" style="padding:18px;">Your steps could not be loaded just now, so try again shortly.</p>';
      return;
    }
    $("running-section").hidden = !d.experiment;
    if (d.experiment) Coach.experiment($("running"), d.experiment, { onChange: load });
    $("next-section").hidden = !!d.experiment;
    renderWorks(d.works);
    renderDesigns(d.designs);
    renderNext(d.tryNext);

    $("finished-section").hidden = !d.finished.length;
    $("finished").innerHTML = d.finished.map((e) => `<div class="work-row">
      <span class="row-title">${M.esc(e.title)}</span>
      <span class="work-word ${e.verdict === "helped" ? "helping" : ""}">${RESULT[e.verdict] || "Finished"}</span>
      <span class="row-sub">${M.esc(e.line || "")}</span>
    </div>`).join("");

    $("recent-section").hidden = !d.recent.length;
    $("recent").innerHTML = d.recent.map((r) => `<div class="work-row">
      <span class="row-title">${M.esc(r.title)}</span>
      <span class="work-word">${DONE(r)}</span>
      <span class="row-sub">${M.esc(M.prettyDate(r.date))}. ${M.esc(r.line || "")}</span>
    </div>`).join("");
    renderResearch(d.research);
  }

  load();
})();
