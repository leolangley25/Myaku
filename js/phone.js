/* Myaku — on your iPhone.
 *
 * Three situations, each with its own next step. On the computer, the page shows
 * the code to scan once `npm run phone` has opened a tunnel, or the command to
 * open one. In Safari on the phone, it shows how to add Myaku to the Home Screen.
 * Inside the Home Screen app, it says so and points at reminders.
 */

(function () {
  M.boot("more");

  const $ = (id) => document.getElementById(id);
  const host = $("phone-state");

  const steps = (items) => `<ol class="setup-steps">${items.map((t) => `<li><span>${t}</span></li>`).join("")}</ol>`;

  function copyButton(text, label) {
    const id = "copy-" + Math.random().toString(36).slice(2, 8);
    setTimeout(() => {
      const b = document.getElementById(id);
      if (!b) return;
      b.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(text);
          b.textContent = "Copied";
        } catch {
          b.textContent = "Select It";
        }
        setTimeout(() => (b.textContent = label), 1600);
      });
    });
    return `<button type="button" class="btn btn-tinted btn-sm" id="${id}">${label}</button>`;
  }

  function render(info) {
    const installed = M.push.installed();
    const iphone = M.push.ios();

    if (installed) {
      host.innerHTML = `<div class="card result-card good">
        <div class="card-title">You Are In The App</div>
        <p class="body">This is the Home Screen version of Myaku, with its own sign-in and full screen.</p>
        <a class="btn btn-tinted btn-block" href="reminders.html" style="margin-top:14px;">Turn On Reminders</a>
      </div>`;
      return;
    }

    if (iphone || info.onPhoneNow) {
      host.innerHTML = `<div class="card">
        <div class="card-title">Add It To Your Home Screen</div>
        ${steps([
          "Tap the Share button at the bottom of Safari.",
          "Scroll down and tap <strong>Add to Home Screen</strong>, then Add.",
          "Open Myaku from the new icon, and sign in there. It keeps its own sign-in, separate from Safari.",
          "Turn on reminders from inside that app, which is the only place iPhone allows them.",
        ])}
      </div>`;
      return;
    }

    if (info.url) {
      host.innerHTML = `<div class="card">
        <div class="card-title">Scan With Your iPhone Camera</div>
        <div class="qr-box">${info.qr}</div>
        <div class="copy-row" style="margin-top:12px;"><code>${M.esc(info.url)}</code>${copyButton(info.url, "Copy")}</div>
        ${steps([
          "Open the Camera on your iPhone and point it at the code, then tap the link.",
          "In Safari, tap Share, then <strong>Add to Home Screen</strong>.",
          "Open Myaku from the new icon and sign in.",
        ])}
        <p class="footnote secondary" style="margin-top:10px;">Opened ${M.ago(info.startedAt)}. It works while the tunnel window on this computer stays open.</p>
      </div>`;
      return;
    }

    host.innerHTML = `<div class="card">
      <div class="card-title">Open A Tunnel From This Computer</div>
      <p class="body">Your phone needs a secure address that reaches this computer. One command opens it and shows a code to scan.</p>
      ${steps([
        `Install the tunnel tool once.<span class="copy-row" style="margin-top:8px;"><code>winget install --id Cloudflare.cloudflared</code>${copyButton("winget install --id Cloudflare.cloudflared", "Copy")}</span>`,
        `Stop the server if it is running, then start it with the tunnel instead.<span class="copy-row" style="margin-top:8px;"><code>npm run phone</code>${copyButton("npm run phone", "Copy")}</span>`,
        "Come back to this page and the code to scan appears here.",
      ])}
      <button class="btn btn-filled btn-block" id="phone-refresh" style="margin-top:14px;">Check Again</button>
    </div>`;
    $("phone-refresh").addEventListener("click", load);
  }

  async function load() {
    try {
      render(await M.api("/api/phone"));
    } catch (err) {
      host.innerHTML = `<div class="card"><p class="status-line error">${M.esc(err.message)}.</p></div>`;
    }
  }

  load();
})();
