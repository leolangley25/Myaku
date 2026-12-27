/* Myaku — light and dark.
 *
 * Loaded in the head of every page, before the stylesheet, so the right theme is set
 * before anything is painted and no page flashes the wrong one. Dark is the default,
 * because most check-ins happen late. The choice stays on this device: a phone by the
 * bed and a laptop in a library want different answers.
 */

const Theme = (() => {
  const KEY = "myaku.theme";
  const CHOICES = ["dark", "light", "device"];
  const BAR = { dark: "#0f1113", light: "#f6f2ea" };
  const system = window.matchMedia("(prefers-color-scheme: light)");

  function choice() {
    try {
      const saved = localStorage.getItem(KEY);
      return CHOICES.includes(saved) ? saved : "dark";
    } catch {
      return "dark";
    }
  }

  const resolve = (c) => (c === "device" ? (system.matches ? "light" : "dark") : c);
  const current = () => document.documentElement.dataset.theme || "dark";

  function apply() {
    const theme = resolve(choice());
    document.documentElement.dataset.theme = theme;
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = BAR[theme];
    window.dispatchEvent(new CustomEvent("myaku:theme", { detail: { theme, choice: choice() } }));
  }

  function set(next) {
    try {
      localStorage.setItem(KEY, CHOICES.includes(next) ? next : "dark");
    } catch {
      /* Private browsing: the page still changes, it just will not be remembered. */
      document.documentElement.dataset.theme = resolve(next);
      return;
    }
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !still && document.visibilityState === "visible") document.startViewTransition(apply);
    else apply();
  }

  const toggle = () => set(current() === "dark" ? "light" : "dark");

  system.addEventListener("change", () => choice() === "device" && apply());
  /* Another tab changed it. */
  window.addEventListener("storage", (e) => e.key === KEY && apply());

  apply();
  return { choice, current, set, toggle };
})();
