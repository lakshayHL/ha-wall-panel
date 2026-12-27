// HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence
// Everything around the cards: page swipes, themes, wallpaper, weather effects, the theme/layout button and the
// idle clock. Only active on the wall-panel dashboard.
(() => {
  if (window.__wallPanel) return;
  window.__wallPanel = true;

  const C = window.WALL_PANEL;
  const BASE = C.base;                          // "/wall-panel/"
  const PAGES = C.pages;                        // swipe order
  const EDGE = 28;          // ignore swipes starting at the very screen edge (system gestures)
  const MIN_DX = 90;        // px
  const MAX_MS = 700;

  const pageName = () => (location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length).split("/")[0] : null);
  const onPanel = () => pageName() !== null;
  // index in PAGES (-1 = not on the panel); "echo" is the other home layout, so it counts as home
  const where = () => { const p = pageName(); return p === null ? -1 : PAGES.indexOf(p === "echo" ? "home" : p); };
  const navigate = (path, replace = false) => {
    history[replace ? "replaceState" : "pushState"](null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace } }));
  };
  // ---------- Themes: Light / Dark / Glass (+ Auto = light by day, dark at night) ----------
  const TOKENS = {
    light: { card: "rgba(255,255,255,0.68)", blur: "blur(22px) saturate(170%)", border: "1px solid rgba(255,255,255,0.55)",
             shadow: "0 1px 2px rgba(0,0,0,0.04), 0 8px 24px rgba(0,0,0,0.07)", text: "#1d1d1f", sub: "#6e6e73",
             fill: "rgba(0,0,0,0.05)", accent: "#F5A524", "accent-ink": "#fff", nav: "rgba(255,255,255,0.72)",
             pop: "rgba(246,246,248,0.88)", face: "rgba(255,255,255,0.9)", ink: "#1d1d1f" },
    dark:  { card: "rgba(30,30,33,0.58)", blur: "blur(22px) saturate(150%)", border: "1px solid rgba(255,255,255,0.07)",
             shadow: "0 1px 2px rgba(0,0,0,0.2), 0 12px 30px rgba(0,0,0,0.35)", text: "#f5f5f7", sub: "rgba(245,245,247,0.58)",
             fill: "rgba(255,255,255,0.08)", accent: "#F5A524", "accent-ink": "#1d1d1f", nav: "rgba(36,36,40,0.72)",
             pop: "rgba(28,28,31,0.90)", face: "rgba(255,255,255,0.06)", ink: "#f5f5f7" },
    glass: { card: "rgba(255,255,255,0.10)", blur: "blur(28px) saturate(160%)", border: "1px solid rgba(255,255,255,0.18)",
             shadow: "0 18px 40px -16px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.18)", text: "#fff", sub: "rgba(255,255,255,0.68)",
             fill: "rgba(255,255,255,0.14)", accent: "#FFC46B", "accent-ink": "#1d1d1f", nav: "rgba(255,255,255,0.16)",
             pop: "rgba(40,40,46,0.62)", face: "rgba(255,255,255,0.10)", ink: "#fff" },
  };
  const THEME_NAMES = { auto: "Auto", light: "Light", dark: "Dark", glass: "Glass" };
  const THEME_ICONS = { auto: "M12 3a9 9 0 1 0 0 18V3z", light: "M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10zm0-5v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.1 2.1m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1",
                        dark: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z", glass: "M4 4h16v16H4zM4 12h16M12 4v16" };
  const themeChoice = () => localStorage.getItem("panelTheme") || "light";
  function themeNow() {
    const c = themeChoice();
    if (c !== "auto") return c;
    try { return document.querySelector("home-assistant").hass.states["sun.sun"].state === "below_horizon" ? "dark" : "light"; }
    catch (e) { return "light"; }
  }
  // Bubble Card's one-off "pop-ups need to be migrated" notice: mark it as seen on every panel page
  try {
    for (const p of [...PAGES, "echo"]) localStorage.setItem(`bubble-card-legacy-popup-notice-${BASE.slice(1)}${p}`, "1");
  } catch (e) {}

  // anything interactive that uses horizontal drags itself
  const BLOCK = /SLIDER|INPUT|TEXTAREA|WA-INPUT|HA-TEXTFIELD|HA-SELECT|HISTORY-GRAPH|HA-CHART|STATE-HISTORY|FULL-CALENDAR/;
  const blocked = (path) => path.some((el) => {
    if (!el || !el.tagName) return false;
    if (BLOCK.test(el.tagName)) return true;
    const c = typeof el.className === "string" ? el.className : "";
    if (/slider|range|horizontal-buttons-stack|fc-/.test(c)) return true;
    return false;
  });

  function deepAll(root, sel, out = []) {
    root.querySelectorAll("*").forEach((e) => {
      if (e.matches && e.matches(sel)) out.push(e);
      if (e.shadowRoot) deepAll(e.shadowRoot, sel, out);
    });
    return out;
  }

  function rootSR() {
    try {
      const ha = document.querySelector("home-assistant");
      const main = ha.shadowRoot.querySelector("home-assistant-main");
      const panel = main.shadowRoot.querySelector("ha-panel-lovelace");
      return panel.shadowRoot.querySelector("hui-root").shadowRoot;
    } catch (e) { return null; }
  }
  // only the cards slide; the wallpaper layers behind stay put
  function viewEl() {
    const sr = rootSR();
    return sr && sr.querySelector("#view hui-view");
  }

  // Put the chosen wallpaper behind the view too, so nothing bright shows while the cards animate
  let lastBg = "";
  function syncBg() {
    const html = document.documentElement.style;
    if (!onPanel() || ["art", "clock", "echo"].includes(pageName())) { if (lastBg) { html.removeProperty("background"); lastBg = ""; } return; }
    let name = "silk";
    try {
      const st = document.querySelector("home-assistant").hass.states;
      const sel = st["input_select.panel_background"].state;
      name = sel === "Auto" ? st["sensor.panel_background_auto"].state : sel.toLowerCase().replace(/ /g, "-");
    } catch (e) {}
    // the chosen wallpaper, washed out (light) or darkened (dark, glass) so the cards stand out
    const th = themeNow();
    const css = th === "light" ? `linear-gradient(rgba(233,234,238,.62), rgba(233,234,238,.74)), url('/local/backgrounds/${name}.jpg') center / cover no-repeat #e9eaee`
      : th === "dark" ? `linear-gradient(rgba(12,12,14,.70), rgba(12,12,14,.80)), url('/local/backgrounds/${name}.jpg') center / cover no-repeat #111`
      : `linear-gradient(180deg, rgba(10,10,14,.42) 0%, rgba(10,10,14,.55) 100%), url('/local/backgrounds/${name}.jpg') center / cover no-repeat #0d0b0a`;
    const sr = rootSR();
    const vb = sr && sr.querySelector("#view hui-view-background");
    if (css === lastBg && (!vb || vb.style.background)) return;
    lastBg = css;
    html.setProperty("background", css, "important");
    if (vb) { vb.style.setProperty("background", css, "important"); vb.style.transition = "background 1.2s ease"; }
  }

  // What slides: the content sections only. The last section holds the wallpaper + nav bar and stays still.
  // (Panel views like Art have no sections: the whole view slides.)
  function movers() {
    const v = viewEl();
    if (!v) return [];
    const sv = v.querySelector("hui-sections-view");
    const c = sv && sv.shadowRoot && sv.shadowRoot.querySelector(".content");
    if (!c) return [v];
    const kids = [...c.children].filter((k) => k.tagName !== "STYLE" && k.tagName !== "TEMPLATE");
    return kids.slice(0, -1);
  }
  const anim = (els, frames, opts) => Promise.all(els.map((e) => {
    const a = e.animate(frames, opts);
    return a.finished.then(() => a, () => a);
  }));

  // Slide out -> switch page -> slide in. Frosted-glass blur is switched off while moving
  // (re-blurring every frame is what made it stutter on the tablet).
  let busy = false;
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  async function go(idx, dir) {
    if (busy) return;
    busy = true;
    const html = document.documentElement.style;
    let outs = [];
    try {
      syncBg();
      html.setProperty("--panel-blur", "none");
      const m = movers();
      m.forEach((e) => { e.style.willChange = "transform, opacity"; });
      outs = await anim(m, [{ transform: "translate3d(0,0,0)", opacity: 1 },
                            { transform: `translate3d(${-dir * 36}px,0,0)`, opacity: 0 }],
                        { duration: 140, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" });
      navigate(BASE + PAGES[idx]);
      await frame();
      outs.forEach((a) => a.cancel());
      m.forEach((e) => { e.style.willChange = ""; });
      const n = movers();
      n.forEach((e) => { e.style.willChange = "transform, opacity"; });
      await anim(n, [{ transform: `translate3d(${dir * 36}px,0,0)`, opacity: 0 },
                     { transform: "translate3d(0,0,0)", opacity: 1 }],
                 { duration: 260, easing: "cubic-bezier(.16,.84,.3,1)" });
      n.forEach((e) => { e.style.willChange = ""; });
    } finally {
      outs.forEach((a) => a.cancel());
      html.removeProperty("--panel-blur");
      busy = false;
      markNav();
    }
  }

  function markNav() {
    const i = where();
    if (i < 0) return;
    deepAll(document, ".bubble-button").forEach((b) => {
      const on = b.classList.contains(BASE.slice(1) + PAGES[i]);
      b.style.background = on ? "var(--pc-accent)" : "";
      b.style.borderColor = on ? "var(--pc-accent)" : "";
      b.style.color = on ? "var(--pc-accent-ink)" : "";
    });
  }

  let sx = 0, sy = 0, st = 0, ok = false;
  window.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    ok = e.touches.length === 1 && where() >= 0 && !location.hash &&
         t.clientX > EDGE && t.clientX < innerWidth - EDGE && !blocked(e.composedPath());
    sx = t.clientX; sy = t.clientY; st = Date.now();
  }, { passive: true, capture: true });

  window.addEventListener("touchend", (e) => {
    if (!ok) return;
    ok = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Date.now() - st > MAX_MS || Math.abs(dx) < MIN_DX || Math.abs(dx) < 2 * Math.abs(dy)) return;
    const w = where(); if (w < 0) return;
    const n = dx < 0 ? w + 1 : w - 1;
    if (n >= 0 && n < PAGES.length) go(n, dx < 0 ? 1 : -1);
  }, { passive: true, capture: true });

  // Two-finger trackpad swipe (laptop / desktop browser): arrives as sideways wheel scrolling.
  // One page per gesture; the momentum tail that follows is ignored until the fingers have been still for a moment.
  let wAcc = 0, wLock = false, wTimer = 0;
  const hScroller = (path) => path.some((el) => el instanceof Element && el.scrollWidth > el.clientWidth + 2 &&
    /(auto|scroll)/.test(getComputedStyle(el).overflowX));
  document.documentElement.style.overscrollBehaviorX = "none";      // stop Chrome/Safari treating it as Back/Forward
  window.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || where() < 0 || location.hash) return;
    const path = e.composedPath();
    if (blocked(path) || hScroller(path)) return;                     // let galleries/strips scroll themselves
    e.preventDefault();
    clearTimeout(wTimer); wTimer = setTimeout(() => { wAcc = 0; wLock = false; }, 220);
    if (wLock) return;
    wAcc += e.deltaX;
    if (Math.abs(wAcc) < 90) return;
    wLock = true;
    const dir = wAcc > 0 ? 1 : -1, n = where() + dir;
    if (n >= 0 && n < PAGES.length) go(n, dir);
  }, { passive: false, capture: true });

  // ---------- Screensaver: after a few idle minutes on a touch screen, show the Clock page ----------
  // Not in a laptop browser, and not while Art or the clock is already up. idle_minutes: 0 turns it off.
  const IDLE_MS = C.idle_minutes * 60000;
  let lastUse = Date.now();
  for (const ev of ["touchstart", "pointerdown", "wheel", "keydown"])
    window.addEventListener(ev, () => { lastUse = Date.now(); }, { passive: true, capture: true });
  setInterval(() => {
    if (!IDLE_MS || !matchMedia("(pointer: coarse)").matches || document.hidden || Date.now() - lastUse < IDLE_MS) return;
    if (!onPanel() || ["art", "clock"].includes(pageName())) return;
    lastUse = Date.now();
    if (location.hash === "#player" && window.panelPlayer) window.panelPlayer.close(true);   // true = don't also step history back
    navigate(BASE + "clock");                                     // drops any open pop-up (#hash) too
  }, 15000);

  // Bubble pop-up backdrop lives on <body>, outside the view theme: make it a dark frosted dim
  function backdrop() {
    const s = document.documentElement.style;
    if (onPanel()) {
      s.setProperty("--bubble-backdrop-background-color", themeNow() === "light" ? "rgba(233,234,238,0.45)" : "rgba(6,5,4,0.50)");
      s.setProperty("--bubble-backdrop-filter", "blur(16px) saturate(120%)");
    } else {
      s.removeProperty("--bubble-backdrop-background-color");
      s.removeProperty("--bubble-backdrop-filter");
    }
  }
  // Dialogs (lamp colour wheel etc.) live outside the view and use the user's default light theme.
  // On the panel only, paint the page root with the matching Wall Panel theme.
  const DARK_EXTRA = {
    "ha-dialog-surface-background": "rgba(24,20,17,0.94)",
    "mdc-theme-surface": "#181411",
    "card-background-color": "#1d1815",
    "primary-background-color": "#120f0d",
    "secondary-background-color": "#1d1815",
    "ha-color-surface-default": "#181411",
    "ha-color-text-primary": "#F4EFEA",
    "ha-color-text-secondary": "rgba(244,239,234,0.62)",
    "ha-color-fill-neutral-quiet-resting": "rgba(255,255,255,0.07)",
    "ha-color-fill-neutral-quiet-hover": "rgba(255,255,255,0.11)",
    "ha-color-fill-neutral-normal-resting": "rgba(255,255,255,0.10)",
    "ha-color-fill-neutral-normal-hover": "rgba(255,255,255,0.14)",
    "ha-color-fill-neutral-loud-resting": "#F4EFEA",
    "ha-color-on-neutral-loud": "#181411",
    "ha-color-border-neutral-quiet": "rgba(255,255,255,0.10)",
    "ha-color-border-neutral-normal": "rgba(255,255,255,0.16)",
    "control-button-background-color": "rgba(255,255,255,0.10)",
    "control-select-color": "#F4EFEA",
    "mdc-theme-on-surface": "#F4EFEA",
    "mdc-theme-text-primary-on-background": "#F4EFEA",
    "mdc-dialog-content-ink-color": "#F4EFEA",
    "mdc-dialog-heading-ink-color": "#F4EFEA",
    "dialog-backdrop-filter": "blur(16px)",
    "mdc-dialog-scrim-color": "rgba(0,0,0,0.5)",
  };
  let applied = null, appliedVars = {};
  function darkDialogs() {
    const s = document.documentElement.style;
    const th = themeNow();
    const mode = !onPanel() ? null : th === "light" ? "light" : "dark";
    let vars = {};
    if (mode) {
      try {
        const base = document.querySelector("home-assistant").hass.themes.themes[mode === "light" ? "Wall Panel Light" : "Wall Panel Dark"] || {};
        for (const [k, v] of Object.entries(base)) {
          if (typeof v === "string" && !k.startsWith("card-mod") && k !== "lovelace-background") vars[k] = v;
        }
      } catch (e) {}
      if (mode === "dark") vars = { ...vars, ...DARK_EXTRA };
      const t = TOKENS[th] || TOKENS.light;
      for (const [k, v] of Object.entries(t)) vars["pc-" + k] = v;
      // HA's own text colours follow the card style
      Object.assign(vars, { "primary-text-color": t.text, "secondary-text-color": t.sub, "primary-color": t.accent, "accent-color": t.accent });
      if (th === "dark") Object.assign(vars, { "ha-card-background": "rgba(30,30,33,0.58)", "card-background-color": "#1f1f22",
        "primary-background-color": "#111113", "secondary-background-color": "#1f1f22", "mdc-theme-surface": "#1f1f22",
        "ha-dialog-surface-background": "rgba(30,30,33,0.96)", "ha-color-surface-default": "#1f1f22" });
    }
    const sig = (mode || "") + th + Object.keys(vars).length;
    if (sig === applied) return;
    for (const k of Object.keys(appliedVars)) s.removeProperty("--" + k);
    s.removeProperty("color-scheme");
    for (const [k, v] of Object.entries(vars)) s.setProperty("--" + k, v);
    if (mode) s.setProperty("color-scheme", mode);
    if (mode) document.documentElement.dataset.panelTheme = th; else delete document.documentElement.dataset.panelTheme;
    applied = sig; appliedVars = vars;
    window.dispatchEvent(new CustomEvent("panel-theme", { detail: th }));
  }


  // ---------- Weather effects on the wallpaper ----------
  // Rain, snow, drifting cloud/fog, sun glow or stars, drawn on a canvas inside the view background
  // (behind the cards). To save battery it only runs for a short while after the screen is touched,
  // the page changes or the weather changes, then fades out and stops completely.
  const FX_MS = 14000, FX_FPS = 30;
  let fxCanvas = null, fxRaf = 0, fxUntil = 0, fxKind = "", fxParts = [], fxLast = 0, fxT0 = 0, fxFlash = 0;
  function fxKindNow() {
    try {
      const st = document.querySelector("home-assistant").hass.states;
      const w = (st[C.weather] || {}).state || "";
      const sun = st["sun.sun"]; const night = sun && sun.state === "below_horizon";
      if (/lightning/.test(w)) return "storm";
      if (w === "pouring") return "pour";
      if (w === "rainy") return "rain";
      if (/snow|hail/.test(w)) return "snow";
      if (w === "fog") return "fog";
      if (/cloudy/.test(w)) return "cloud";
      if (w === "windy" || w === "windy-variant") return "wind";
      if (w === "sunny") return night ? "stars" : "sun";
      if (w === "clear-night") return "stars";
      return "";
    } catch (e) { return ""; }
  }
  function fxEnsure() {
    const host = document.body;
    if (!host) return null;
    if (!fxCanvas || !fxCanvas.isConnected) {
      fxCanvas = document.createElement("canvas");
      fxCanvas.id = "panel-weather";
      fxCanvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:4;opacity:0;transition:opacity 1.5s ease";
      host.appendChild(fxCanvas);
    }
    // draw at CSS-pixel resolution (not the tablet's 2.75x) — soft effects don't need more, and it's far cheaper
    if (fxCanvas.width !== innerWidth || fxCanvas.height !== innerHeight) { fxCanvas.width = innerWidth; fxCanvas.height = innerHeight; }
    return fxCanvas;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function fxSeed(kind, W, H) {
    const n = { rain: 55, pour: 110, storm: 95, snow: 50, cloud: 4, fog: 4, wind: 12, stars: 50, sun: 1 }[kind] || 0;
    return Array.from({ length: n }, () => {
      if (kind === "snow") return { x: rnd(0, W), y: rnd(-H, H), r: rnd(1, 3.4), v: rnd(25, 70), sw: rnd(0, 6.3), a: rnd(.3, .65) };
      if (kind === "cloud" || kind === "fog") return { x: rnd(-W * .3, W), y: kind === "fog" ? rnd(H * .35, H) : rnd(-H * .15, H * .25),
        r: rnd(W * .18, W * .38), v: rnd(6, 18), a: kind === "fog" ? rnd(.06, .11) : rnd(.05, .09) };
      if (kind === "wind") return { x: rnd(-W, W), y: rnd(0, H), l: rnd(80, 220), v: rnd(380, 700), a: rnd(.06, .16) };
      if (kind === "stars") return { x: rnd(0, W), y: rnd(0, H * .7), r: rnd(.5, 1.6), ph: rnd(0, 6.3), sp: rnd(.8, 2.2) };
      if (kind === "sun") return {};
      return { x: rnd(-W * .2, W), y: rnd(-H, H), l: rnd(12, 26) * (kind === "rain" ? 1 : 1.3), v: rnd(650, 1000) * (kind === "rain" ? 1 : 1.25), a: rnd(.12, .26) };
    });
  }
  function fxDraw(t) {
    fxRaf = 0;
    const c = fxCanvas; if (!c || !c.isConnected) return;
    if (t - fxLast < 1000 / FX_FPS - 2) { fxRaf = requestAnimationFrame(fxDraw); return; }
    const dt = Math.min(0.1, (t - (fxLast || t)) / 1000); fxLast = t;
    const W = c.width, H = c.height, g = c.getContext("2d"), k = fxKind;
    g.clearRect(0, 0, W, H);
    if (k === "rain" || k === "pour" || k === "storm") {
      g.lineCap = "round"; g.lineWidth = k === "rain" ? 1 : 1.3;
      for (const p of fxParts) {
        p.y += p.v * dt; p.x += p.v * .18 * dt;
        if (p.y > H) { p.y = rnd(-60, -10); p.x = rnd(-W * .2, W); }
        g.strokeStyle = fxLight ? `rgba(95,115,145,${p.a * .9})` : `rgba(220,230,245,${p.a})`;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.l * .18, p.y - p.l); g.stroke();
      }
      if (k === "storm") {
        if (fxFlash <= 0 && Math.random() < dt * .25) fxFlash = 1;
        if (fxFlash > 0) { g.fillStyle = `rgba(235,240,255,${.12 * fxFlash})`; g.fillRect(0, 0, W, H); fxFlash -= dt * 3; }
      }
    } else if (k === "snow") {
      g.fillStyle = fxLight ? "#9fb0c6" : "#fff";
      for (const p of fxParts) {
        p.y += p.v * dt; p.sw += dt; p.x += Math.sin(p.sw) * 12 * dt;
        if (p.y > H + 5) { p.y = -5; p.x = rnd(0, W); }
        g.globalAlpha = p.a; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      }
      g.globalAlpha = 1;
    } else if (k === "cloud" || k === "fog") {
      for (const p of fxParts) {
        p.x += p.v * dt; if (p.x - p.r > W) p.x = -p.r * 1.2;
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        const cc = fxLight ? "150,162,180" : "235,238,242";
        gr.addColorStop(0, `rgba(${cc},${p.a * (fxLight ? 0.9 : 0.7)})`); gr.addColorStop(1, `rgba(${cc},0)`);
        g.fillStyle = gr; g.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
    } else if (k === "wind") {
      g.lineCap = "round"; g.lineWidth = 1.2;
      for (const p of fxParts) {
        p.x += p.v * dt; if (p.x > W + p.l) { p.x = rnd(-W * .6, -p.l); p.y = rnd(0, H); }
        const gr = g.createLinearGradient(p.x - p.l, 0, p.x, 0);
        const wc = fxLight ? "110,125,150" : "255,255,255";
        gr.addColorStop(0, `rgba(${wc},0)`); gr.addColorStop(1, `rgba(${wc},${p.a * (fxLight ? 1.6 : 1)})`);
        g.strokeStyle = gr; g.beginPath(); g.moveTo(p.x - p.l, p.y); g.quadraticCurveTo(p.x - p.l / 2, p.y - 6, p.x, p.y); g.stroke();
      }
    } else if (k === "stars") {
      const s = (t - fxT0) / 1000;
      g.fillStyle = fxLight ? "#7d8aa3" : "#fff";
      for (const p of fxParts) { g.globalAlpha = .25 + .55 * (0.5 + 0.5 * Math.sin(p.ph + s * p.sp)); g.fillRect(p.x, p.y, p.r, p.r); }
      g.globalAlpha = 1;
    } else if (k === "sun") {
      const s = (t - fxT0) / 1000, x = W * .82, y = H * .08, R = Math.max(W, H) * .75;
      const gr = g.createRadialGradient(x, y, 0, x, y, R);
      const a = (.16 + .05 * Math.sin(s * .9)) * .45;
      gr.addColorStop(0, `rgba(255,236,190,${a})`); gr.addColorStop(.35, `rgba(255,226,170,${a * .35})`); gr.addColorStop(1, "rgba(255,226,170,0)");
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.save(); g.translate(x, y); g.rotate(s * .03);
      for (let i = 0; i < 9; i++) {
        g.rotate(6.283 / 9);
        const rg = g.createLinearGradient(0, 0, R * .9, 0);
        rg.addColorStop(0, `rgba(255,240,205,${a * .5})`); rg.addColorStop(1, "rgba(255,240,205,0)");
        g.fillStyle = rg; g.beginPath(); g.moveTo(0, 0); g.lineTo(R * .9, -R * .05); g.lineTo(R * .9, R * .05); g.fill();
      }
      g.restore();
    }
    if (performance.now() > fxUntil) {           // time's up: fade out, then stop drawing
      c.style.opacity = "0";
      setTimeout(() => { if (performance.now() > fxUntil && c.isConnected) c.getContext("2d").clearRect(0, 0, c.width, c.height); }, 1600);
      if (performance.now() > fxUntil + 1600) return;
    }
    fxRaf = requestAnimationFrame(fxDraw);
  }
  let fxForce = "", fxLight = false;
  window.panelWeatherPreview = (k) => { fxForce = k || ""; fxParts = []; fxPlay(); };   // for testing: "rain", "snow"...
  function fxPlay() {
    if (!onPanel() || ["art", "clock", "echo"].includes(pageName()) || document.hidden) return;
    const k = fxForce || fxKindNow();
    if (!k) return;
    fxLight = themeNow() === "light";
    const c = fxEnsure(); if (!c) return;
    if (k !== fxKind || !fxParts.length) { fxKind = k; fxParts = fxSeed(k, c.width, c.height); fxT0 = performance.now(); }
    fxUntil = performance.now() + FX_MS;
    c.style.opacity = fxLight ? ".55" : ".7";   // keep it a hint, not a curtain
    if (!fxRaf) { fxLast = 0; fxRaf = requestAnimationFrame(fxDraw); }
  }
  let fxTouch = 0;
  window.addEventListener("touchstart", () => {                 // re-arm at most every 4 s while being used
    if (performance.now() - fxTouch > 4000) { fxTouch = performance.now(); fxPlay(); }
  }, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(fxPlay, 800); });
  setTimeout(fxPlay, 2500);
  setInterval(() => { const k = fxKindNow(); if (k && k !== fxKind) fxPlay(); }, 60000);


  // ---------- Theme + layout button (bottom-left) ----------
  let sw = null, menu = null;
  const icon = (k) => `<svg viewBox="0 0 24 24" width="18" height="18"><path d="${THEME_ICONS[k]}" fill="${k === "dark" || k === "auto" ? "currentColor" : "none"}"
      stroke="currentColor" stroke-width="${k === "auto" ? 0 : 1.7}" stroke-linecap="round" stroke-linejoin="round"/>${k === "auto" ? `<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.6"/>` : ""}</svg>`;
  function setTheme(k) {
    localStorage.setItem("panelTheme", k);
    lastBg = ""; syncBg(); darkDialogs(); markNav(); switcher();
    fxParts = []; fxPlay();
  }
  function switcher() {
    if (fxCanvas) fxCanvas.style.visibility = location.hash ? "hidden" : "";
    const show = where() >= 0 && !location.hash && !["art", "clock"].includes(pageName());
    if (!sw) {
      sw = document.createElement("button");
      sw.id = "panel-design-switch";
      sw.style.cssText = "position:fixed;left:16px;bottom:14px;z-index:20;display:none;align-items:center;gap:7px;height:40px;padding:0 14px 0 12px;" +
        "border:none;border-radius:20px;font:600 13px Inter,Roboto,system-ui,sans-serif;cursor:pointer;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);" +
        "transition:background .3s,color .3s;";
      sw.addEventListener("click", (e) => {
        e.stopPropagation();
        menu.style.display = menu.style.display === "flex" ? "none" : "flex";
      });
      document.body.appendChild(sw);
      menu = document.createElement("div");
      menu.style.cssText = "position:fixed;left:16px;bottom:62px;z-index:21;display:none;flex-direction:column;gap:4px;padding:6px;border-radius:18px;" +
        "background:var(--pc-pop,#fff);color:var(--pc-text,#1d1d1f);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);" +
        "box-shadow:0 12px 40px rgba(0,0,0,.25);border:var(--pc-border,none);font:600 14px Inter,Roboto,system-ui,sans-serif;";
      menu.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        e.stopPropagation(); menu.style.display = "none";
        if (b.dataset.l) { setLayout(b.dataset.l); return; }
        setTheme(b.dataset.t);
      });
      document.body.appendChild(menu);
      document.addEventListener("click", () => { if (menu) menu.style.display = "none"; }, true);
    }
    sw.style.display = show ? "flex" : "none";
    if (!show) menu.style.display = "none";
    if (show) {
      const choice = themeChoice();
      const onEcho = pageName() === "echo";     // sits on a painting there: give it a dark backing
      sw.style.background = onEcho ? "rgba(12,14,18,.55)" : "var(--pc-nav)";
      sw.style.color = onEcho ? "#fff" : "var(--pc-text)";
      sw.style.boxShadow = "var(--pc-shadow)";
      sw.innerHTML = `${icon(choice)}<span>${THEME_NAMES[choice]}</span>`;
      menu.innerHTML = Object.keys(THEME_NAMES).map((k) => `<button data-t="${k}" style="display:flex;align-items:center;gap:10px;border:none;` +
        `background:${k === choice ? "var(--pc-accent)" : "none"};color:${k === choice ? "var(--pc-accent-ink)" : "inherit"};font:inherit;` +
        `padding:10px 16px 10px 12px;border-radius:13px;cursor:pointer;text-align:left">${icon(k)}${THEME_NAMES[k]}` +
        `${k === "auto" ? `<span style="font-weight:400;opacity:.6;margin-left:4px">light by day, dark at night</span>` : ""}</button>`).join("") +
        `<div style="height:1px;background:var(--pc-fill);margin:4px 8px"></div>` +
        `<div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;opacity:.55;padding:4px 12px 2px">Home layout</div>` +
        [["standard", "Standard", "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"], ["echo", "Echo Show", "M3 5h18v12H3zM8 21h8M12 17v4"]].map(([k, n, d]) =>
          `<button data-l="${k}" style="display:flex;align-items:center;gap:10px;border:none;background:${layout() === k ? "var(--pc-fill)" : "none"};` +
          `color:inherit;font:inherit;padding:10px 16px 10px 12px;border-radius:13px;cursor:pointer;text-align:left">` +
          `<svg viewBox="0 0 24 24" width="18" height="18"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>${n}` +
          `${layout() === k ? `<span style="margin-left:auto;padding-left:12px">✓</span>` : ""}</button>`).join("") +
        `<div style="font-size:10px;font-weight:400;opacity:.35;padding:6px 12px 2px">HA Wall Panel · @lakshayHL</div>`;
    }
  }
  // Home layout: Standard (big-detail home) or Echo Show-style. Home links keep pointing at /home, which forwards to /echo.
  const layout = () => localStorage.getItem("panelLayout") || "standard";
  function homeRedirect() {
    if (layout() === "echo" && pageName() === "home") navigate(BASE + "echo" + location.hash, true);
  }
  function setLayout(k) {
    localStorage.setItem("panelLayout", k);
    if (where() === PAGES.indexOf("home")) navigate(BASE + (k === "echo" ? "echo" : "home"));
    switcher();
  }
  homeRedirect();

  // Auto theme: re-check when the sun sets or rises
  let lastAuto = "";
  setInterval(() => { if (themeChoice() === "auto" && onPanel()) { const t = themeNow(); if (t !== lastAuto) { lastAuto = t; setTheme("auto"); } } }, 60000);

  backdrop();
  syncBg();
  darkDialogs();
  switcher();
  setTimeout(darkDialogs, 3000);  // hass.themes may not be loaded yet on first run

  window.addEventListener("location-changed", () => { homeRedirect(); backdrop(); syncBg(); darkDialogs(); setTimeout(markNav, 300); setTimeout(fxPlay, 500); switcher(); });
  window.addEventListener("hashchange", switcher);
  setInterval(() => { markNav(); syncBg(); }, 2000);  // nav re-renders on state changes; wallpaper may change
})();
