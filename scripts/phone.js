/* Myaku — open this server on your phone.
 *
 *   npm run phone
 *
 * Starts Myaku and a Cloudflare quick tunnel to it, so an iPhone can reach the
 * server on this computer over HTTPS, which Home Screen apps and notifications
 * need. Everything still runs here, including the journal model, so nothing
 * changes about where data lives. The phone simply reaches this computer.
 *
 * The tunnel's address is printed with a code to scan, and the More page in the
 * app shows the same code. It changes every time this starts, and it only works
 * while this computer is on and this window is open.
 *
 * Needs cloudflared, installed once:
 *   winget install --id Cloudflare.cloudflared
 */

const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const PORT = Number(process.env.PORT || 3000);
const URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

/* The tunnel arrives as a proxy, so the server has to trust its forwarded
   protocol and host, or every sign-in through it is refused as coming from the
   wrong origin. Set before the server is loaded, because it reads this once. */
process.env.TRUST_PROXY = process.env.TRUST_PROXY || "1";

/* A .js stand-in runs under Node, which is how the script is tested without
   installing cloudflared. */
const run = (bin, args, opts) => (/\.js$/.test(bin) ? [process.execPath, [bin, ...args], opts] : [bin, args, opts]);

function findCloudflared() {
  if (process.env.CLOUDFLARED_BIN) return process.env.CLOUDFLARED_BIN;
  const candidates = ["cloudflared"];
  if (process.platform === "win32") {
    candidates.push(
      "C:\\Program Files (x86)\\cloudflared\\cloudflared.exe",
      "C:\\Program Files\\cloudflared\\cloudflared.exe",
      path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links", "cloudflared.exe")
    );
  }
  for (const bin of candidates) {
    const probe = spawnSync(...run(bin, ["--version"], { stdio: "ignore", shell: false }));
    if (!probe.error && probe.status === 0) return bin;
  }
  return null;
}

const bin = findCloudflared();
if (!bin) {
  console.log("\ncloudflared is not installed, and it is what lets your phone reach this computer.\n");
  console.log("Install it once, then run npm run phone again:\n");
  console.log("  winget install --id Cloudflare.cloudflared\n");
  process.exit(1);
}

const { start } = require("../server/index.js");
const { dataDir } = require("../server/paths");
const marker = path.join(dataDir, "phone.json");
const forget = () => {
  try {
    fs.unlinkSync(marker);
  } catch {
    /* already gone */
  }
};

start(PORT);

const tunnel = spawn(...run(bin, ["tunnel", "--no-autoupdate", "--url", `http://localhost:${PORT}`], { stdio: ["ignore", "pipe", "pipe"] }));
let announced = false;

async function announce(url) {
  if (announced) return;
  announced = true;
  fs.writeFileSync(marker, JSON.stringify({ url, startedAt: new Date().toISOString() }), { mode: 0o600 });
  let code = "";
  try {
    code = await require("qrcode").toString(url, { type: "terminal", small: true });
  } catch {
    code = "";
  }
  console.log(`\nMyaku is reachable from your phone at:\n\n  ${url}\n`);
  if (code) console.log(code);
  console.log("On your iPhone: scan the code with the Camera, open it in Safari, tap Share, then Add to Home Screen.");
  console.log("Open Myaku from the new icon and sign in there. It keeps its own sign-in, separate from Safari.");
  console.log("The same code is in the app under More, Open On Your iPhone.");
  console.log("\nThis address changes every time this starts, and works while this window stays open.\n");
}

const watch = (stream) => {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer = (buffer + chunk.toString()).slice(-4000);
    const match = URL_PATTERN.exec(buffer);
    if (match) announce(match[0]);
  });
};
watch(tunnel.stdout);
watch(tunnel.stderr);

tunnel.on("exit", (code) => {
  forget();
  if (!announced) console.log(`\nThe tunnel stopped before it opened (exit code ${code}). Check your internet connection and try again.\n`);
  else console.log("\nThe tunnel closed, so your phone can no longer reach Myaku. Run npm run phone to open a new one.\n");
});

const stop = () => {
  forget();
  tunnel.kill();
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
process.once("exit", forget);
