/* Developer credentials for the wearable providers, set from inside the app.
 *
 * Connecting Google Health or Whoop needs an OAuth client that the person running
 * Myaku registers once with the provider. Before this, that meant editing .env and
 * restarting the server. Now Data Sources walks through it and stores the result
 * here, next to the database. Environment variables still win when both exist,
 * so a deployment configured the old way behaves exactly as before.
 *
 * The client secret is sealed with the same key as the OAuth tokens, so the file
 * on its own is not enough to use it. Saving is only allowed from a browser on the
 * computer running Myaku; see isLocalRequest.
 */

const fs = require("fs");
const path = require("path");

function createCredentials(dataDir, sealer) {
  const file = path.join(dataDir, "credentials.json");

  const read = () => {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8")) || {};
    } catch {
      return {};
    }
  };
  const write = (all) => fs.writeFileSync(file, JSON.stringify(all, null, 2), { mode: 0o600 });

  return {
    /* { id, secret } for a provider, or null when the app holds none. */
    get(provider) {
      const row = read()[provider];
      if (!row || !row.clientId || !row.clientSecret) return null;
      try {
        const secret = sealer.open(row.clientSecret);
        return secret ? { id: row.clientId, secret, savedAt: row.savedAt || null } : null;
      } catch {
        return null;
      }
    },
    set(provider, { clientId, clientSecret }) {
      const all = read();
      all[provider] = { clientId, clientSecret: sealer.seal(clientSecret), savedAt: new Date().toISOString() };
      write(all);
    },
    clear(provider) {
      const all = read();
      delete all[provider];
      write(all);
    },
  };
}

/* A request typed into a browser on the computer running Myaku: it arrives on the
   loopback interface and has not passed through any proxy or tunnel. A tunnel to
   the phone also connects from loopback, which is why the forwarding headers are
   checked as well as the address. */
function isLocalRequest(req) {
  const address = String((req.socket && req.socket.remoteAddress) || "");
  const loopback = address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
  const forwarded = ["x-forwarded-for", "x-forwarded-host", "forwarded", "cf-connecting-ip", "x-real-ip"].some((h) => req.get(h));
  return loopback && !forwarded;
}

module.exports = { createCredentials, isLocalRequest };
