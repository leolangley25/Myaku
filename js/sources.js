/* Myaku — data sources.
 *
 * Every route into the Body channel in one place: the two wearable providers,
 * the Apple Health export, a spreadsheet, and entry by hand. A provider that is
 * not configured on this server says so plainly rather than offering a button
 * that pretends to connect.
 */

(function () {
  M.boot("more");

  const params = new URLSearchParams(location.search);

  const LABELS = {
    whoop: "Whoop",
    google: "Google Health",
    apple_health: "Apple Health Export",
    csv: "Spreadsheet",
    manual: "Entered By Hand",
    demo: "Demo Season",
  };

  const BANNERS = {
    connected: (p) => ({ tone: "ok", text: `${LABELS[p] || "Provider"} connected. Your past months are importing now, which can take a minute.` }),
    denied: () => ({ tone: "error", text: "The connection was cancelled, so nothing was shared." }),
    state: () => ({ tone: "error", text: "That connection attempt expired, so please try again." }),
    exchange: () => ({ tone: "error", text: "The provider did not finish the connection, so please try again." }),
    "not-configured": () => ({ tone: "error", text: "That provider needs a one-time setup first. The guide below walks through it." }),
    unknown: () => ({ tone: "error", text: "That provider is not supported." }),
  };

  function renderBanner() {
    const key = params.get("connected") ? "connected" : params.get("error");
    if (!key || !BANNERS[key]) return;
    const { tone, text } = BANNERS[key](params.get("connected") || params.get("provider"));
    document.getElementById("banner").innerHTML = `<div class="banner ${tone}" role="status">${M.esc(text)}</div>`;
    if (params.get("from") === "welcome") return;
    history.replaceState(null, "", location.pathname);
  }

  /* ---------------- wearables ---------------- */

  /* The one-time developer setup each provider needs, walked through here rather
     than in a file. Each step links straight to the page it happens on. */
  const SETUP = {
    google: {
      intro: "Google only lets apps it knows read your Fitbit data, so Myaku needs its own key from Google. You do this once, in about ten minutes, and it is free. No app store is involved.",
      steps: [
        { text: "On your phone, open the Google Health app, sign in, and pair your Fitbit Air. Google requires this before any app can connect." },
        { text: "Open Google Cloud, create a project, and turn on the Google Health API.", link: "https://console.cloud.google.com/apis/library/health.googleapis.com", label: "Turn On The API" },
        { text: "On the Branding page, give the app a name and your email. Choose External when it asks who the app is for.", link: "https://console.cloud.google.com/auth/branding", label: "Open Branding" },
        { text: "On the Data Access page, add the Google Health scopes for sleep and for health metrics, read only.", link: "https://console.cloud.google.com/auth/scopes", label: "Open Data Access" },
        { text: "On the Clients page, create a client of type Web application, and add this exact address under Authorized Redirect URIs.", link: "https://console.cloud.google.com/auth/clients", label: "Open Clients", redirect: true },
        /* Published rather than left in Testing. In Testing, Google ends the
           connection every seven days; published, it lasts until revoked or left
           unused for about six months. Under 100 users there is no review. */
        { text: "On the Audience page, press Publish App. Google does not review an app used by fewer than 100 people, and publishing stops the connection ending every seven days.", link: "https://console.cloud.google.com/auth/audience", label: "Open Audience" },
        { text: "Copy the client ID and client secret Google shows you, and paste them below." },
      ],
      after: "When you connect, Google warns that it has not verified the app, because you made it yourself. Choose Advanced, then go on to your app. A connection made before you published still ends after seven days, so connect once more after publishing. If Google ever disconnects anyway, this page shows Needs Attention.",
    },
    whoop: {
      intro: "Whoop only lets apps it knows read your data, so Myaku needs its own key from Whoop. You do this once.",
      steps: [
        { text: "Sign in to the Whoop developer dashboard and create an app.", link: "https://developer-dashboard.whoop.com", label: "Open The Dashboard" },
        { text: "Give it the read scopes for recovery, sleep, cycles, and profile, plus offline access." },
        { text: "Add this exact address as its redirect address.", redirect: true },
        { text: "Copy the client ID and client secret, and paste them below." },
      ],
      after: "",
    },
  };

  let localBrowser = false;

  async function openSetup(id, host) {
    const guide = SETUP[id];
    if (!guide) return;
    let info;
    try {
      info = await M.api(`/api/integrations/${id}/setup`);
    } catch (err) {
      host.innerHTML = `<p class="status-line error">${M.esc(err.message)}.</p>`;
      return;
    }
    host.innerHTML = `
      <p class="body">${M.esc(guide.intro)}</p>
      <ol class="setup-steps">${guide.steps.map((st) => `<li>
        <span>${M.esc(st.text)}</span>
        ${st.redirect ? `<span class="copy-row"><code id="redirect-${id}">${M.esc(info.redirectUri)}</code>
          <button type="button" class="btn btn-tinted btn-sm" data-copy-redirect="${id}">Copy</button></span>` : ""}
        ${st.link ? `<a class="inline-link" href="${st.link}" target="_blank" rel="noopener">${M.esc(st.label)}</a>` : ""}
      </li>`).join("")}</ol>
      ${info.local
        ? `<label class="field-label" for="client-id-${id}">Client ID</label>
           <input class="field" id="client-id-${id}" autocomplete="off" spellcheck="false" placeholder="Paste It Here" />
           <label class="field-label" for="client-secret-${id}">Client Secret</label>
           <input class="field" id="client-secret-${id}" type="password" autocomplete="off" spellcheck="false" placeholder="Paste It Here" />
           <button class="btn btn-filled btn-block" style="margin-top:14px;" data-save-setup="${id}">Save And Continue</button>
           ${info.configuredBy === "app" ? `<button class="btn btn-gray btn-block" style="margin-top:10px;" data-clear-setup="${id}">Remove Saved Key</button>` : ""}`
        : `<p class="callout" style="margin-top:12px;">Saving the key only works in a browser on the computer that runs Myaku, so nobody can change it from a phone. Open <code>http://localhost:3000/sources.html</code> there to finish.</p>`}
      <p class="status-line" id="setup-status-${id}" aria-live="polite"></p>
      ${guide.after ? `<p class="footnote secondary" style="margin-top:10px;">${M.esc(guide.after)}</p>` : ""}`;

    host.querySelectorAll("[data-copy-redirect]").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(info.redirectUri);
          b.textContent = "Copied";
        } catch {
          const range = document.createRange();
          range.selectNodeContents(document.getElementById(`redirect-${id}`));
          getSelection().removeAllRanges();
          getSelection().addRange(range);
          b.textContent = "Selected";
        }
        setTimeout(() => (b.textContent = "Copy"), 1600);
      })
    );

    const status = document.getElementById(`setup-status-${id}`);
    const save = host.querySelector("[data-save-setup]");
    if (save) {
      save.addEventListener("click", async () => {
        const clientId = document.getElementById(`client-id-${id}`).value.trim();
        const clientSecret = document.getElementById(`client-secret-${id}`).value.trim();
        if (!clientId || !clientSecret) {
          status.className = "status-line error";
          status.textContent = "Paste both the client ID and the client secret.";
          return;
        }
        save.disabled = true;
        try {
          await M.api(`/api/integrations/${id}/setup`, { method: "POST", body: { clientId, clientSecret } });
          status.className = "status-line ok";
          status.textContent = "Saved. You can connect now.";
          params.delete("setup");
          load();
        } catch (err) {
          status.className = "status-line error";
          status.textContent = `${err.message}.`;
          save.disabled = false;
        }
      });
    }
    const clear = host.querySelector("[data-clear-setup]");
    if (clear) {
      clear.addEventListener("click", async () => {
        if (!confirm("Remove the saved key? Nobody will be able to connect until it is set up again.")) return;
        await M.api(`/api/integrations/${id}/setup`, { method: "DELETE" }).catch(() => {});
        load();
      });
    }
  }

  const WEARABLE_SUB = {
    whoop: "Recovery, sleep, and heart rate variability, over the Whoop v2 API.",
    google: "For Fitbit Air, Fitbit, and Pixel Watch, over the Google Health API.",
  };

  function wearableCard(p) {
    const status = !p.available
      ? "Needs a one-time setup before it can connect. Open the guide to walk through it."
      : p.connected
        ? p.last_error
          ? `Last sync failed: ${String(p.last_error).replace(/\.$/, "")}.`
          : `Connected. Last synced ${M.ago(p.last_synced_at)}${p.rows_imported != null ? `, ${p.rows_imported} nights updated` : ""}.`
        : WEARABLE_SUB[p.id];

    /* Google only accepts the redirect address registered in setup, which is the
       computer's own, so connecting happens there. The phone then reads the same
       connection, because the tokens live with the server. */
    const phoneNote = !localBrowser && p.available && !p.connected
      ? `<p class="footnote secondary" style="margin-top:10px;">Connect from the computer that runs Myaku. Your phone uses the same connection afterwards.</p>`
      : "";
    const actions = !p.available
      ? `<button class="btn btn-filled btn-block" style="margin-top:14px;" data-open-setup="${p.id}">Set Up ${M.esc(p.label)}</button>
         <div class="setup-host" id="setup-${p.id}" hidden></div>`
      : p.connected
        /* A failed sync is most often a connection the provider has ended, and
           connecting again replaces its tokens without losing any nights. */
        ? `${p.last_error ? `<a class="btn btn-filled btn-block" style="margin-top:14px;" href="/api/integrations/${p.id}/start">Connect Again</a>` : ""}
           <div class="grid-2" style="margin-top:${p.last_error ? 10 : 14}px;">
             <button class="btn btn-tinted" data-sync="${p.id}">Sync Now</button>
             <button class="btn btn-gray" data-disconnect="${p.id}">Disconnect</button>
           </div>`
        : `<a class="btn btn-filled btn-block" style="margin-top:14px;" href="/api/integrations/${p.id}/start">Connect ${M.esc(p.label)}</a>${phoneNote}
           ${p.configuredBy === "app" && localBrowser ? `<button class="btn btn-gray btn-block btn-sm" style="margin-top:10px;" data-open-setup="${p.id}">Change Setup</button>
           <div class="setup-host" id="setup-${p.id}" hidden></div>` : ""}`;

    return `<div class="card">
      <div class="spread">
        <p class="title-3">${M.esc(p.label)}</p>
        ${M.pill(!p.available ? "Setup Needed" : p.connected ? (p.last_error ? "Needs Attention" : "Connected") : "Not Connected",
          !p.available ? "" : p.connected ? (p.last_error ? "warn" : "good") : "info")}
      </div>
      <p class="status-line${p.last_error ? " error" : ""}">${M.esc(status)}</p>
      ${actions}
    </div>`;
  }

  function renderStored(providers, metricDays) {
    const rows = providers.filter((p) => p.connected || p.last_synced_at);
    document.getElementById("summary").textContent = metricDays
      ? `${metricDays} nights of body data stored so far.`
      : "No body data stored yet. Any source below gives your Body channel a start.";

    document.getElementById("stored").innerHTML = rows.length
      ? rows.map((p) => `<div class="row" style="align-items:flex-start;">
          <span class="row-main">
            <span class="row-title">${M.esc(LABELS[p.id] || p.id)}</span>
            <span class="row-sub">${p.last_synced_at ? `Updated ${M.ago(p.last_synced_at)}.` : "Connected, waiting for its first sync."}</span>
          </span>
          <button type="button" class="btn btn-danger btn-sm" data-remove="${p.id}">Remove</button>
        </div>`).join("")
      : `<div class="row"><span class="row-main"><span class="row-title secondary">Nothing stored yet.</span></span></div>`;
  }

  async function load() {
    let data;
    try {
      data = await M.api("/api/integrations");
    } catch {
      return;
    }
    localBrowser = !!data.local;
    const oauth = data.providers.filter((p) => p.kind === "oauth");
    document.getElementById("wearables").innerHTML = oauth.map(wearableCard).join("");
    renderStored(data.providers, data.metricDays);
    bindActions();
    /* Arriving from setup with a provider to set up opens its guide straight away. */
    const wanted = params.get("setup");
    const opener = wanted && document.querySelector(`[data-open-setup="${CSS.escape(wanted)}"]`);
    if (opener && !opener.dataset.opened) {
      opener.click();
      opener.scrollIntoView({ block: "start", behavior: Motion.reduced() ? "auto" : "smooth" });
    }
  }

  function bindActions() {
    document.querySelectorAll("[data-open-setup]").forEach((b) =>
      b.addEventListener("click", () => {
        const host = document.getElementById(`setup-${b.dataset.openSetup}`);
        if (!host) return;
        b.dataset.opened = "1";
        host.hidden = false;
        b.hidden = true;
        openSetup(b.dataset.openSetup, host);
      })
    );

    document.querySelectorAll("[data-sync]").forEach((b) =>
      b.addEventListener("click", async () => {
        b.disabled = true;
        b.textContent = "Syncing";
        try {
          const r = await M.api(`/api/integrations/${b.dataset.sync}/sync`, { method: "POST" });
          showBanner("ok", `Synced. ${r.stored} nights updated.`);
        } catch (err) {
          showBanner("error", err.message);
        }
        load();
      })
    );

    document.querySelectorAll("[data-disconnect]").forEach((b) =>
      b.addEventListener("click", async () => {
        const label = LABELS[b.dataset.disconnect];
        if (!confirm(`Disconnect ${label}? Your past nights stay, and nothing new will arrive.`)) return;
        await M.api(`/api/integrations/${b.dataset.disconnect}`, { method: "DELETE" }).catch(() => {});
        load();
      })
    );

    document.querySelectorAll("[data-remove]").forEach((b) =>
      b.addEventListener("click", async () => {
        const label = LABELS[b.dataset.remove];
        if (!confirm(`Remove ${label} and delete every night it provided? This cannot be undone.`)) return;
        try {
          const r = await M.api(`/api/integrations/${b.dataset.remove}?deleteData=1`, { method: "DELETE" });
          showBanner("ok", `Removed ${label}, along with ${r.removed} nights of its data.`);
        } catch (err) {
          showBanner("error", err.message);
        }
        load();
      })
    );
  }

  function showBanner(tone, text) {
    document.getElementById("banner").innerHTML = `<div class="banner ${tone}" role="status">${M.esc(text)}</div>`;
  }

  /* ---------------- apple health ---------------- */

  const appleStatus = document.getElementById("apple-status");
  const appleMeter = document.getElementById("apple-meter");

  function setStatus(el, tone, text) {
    el.className = `status-line${tone ? " " + tone : ""}`;
    el.textContent = text;
  }

  /* A plain XMLHttpRequest rather than fetch, because fetch cannot report upload
     progress, and an export of several hundred megabytes with no progress looks
     exactly like a frozen page. */
  function uploadAppleHealth(file) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/import/apple-health");
      // An iPhone often reports no type at all for a file from Files, so the name decides.
      xhr.setRequestHeader("Content-Type", /\.zip$/i.test(file.name) ? "application/zip" : "application/xml");
      xhr.setRequestHeader("X-Local-Date", M.todayKey());
      xhr.setRequestHeader("X-Timezone", M.timezone());
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.round((e.loaded / e.total) * 100);
        appleMeter.firstElementChild.style.width = pct + "%";
        appleMeter.setAttribute("aria-valuenow", String(pct));
        if (pct >= 100) setStatus(appleStatus, "", "Uploaded. Reading the records now.");
      };
      xhr.onload = () => {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          /* an empty or non-JSON body falls through to the generic message */
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data.error || "The import did not finish, so please try again."));
      };
      xhr.onerror = () => reject(new Error("The upload was interrupted, so please try again."));
      xhr.send(file);
    });
  }

  async function importApple(file) {
    if (!file) return;
    if (!/\.(zip|xml)$/i.test(file.name)) {
      return setStatus(appleStatus, "error", "Choose export.zip from the Health app, or the export.xml inside it.");
    }
    appleMeter.hidden = false;
    setStatus(appleStatus, "", `Uploading ${(file.size / 1048576).toFixed(1)} megabytes.`);
    try {
      const r = await uploadAppleHealth(file);
      setStatus(appleStatus, "ok", `Imported ${r.days} nights from ${r.records.toLocaleString()} records.`);
      load();
    } catch (err) {
      setStatus(appleStatus, "error", err.message);
    }
  }

  document.getElementById("apple-file").addEventListener("change", (e) => importApple(e.target.files[0]));

  const drop = document.getElementById("apple-drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("over")));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    importApple(e.dataTransfer.files[0]);
  });

  /* ---------------- spreadsheet ---------------- */

  const csvStatus = document.getElementById("csv-status");
  const csvImport = document.getElementById("csv-import");
  let csvRows = [];

  const ALIASES = {
    date: ["date", "day", "night"],
    hrv: ["hrv", "hrv_ms", "heart_rate_variability", "rmssd"],
    rhr: ["rhr", "rhr_bpm", "resting_heart_rate", "resting_hr"],
    sleepMinutes: ["sleep_minutes", "minutes_asleep", "sleep_min", "asleep_minutes"],
    sleepHours: ["sleep_hours", "hours_asleep", "sleep"],
    sleepEfficiency: ["sleep_efficiency", "efficiency", "sleep_quality"],
  };

  /* Enough CSV for the files people actually export: quoted fields, commas inside
     quotes, and either line ending. */
  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((f) => f.trim() !== ""));
  }

  function toMetricRows(table) {
    const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
    const col = (key) => header.findIndex((h) => ALIASES[key].includes(h));
    const idx = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, col(k)]));
    if (idx.date === -1) throw new Error("The file needs a column named date.");

    const num = (r, k) => {
      if (idx[k] === -1) return null;
      const v = Number(String(r[idx[k]] || "").trim());
      return String(r[idx[k]] || "").trim() === "" || !Number.isFinite(v) ? null : v;
    };

    return table.slice(1).map((r) => {
      const raw = String(r[idx.date] || "").trim();
      const parsed = /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : (() => {
        const d = new Date(raw);
        return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      })();
      const hours = num(r, "sleepHours");
      return {
        date: parsed,
        hrv: num(r, "hrv"),
        rhr: num(r, "rhr"),
        sleepMinutes: num(r, "sleepMinutes") ?? (hours != null ? hours * 60 : null),
        sleepEfficiency: num(r, "sleepEfficiency"),
      };
    }).filter((r) => r.date);
  }

  document.getElementById("csv-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    csvImport.hidden = true;
    if (!file) return;
    try {
      const table = parseCsv(await file.text());
      if (table.length < 2) throw new Error("That file has no rows under its header.");
      csvRows = toMetricRows(table);
      if (!csvRows.length) throw new Error("No rows had a date that could be read.");
      setStatus(csvStatus, "", `${csvRows.length} rows found, from ${csvRows[0].date} to ${csvRows[csvRows.length - 1].date}.`);
      csvImport.hidden = false;
    } catch (err) {
      setStatus(csvStatus, "error", err.message);
    }
  });

  csvImport.addEventListener("click", async () => {
    csvImport.disabled = true;
    try {
      const r = await M.api("/api/metrics", { method: "POST", body: { source: "csv", days: csvRows } });
      setStatus(csvStatus, "ok", `Imported ${r.stored} nights.${r.skipped ? ` ${r.skipped} rows were skipped because their values were implausible.` : ""}`);
      csvImport.hidden = true;
      load();
    } catch (err) {
      setStatus(csvStatus, "error", err.message);
    }
    csvImport.disabled = false;
  });

  /* ---------------- manual ---------------- */

  const mDate = document.getElementById("m-date");
  mDate.value = M.todayKey();
  mDate.max = M.todayKey();

  document.getElementById("m-save").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const status = document.getElementById("m-status");
    const val = (id) => {
      const s = document.getElementById(id).value.trim();
      return s === "" ? null : Number(s);
    };
    const hours = val("m-hours");
    const row = {
      date: mDate.value,
      sleepMinutes: hours != null ? hours * 60 : null,
      sleepEfficiency: val("m-eff"),
      hrv: val("m-hrv"),
      rhr: val("m-rhr"),
    };
    if (!row.date) return setStatus(status, "error", "Choose the date this night ended on.");
    if ([row.sleepMinutes, row.sleepEfficiency, row.hrv, row.rhr].every((v) => v == null)) {
      return setStatus(status, "error", "Fill in at least one of the four values.");
    }
    btn.disabled = true;
    try {
      const r = await M.api("/api/metrics", { method: "POST", body: { source: "manual", days: [row] } });
      if (!r.stored) throw new Error("Those values look implausible, so check them and try again.");
      setStatus(status, "ok", `Saved the night ending ${M.prettyDate(row.date)}.`);
      ["m-hours", "m-eff", "m-hrv", "m-rhr"].forEach((id) => (document.getElementById(id).value = ""));
      load();
    } catch (err) {
      setStatus(status, "error", err.message);
    }
    btn.disabled = false;
  });

  renderBanner();
  load();
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
})();
