/* Myaku — the lion.
 *
 * One figure that carries the whole week. His body is the Body channel: how he stands,
 * how full the mane is, where the tail sits. His eyes and the mist are Brain. The pack
 * on his back is Life, because life is what you carry. The hill in front of him is the
 * calendar. Every part answers to a tap.
 *
 * He is never shown as ill or defeated. The heaviest version is a tired lion who is
 * still standing, because that is what the data can honestly say.
 *
 * Levels run 0 to 4, set by the server from the same bars the engine uses. Null means
 * nothing to go on yet, and is drawn as an ordinary day.
 */

const Lion = (() => {
  const PARTS = {
    brain: { label: "Brain", color: "var(--ch-cog)", carries: "His eyes and the mist are your reaction test.", href: "brain.html", more: "See Your Brain" },
    life: { label: "Life", color: "var(--ch-psy)", carries: "His pack is everything you carry through a week.", href: "life.html", more: "See Your Life" },
    body: { label: "Body", color: "var(--ch-auto)", carries: "His stance and mane are your sleep and your heart.", href: "body.html", more: "See Your Body" },
    ahead: { label: "Ahead", color: "var(--primary)", carries: "The hill is the next seven days on your calendar.", href: "schedule.html", more: "See The Weeks Ahead" },
  };

  const WORDS = {
    body: ["Fresher Than Usual", "Typical For You", "Carrying Extra Load", "Carrying Heavy Load", "Carrying Heavy Load"],
    brain: ["Sharper Than Usual", "Typical For You", "Slower Than Usual", "Much Slower Than Usual", "Much Slower Than Usual"],
    life: ["Lighter Than Usual", "Typical For You", "Heavier Than Usual", "Much Heavier Than Usual", "Much Heavier Than Usual"],
    ahead: ["A Quiet Week", "An Ordinary Week", "A Busy Week", "A Steep Week", "A Very Steep Week"],
  };
  const NONE = { body: "No Reading Yet", brain: "No Reading Yet", life: "No Reading Yet", ahead: "Nothing On The Calendar" };

  const at = (level) => (level == null ? 1 : Math.max(0, Math.min(4, level)));
  const word = (part, level) => (level == null ? NONE[part] : WORDS[part][at(level)]);

  const MANE_A = ["#C9772A", "#B06E2A", "#93653C", "#7D5E45", "#6A5A4E"];
  const MANE_B = ["#A35B1C", "#8A531F", "#74502F", "#64503F", "#56504A"];
  const TUFTS = [
    "216,88 216,98", "216,98 220.3,116.3", "220.3,116.3 203.5,115.7", "203.5,115.7 192,128",
    "192,128 180.5,115.7", "180.5,115.7 163.7,116.3", "163.7,116.3 164.3,99.5", "164.3,99.5 152,88",
    "152,88 164.3,76.5", "164.3,76.5 163.7,59.7", "163.7,59.7 180.5,60.3", "180.5,60.3 192,48",
    "192,48 203.5,60.3", "203.5,60.3 220.3,59.7", "220.3,59.7 216,78", "216,78 216,88",
  ];

  const poly = (points, fill, extra = "") => `<polygon points="${points}" fill="${fill}"${extra}/>`;

  function markup() {
    return `<svg class="lion-svg" viewBox="0 -14 300 254" role="img">
      <g class="lion-sky">
        <circle class="lion-orb" cx="58" cy="34" r="22"/>
        <circle class="lion-star" cx="112" cy="20" r="1.4"/><circle class="lion-star" cx="150" cy="4" r="1.2"/>
        <circle class="lion-star" cx="252" cy="10" r="1.6"/><circle class="lion-star" cx="280" cy="52" r="1.1"/>
      </g>
      <g data-part="ahead">
        <g class="lion-hill"><polygon points="206,214 300,150 620,96 620,214"/><polyline points="206,214 300,150 620,96"/></g>
        <rect class="lion-earth" x="-400" y="214" width="1100" height="60"/>
        <line class="lion-ground" x1="-400" y1="214" x2="700" y2="214"/>
      </g>
      <g data-part="body" class="lion-legs">
        ${poly("88,132 104,134 102,172 108,212 94,212 90,174", "#8E5F2E")}
        ${poly("182,134 196,134 194,172 198,212 186,212 184,172", "#8E5F2E")}
        ${poly("100,136 122,136 116,172 122,212 106,212 104,174", "#B98543")}
        ${poly("196,132 214,128 210,172 214,212 200,212 200,172", "#B98543")}
      </g>
      <g class="lion-lift">
        <g data-part="body">
          <g class="lion-sway">
            <g class="lion-tail-up">${poly("80,112 50,100 40,88 44,86 54,96 82,106", "#B98543")}${poly("40,88 30,78 32,94 44,92", "#6E3F1E")}</g>
            <g class="lion-tail-down">${poly("80,120 60,140 52,160 56,162 64,144 84,126", "#B98543")}${poly("52,160 42,170 56,174 58,162", "#6E3F1E")}</g>
          </g>
          <g class="lion-breathe">
            ${poly("100,92 150,86 196,88 176,106 124,108", "#D9A55B")}${poly("74,108 100,92 124,108 104,126 78,136", "#C48E45")}
            ${poly("124,108 176,106 168,130 112,132", "#CC9650")}${poly("176,106 196,88 216,112 192,124 168,130", "#D3A057")}
            ${poly("192,124 216,112 208,140 180,142", "#A8743A")}${poly("104,126 112,132 168,130 180,142 150,148 96,144", "#E6C28A")}
            ${poly("78,136 104,126 96,144", "#A8743A")}
          </g>
        </g>
        <g data-part="life" class="lion-breathe">
          ${poly("118,90 128,89 132,146 122,146", "#3E4A55")}
          <g class="lion-pack">
            ${poly("-30,-2 -26,-36 24,-38 30,-2", "#4C6272")}${poly("-26,-36 24,-38 22,-22 -24,-20", "#5E7687")}
            <rect x="-3" y="-25" width="6" height="6" fill="#D8C9A8"/>${poly("24,-30 34,-26 34,-6 28,-4", "#3E5160")}
            <rect class="lion-item i1" x="-30" y="-50" width="52" height="12" rx="6" fill="#7D8C6A"/>
            <polygon class="lion-item i2" points="-18,-66 14,-68 16,-52 -16,-50" fill="#C27C5B"/>
            <ellipse class="lion-item i3" cx="0" cy="-76" rx="14" ry="8" fill="#8E7BB8"/>
          </g>
        </g>
        <g class="lion-head"><g class="lion-nod">
          <g data-part="body" class="lion-mane">${TUFTS.map((t, i) => `<polygon class="${i % 2 ? "mane-b" : "mane-a"}" points="192,88 ${t}"/>`).join("")}</g>
          <g data-part="brain">
            <g class="lion-ear">${poly("194,66 198,54 206,66", "#C48E45")}${poly("197,63 199,57 202,63", "#6E3F1E")}</g>
            ${poly("188,72 206,66 222,82 202,90", "#E8B868")}${poly("188,72 202,90 200,110 186,100", "#D9A55B")}
            ${poly("202,90 222,82 244,96 226,102", "#F2D7A4")}${poly("200,110 202,90 226,102 218,112", "#C48E45")}
            ${poly("218,112 226,102 240,104 230,114", "#E6C28A")}${poly("240,92 247,96 241,100", "#3B2416")}
            <path class="lion-brow" d="M208 78 L218 76"/>
            <g class="lion-eye"><g class="lion-blink">${poly("210,83 219,81 217,86", "#3B2416")}</g></g>
            <path class="lion-lid" d="M210 84 L219 84"/>
          </g>
        </g></g>
      </g>
      <g data-part="brain" class="lion-mist"><g class="lion-drift">
        <ellipse cx="206" cy="26" rx="26" ry="9"/><ellipse cx="236" cy="36" rx="20" ry="8"/><ellipse cx="182" cy="40" rx="15" ry="6"/>
      </g></g>
    </svg>`;
  }

  /* Levels become custom properties, and the stylesheet does the moving, so going from
     one week to another is a change of posture rather than a redraw. */
  function pose(host, levels) {
    const b = at(levels.body), c = at(levels.brain), p = at(levels.life), h = at(levels.ahead);
    const set = {
      "--lift": `${Math.max(0, b - 1) * 3}px`,
      "--tilt": `${Math.max(0, b - 1) * 5}deg`,
      "--mane": [1.08, 1, 0.94, 0.88, 0.82][b],
      "--mane-a": MANE_A[b], "--mane-b": MANE_B[b],
      "--tail-up": b >= 3 ? 0 : 1, "--tail-down": b >= 3 ? 1 : 0,
      "--breath": `${[4.6, 4.2, 3.8, 3.4, 3.2][b]}s`,
      "--eye": c <= 1 ? 1 : c === 2 ? 0.55 : 0, "--lid": c >= 3 ? 1 : c === 2 ? 0.45 : 0,
      "--mist": [0, 0, 0.35, 0.65, 0.9][c],
      "--pack": 0.8 + p * 0.1, "--i1": p >= 2 ? 1 : 0, "--i2": p >= 3 ? 1 : 0, "--i3": p >= 4 ? 1 : 0,
      "--hill": [0.02, 0.16, 0.45, 0.78, 1][h],
    };
    Object.entries(set).forEach(([k, v]) => host.style.setProperty(k, v));
    host.querySelector(".lion-svg").setAttribute("aria-label",
      `A lion showing your week. Body: ${word("body", levels.body)}. Brain: ${word("brain", levels.brain)}. Life: ${word("life", levels.life)}.`);
  }

  /* Draws the scene, its tap targets, and the strip under it that says what was tapped.
     `details` holds one plain sentence per part, taken from the athlete's own data. */
  function mount(host, { levels, details = {} }) {
    const known = ["body", "brain", "life"].some((k) => levels[k] != null);
    host.innerHTML = `
      <div class="lion-scene">
        ${markup()}
        ${Object.keys(PARTS).map((k) => `<button type="button" class="lion-hit ${k}" data-tap="${k}" aria-pressed="false" style="--c:${PARTS[k].color}" aria-label="${PARTS[k].label}: ${word(k, levels[k])}"><span class="lion-tag">${PARTS[k].label}</span></button>`).join("")}
        ${known ? '<button type="button" class="lion-compare" aria-pressed="false">See Your Usual</button>' : ""}
      </div>
      <div class="lion-read" aria-live="polite" hidden></div>`;

    const scene = host.querySelector(".lion-scene");
    const read = host.querySelector(".lion-read");
    const compare = host.querySelector(".lion-compare");
    let focus = null;
    pose(scene, levels);

    function show(part) {
      focus = focus === part ? null : part;
      if (focus) scene.dataset.focus = focus;
      else delete scene.dataset.focus;
      host.querySelectorAll("[data-tap]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tap === focus)));
      read.hidden = !focus;
      if (!focus) return;
      const p = PARTS[focus];
      read.style.setProperty("--c", p.color);
      read.innerHTML = `<p class="lion-read-word">${word(focus, levels[focus])}</p>
        <p class="lion-read-line">${details[focus] ? `${M.esc(details[focus])} ` : ""}${p.carries}</p>
        <a class="inline-link" href="${p.href}">${p.more}</a>`;
      if (focus === "brain") play(scene.querySelector(".lion-ear"), [{ rotate: "0deg" }, { rotate: "-14deg" }, { rotate: "6deg" }, { rotate: "0deg" }], 420);
    }
    host.querySelectorAll("[data-tap]").forEach((b) => b.addEventListener("click", () => show(b.dataset.tap)));

    /* The point of the whole app in one tap: this week beside your own ordinary one. */
    if (compare) compare.addEventListener("click", () => {
      const usual = compare.getAttribute("aria-pressed") !== "true";
      compare.setAttribute("aria-pressed", String(usual));
      compare.textContent = usual ? "Back To This Week" : "See Your Usual";
      pose(scene, usual ? { body: 1, brain: 1, life: 1, ahead: levels.ahead } : levels);
    });

    return { nod: () => play(scene.querySelector(".lion-nod"), [{ rotate: "0deg" }, { rotate: "9deg" }, { rotate: "-3deg" }, { rotate: "6deg" }, { rotate: "0deg" }], 900) };
  }

  function play(el, frames, duration) {
    if (!el || (typeof Motion !== "undefined" && Motion.reduced())) return;
    el.animate(frames, { duration, easing: "ease-in-out" });
  }

  return { mount, word, WORDS, PARTS };
})();
