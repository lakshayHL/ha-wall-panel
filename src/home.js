// HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence
// custom:panel-homeview — the two home layouts, drawn as one full-screen card each.
//   page: "big"  = Standard (rooms, weather, music, painting)
//   page: "echo" = Echo Show-style (painting as backdrop, big clock, widget column)
// Everything that is specific to your home comes from window.WALL_PANEL (see config.example.json).
(() => {
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const FONT = `Inter, "SF Pro Display", -apple-system, Roboto, system-ui, sans-serif`;
const ORANGE = "#F5A524";
const C = window.WALL_PANEL;
const ROOMS = C.rooms.map((r) => ({ ...r, ids: (r.lights || []).map((l) => l.entity), hash: "#" + r.id }));
const LAMPS = ROOMS.flatMap((r) => r.ids);
const { roomOf, tvLike } = window.wallPanelUtil;
const OFFLINE = ["unavailable", "unknown"];
const WICON = { "clear-night": "mdi:weather-night", cloudy: "mdi:weather-cloudy", fog: "mdi:weather-fog", hail: "mdi:weather-hail",
  lightning: "mdi:weather-lightning", "lightning-rainy": "mdi:weather-lightning-rainy", partlycloudy: "mdi:weather-partly-cloudy",
  pouring: "mdi:weather-pouring", rainy: "mdi:weather-rainy", snowy: "mdi:weather-snowy", "snowy-rainy": "mdi:weather-snowy-rainy",
  sunny: "mdi:weather-sunny", windy: "mdi:weather-windy", "windy-variant": "mdi:weather-windy-variant", exceptional: "mdi:alert-circle-outline" };
const WNAME = (s) => ({ "clear-night": "Clear", partlycloudy: "Partly cloudy", "lightning-rainy": "Thunderstorms", "snowy-rainy": "Sleet",
  "windy-variant": "Windy" }[s] || (s ? s[0].toUpperCase() + s.slice(1) : ""));
const hhmm = (d) => d.toLocaleTimeString(C.locale, { hour: "2-digit", minute: "2-digit", hour12: false });
const go = (path) => { history.pushState(null, "", path); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } })); };

// the media player worth showing: playing beats paused; rooms marked "near" beat the rest
function bestPlayer(hass) {
  const live = Object.keys(hass.states).filter((e) => e.startsWith("media_player.") &&
    ["playing", "paused"].includes(hass.states[e].state));
  const score = (e) => (hass.states[e].state === "playing" ? 0 : 2) + (roomOf(e, hass.states[e]).near ? 0 : 1) + (e.startsWith("media_player.plex_") ? 0 : 0.5);
  return live.sort((a, b) => score(a) - score(b))[0] || null;
}

const BASE_CSS = `
  :host { position: fixed; inset: 0; z-index: 2; display: block; font-family: ${FONT}; -webkit-font-smoothing: antialiased; }
  * { box-sizing: border-box; }
  button { font: inherit; color: inherit; border: none; background: none; padding: 0; cursor: pointer; }
  ha-icon { display: inline-flex; }
`;

class PanelHomeview extends HTMLElement {
  setConfig(config) {
    this._config = { page: "big", ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._built = false;
  }
  getCardSize() { return 12; }
  connectedCallback() {
    this._onTheme = () => { this._lastKey = null; if (this._hass) this._render(); };
    window.addEventListener("panel-theme", this._onTheme);
    this._tick = setInterval(() => this._clockTick(), 1000);
    if (this._config && this._config.page === "echo")          // rotate the info card every 12 s
      this._rot = setInterval(() => { this._slide = (this._slide || 0) + 1; if (this._hass) this._render(); }, 12000);
    this._subForecast();
  }
  disconnectedCallback() {
    window.removeEventListener("panel-theme", this._onTheme);
    clearInterval(this._tick); clearInterval(this._rot);
    if (this._unsub) { this._unsub.then((u) => u && u()).catch(() => {}); this._unsub = null; }
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._subForecast();
    const key = this._key(hass);
    if (key === this._lastKey && this._built) return;
    this._lastKey = key;
    this._render();
  }

  // only re-render when something we show changed
  _key(h) {
    const ids = [...LAMPS, ...ROOMS.filter((r) => r.switch).map((r) => r.switch.entity), C.weather, "sun.sun", "input_number.art_index",
                 "sensor.sun_next_setting"];
    const p = bestPlayer(h);
    const parts = ids.map((e) => { const s = h.states[e]; return s ? s.state + (s.attributes.brightness || "") + (s.attributes.temperature || "") + (s.attributes.rgb_color || "") + (s.attributes.message || "") : ""; });
    if (p) { const a = h.states[p].attributes; parts.push(p, h.states[p].state, a.media_title, a.entity_picture, a.volume_level); }
    return parts.join("|") + "|" + (this._fc ? this._fc.length : 0);
  }

  _subForecast() {
    if (this._unsub || !this._hass || !this.isConnected) return;
    if (!["big", "echo"].includes(this._config.page)) return;
    try {
      this._unsub = this._hass.connection.subscribeMessage((m) => { this._fc = m.forecast || []; this._lastKey = null; this._render(); },
        { type: "weather/subscribe_forecast", entity_id: C.weather, forecast_type: "hourly" });
    } catch (e) { this._unsub = null; }
  }

  _call(domain, service, data) { return this._hass.callService(domain, service, data).catch(() => {}); }

  _clockTick() {
    const sr = this._config && this.shadowRoot; if (!sr) return;
    const n = new Date();
    const h = sr.querySelectorAll(".hand-h"), m = sr.querySelectorAll(".hand-m"), s = sr.querySelectorAll(".hand-s");
    h.forEach((e) => e.setAttribute("transform", `rotate(${(n.getHours() % 12) * 30 + n.getMinutes() * 0.5} 50 50)`));
    m.forEach((e) => e.setAttribute("transform", `rotate(${n.getMinutes() * 6 + n.getSeconds() * 0.1} 50 50)`));
    s.forEach((e) => e.setAttribute("transform", `rotate(${n.getSeconds() * 6} 50 50)`));
    sr.querySelectorAll(".dtime").forEach((e) => { const t = hhmm(n); if (e.textContent !== t) e.textContent = t; });
    const pr = this._prog, fill = sr.querySelector(".fill");
    if (pr && fill && pr.playing) {
      const now = Math.min(pr.dur, pr.pos + (Date.now() - pr.upd) / 1000);
      fill.style.width = (now / pr.dur * 100) + "%";
      const ts = sr.querySelectorAll(".times span");
      const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
      if (ts.length === 2) { ts[0].textContent = fmt(now); ts[1].textContent = "-" + fmt(Math.max(0, pr.dur - now)); }
    }
  }

  _analog(size, minimal) {
    const ticks = Array.from({ length: 60 }, (_, i) => {
      const big = i % 5 === 0;
      if (minimal && !big) return "";
      return `<line x1="50" y1="${big ? 4 : 5}" x2="50" y2="${big ? (minimal ? 8 : 10) : 7}" style="stroke:${minimal ? "#c8c8cc" : "var(--pc-ink,#1d1d1f)"}"
        stroke-width="${big ? (minimal ? 0.6 : 1.4) : 0.5}" stroke-linecap="round" transform="rotate(${i * 6} 50 50)"/>`;
    }).join("");
    const nums = minimal ? "" : [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n, i) => {
      const a = (i * 30 - 90) * Math.PI / 180;
      return `<text x="${50 + 34 * Math.cos(a)}" y="${50 + 34 * Math.sin(a) + 3}" text-anchor="middle" font-size="8" font-weight="500" style="fill:var(--pc-ink,#1d1d1f)">${n}</text>`;
    }).join("");
    return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" style="display:block">
      ${minimal ? "" : `<circle cx="50" cy="50" r="48" style="fill:var(--pc-face,#fff)"/>`}
      ${ticks}${nums}
      <line class="hand-h" x1="50" y1="52" x2="50" y2="${minimal ? 26 : 27}" style="stroke:var(--pc-ink,#1d1d1f)" stroke-width="${minimal ? 1.6 : 2.6}" stroke-linecap="round"/>
      <line class="hand-m" x1="50" y1="54" x2="50" y2="${minimal ? 12 : 15}" style="stroke:var(--pc-ink,#1d1d1f)" stroke-width="${minimal ? 1.1 : 1.8}" stroke-linecap="round"/>
      <line class="hand-s" x1="50" y1="58" x2="50" y2="10" stroke="${ORANGE}" stroke-width="0.6" stroke-linecap="round"/>
      <circle cx="50" cy="50" r="${minimal ? 1.6 : 2.2}" fill="${ORANGE}" style="stroke:var(--pc-face,#fff)" stroke-width="0.6"/>
    </svg>`;
  }

  _render() {
    if (!this._hass || !this._config) return;
    const p = this._config.page;
    const html = p === "echo" ? this._echo() : this._big();
    this.shadowRoot.innerHTML = html;
    this._built = true;
    this._clockTick();
    this._bind();
  }

  _bind() {
    this.shadowRoot.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const [kind, arg, arg2] = el.dataset.act.split("|");
      const h = this._hass;
      if (kind === "light") this._call("light", "toggle", { entity_id: arg });
      else if (kind === "group") {
        const ids = arg.split(",");
        const anyOn = ids.some((e) => (h.states[e] || {}).state === "on");
        this._call("light", anyOn ? "turn_off" : "turn_on", { entity_id: ids });
      }
      else if (kind === "switch") this._call("switch", "toggle", { entity_id: arg });
      else if (kind === "scene") this._call("scene", "turn_on", { entity_id: arg });
      else if (kind === "nav") go(arg);
      else if (kind === "hash") go(location.pathname + arg);
      else if (kind === "player" && window.panelPlayer) window.panelPlayer.open(arg);
      else if (kind === "off") this._call("light", "turn_off", { entity_id: "all" });
      else if (kind === "mp") this._call("media_player", arg, { entity_id: arg2 });
      else if (kind === "radio") this._call("script", "panel_music_play", { media_id: arg, media_type: "radio" });
    }));
    const vol = this.shadowRoot.querySelector("input.vol");
    if (vol) vol.addEventListener("change", (e) => this._call("media_player", "volume_set", { entity_id: vol.dataset.e, volume_level: e.target.value / 100 }));
  }

  // 24 h temperature curve (shared by home + big)
  _curve(W = 260, H = 70) {
    const fc = (this._fc || []).slice(0, 24);
    if (fc.length <= 2) return `<div class="muted small" style="padding:30px 0;text-align:center">Loading forecast…</div>`;
    const temps = fc.map((f) => f.temperature);
    const lo = Math.min(...temps), hi = Math.max(...temps), rng = Math.max(1, hi - lo);
    const pts = temps.map((t, i) => [i * W / (temps.length - 1), 8 + (H - 16) * (1 - (t - lo) / rng)]);
    const path = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    const iHi = temps.indexOf(hi), iLo = temps.indexOf(lo);
    const labels = [0, 6, 12, 18, 23].filter((i) => i < fc.length).map((i) =>
      `<text x="${pts[i][0]}" y="${H + 14}" text-anchor="${i === 0 ? "start" : i >= 23 ? "end" : "middle"}" font-size="9" style="fill:var(--pc-sub,#8a8a8e)">${i === 0 ? "Now" : hhmm(new Date(fc[i].datetime))}</text>`).join("");
    return `<svg viewBox="0 -4 ${W} ${H + 22}" width="100%" preserveAspectRatio="none" style="display:block;overflow:visible">
      <defs><linearGradient id="cg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${ORANGE}" stop-opacity=".25"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/></linearGradient></defs>
      <path d="${path} L ${W} ${H} L 0 ${H} Z" fill="url(#cg)"/>
      <path d="${path}" fill="none" stroke="${ORANGE}" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="${pts[iHi][0]}" cy="${pts[iHi][1]}" r="3" fill="${ORANGE}"/><text x="${pts[iHi][0]}" y="${pts[iHi][1] - 7}" text-anchor="middle" font-size="9" font-weight="600" style="fill:var(--pc-text,#1d1d1f)">${Math.round(hi)}°</text>
      <circle cx="${pts[iLo][0]}" cy="${pts[iLo][1]}" r="3" fill="#5b8def"/><text x="${pts[iLo][0]}" y="${pts[iLo][1] + 13}" text-anchor="middle" font-size="9" font-weight="600" style="fill:var(--pc-text,#1d1d1f)">${Math.round(lo)}°</text>
      ${labels}</svg>`;
  }

  // ---------------- Standard layout ----------------
  _big() {
    const h = this._hass, n = new Date();
    const st = (e) => h.states[e] || { state: "unavailable", attributes: {} };
    const w = st(C.weather), wa = w.attributes;
    const night = st("sun.sun").state === "below_horizon";
    const rise = h.states["sensor.sun_next_rising"], set = h.states["sensor.sun_next_setting"];
    const rs = rise ? hhmm(new Date(rise.state)) : "--:--", ss = set ? hhmm(new Date(set.state)) : "--:--";
    const th = document.documentElement.dataset.panelTheme || "light";
    const lightTh = th === "light";
    const wet = /rain|pour|snow|fog|cloud|lightning/.test(w.state);
    // weather tile tinted by the sky, see-through so the frosted look carries on
    const wbg = night ? "linear-gradient(160deg,rgba(43,58,85,.78) 0%,rgba(93,111,143,.62) 100%)"
      : wet ? (lightTh ? "linear-gradient(160deg,rgba(201,214,227,.78) 0%,rgba(238,242,246,.6) 100%)" : "linear-gradient(160deg,rgba(120,138,160,.45) 0%,rgba(70,80,96,.35) 100%)")
      : (lightTh ? "linear-gradient(160deg,rgba(191,224,255,.8) 0%,rgba(255,246,224,.6) 100%)" : "linear-gradient(160deg,rgba(80,140,210,.5) 0%,rgba(230,170,90,.32) 100%)");
    const wInk = night || !lightTh;
    const today = (this._fc || [])[0];

    // rooms: icon glows in the colour of the lamps that are on; tap opens the room pop-up
    const glow = (ids) => {
      const on = ids.filter((e) => st(e).state === "on");
      if (!on.length) return null;
      return (st(on[0]).attributes.rgb_color || [245, 165, 36]).join(",");
    };
    const room = (name, icon, hash, sub, rgb, onFlag) => `<button class="room ${onFlag ? "on" : ""}" data-act="hash|${hash}"
        style="${rgb ? `--rc:${rgb}` : ""}">
      <span class="ric"><ha-icon icon="${icon}"></ha-icon></span>
      <span class="rn">${esc(name)}</span><span class="rs">${esc(sub)}</span></button>`;
    const cnt = (ids) => ids.filter((e) => st(e).state === "on").length;
    const rooms = ROOMS.map((r) => {
      const n = cnt(r.ids), sw = r.switch && st(r.switch.entity).state;
      const sub = r.ids.length ? (n ? `${n} of ${r.ids.length} lights on` : "Lights off")
        : sw ? (OFFLINE.includes(sw) ? `${r.switch.name} offline` : `${r.switch.name} ${sw}`) : "";
      const on = n > 0 || sw === "on";
      return room(r.name, r.icon, r.hash, sub, n ? glow(r.ids) : on ? "245,165,36" : null, on);
    }).join("") + (C.scenes.length ? room("Scenes", "mdi:creation-outline", "#scenes", C.scenes.map((x) => x.name).join(" · "), null, false) : "");
    const scene = (name, icon, act) => `<button class="sc" data-act="${act}"><ha-icon icon="${icon}"></ha-icon><span>${name}</span></button>`;
    const scenes = C.scenes.slice(0, 3).map((x) => scene(esc(x.name), x.icon, "scene|" + x.entity)).join("") + scene("All off", "mdi:power", "off|all");

    const lightsOn = cnt(LAMPS);
    const switches = ROOMS.filter((r) => r.switch);

    // now playing (or radio chips) + art of the moment
    const p = bestPlayer(h);
    let np;
    if (p) {
      const a = h.states[p].attributes, playing = h.states[p].state === "playing";
      const rm = roomOf(p, h.states[p]).name;
      np = `<div class="feat np" data-act="player|${p}" style="${a.entity_picture ? `background-image:linear-gradient(180deg,rgba(0,0,0,0) 35%,rgba(0,0,0,.75) 100%),url('${esc(a.entity_picture)}')` : "background:#2a2a2e"}">
        <div class="tag">Now playing · ${esc(rm)}</div>
        <div class="npb"><div style="min-width:0"><div class="npt">${esc(a.media_series_title || a.media_title || "Playing")}</div>
          <div class="nps">${esc(a.media_series_title ? a.media_title : [a.media_artist, a.media_album_name].filter(Boolean).join(" · "))}</div></div>
          <div class="npc">
            <button data-act="mp|media_previous_track|${p}"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
            <button class="pp" data-act="mp|media_play_pause|${p}"><ha-icon icon="${playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
            <button data-act="mp|media_next_track|${p}"><ha-icon icon="mdi:skip-next"></ha-icon></button>
          </div></div></div>`;
    } else {
      np = `<div class="feat idle"><div class="tag dark">Music</div>
        <div class="idlebody"><ha-icon icon="mdi:music-note-outline" style="--mdc-icon-size:40px;color:var(--pc-sub)"></ha-icon>
        <div class="t2">Nothing playing</div><div class="muted">Start a station</div>
        <div class="chips">${C.radio.slice(0, 4).map((r) =>
          `<button class="chip" data-act="radio|${esc(r.query)}">${esc(r.name)}</button>`).join("")}</div></div></div>`;
    }
    const ai = parseInt(st("input_number.art_index").state, 10) || 0;
    const cap = (this._config.captions || [])[ai] || ["", "", ""];
    const art = `<div class="feat art" data-act="nav|${esc(C.base + "art")}" style="background-image:linear-gradient(180deg,rgba(0,0,0,0) 50%,rgba(0,0,0,.65) 100%),url('/local/art/${String(ai).padStart(2, "0")}.jpg')">
      <div class="tag">Art</div>
      <div class="npb"><div style="min-width:0"><div class="npt" style="font-size:19px">${esc(cap[0])}</div><div class="nps">${esc(cap[1])}${cap[2] ? " · " + esc(cap[2]) : ""}</div></div>
      <ha-icon icon="mdi:arrow-expand" style="color:#fff;opacity:.85;flex:none"></ha-icon></div></div>`;

    return `<style>${BASE_CSS}
      :host { z-index: 0; }
      .page { position: absolute; inset: 0; color: var(--pc-text); padding: 22px 22px 98px; display: grid;
        grid-template-columns: 1fr 1.2fr 1fr; gap: 16px; }
      .col { display: flex; flex-direction: column; gap: 16px; min-height: 0; }
      .card, .room, .sc { background: var(--pc-card); border: var(--pc-border); box-shadow: var(--pc-shadow);
        backdrop-filter: var(--panel-blur, var(--pc-blur)); -webkit-backdrop-filter: var(--panel-blur, var(--pc-blur)); }
      .card { border-radius: 26px; padding: 18px 20px; }
      button.card { text-align: left; width: 100%; }
      .clockc { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .date { text-align: right; } .dd { font-size: 24px; font-weight: 600; } .dd b { color: ${ORANGE}; font-weight: 600; }
      .dn { font-size: 64px; font-weight: 600; line-height: 1; letter-spacing: -2px; }
      .dtime { font-size: 15px; color: var(--pc-sub); font-weight: 500; }
      .wx { background: ${wbg}; color: ${wInk ? "#fff" : "#1d1d1f"}; position: relative; overflow: hidden; }
      .wx .loc { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; opacity: .6; }
      .wx .tmp { font-size: 72px; font-weight: 600; letter-spacing: -3px; line-height: 1.02; margin-top: 4px; }
      .wx .tmp sup { font-size: 24px; font-weight: 500; letter-spacing: 0; vertical-align: 34px; }
      .wx .sub { font-size: 15px; opacity: .75; }
      .wx .wi { position: absolute; right: 20px; top: 24px; --mdc-icon-size: 70px; color: ${night ? "#dfe6f5" : /sun/.test(w.state) ? ORANGE : wInk ? "#e3e8f0" : "#8e9bb0"}; }
      .h24 { flex: 1; display: flex; flex-direction: column; min-height: 0; }
      .lbl { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--pc-sub); margin-bottom: 10px; font-weight: 600; }
      .sun { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: auto; padding-top: 10px; }
      .sun div { background: var(--pc-fill); border-radius: 14px; padding: 9px 12px; display: flex; align-items: center; gap: 8px; --mdc-icon-size: 22px; color: ${ORANGE}; }
      .sun span { color: var(--pc-text); } .sun small { display: block; font-size: 11px; color: var(--pc-sub); } .sun b { font-size: 18px; font-weight: 600; }
      .rooms { flex: 1; display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 1fr; gap: 16px; min-height: 0; }
      .room { --rc: 0,0,0; position: relative; border-radius: 26px; padding: 18px 20px; text-align: left; display: flex; flex-direction: column;
        justify-content: flex-end; overflow: hidden; transition: transform .15s; }
      .room.on { background: radial-gradient(circle at 25% 20%, rgba(var(--rc),.22), rgba(var(--rc),0) 65%), var(--pc-card); }
      .ric { position: absolute; left: 18px; top: 18px; width: 58px; height: 58px; border-radius: 50%; background: var(--pc-fill); color: var(--pc-sub);
        display: flex; align-items: center; justify-content: center; --mdc-icon-size: 30px; transition: background .3s; }
      .room.on .ric { background: rgb(var(--rc)); color: #fff; box-shadow: 0 6px 18px rgba(var(--rc),.45); }
      .rn { font-size: 21px; font-weight: 600; } .rs { font-size: 14px; color: var(--pc-sub); margin-top: 3px; }
      .scenes { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 12px; }
      .sc { border-radius: 20px; padding: 14px 6px 12px; display: flex; flex-direction: column; align-items: center; gap: 6px;
        --mdc-icon-size: 26px; color: var(--pc-sub); font-size: 14px; font-weight: 600; }
      .sc span { color: var(--pc-text); }
      .today { display: grid; grid-template-columns: auto 1fr; column-gap: 12px; row-gap: 9px; align-items: center; font-size: 15px; }
      .today ha-icon { --mdc-icon-size: 20px; color: var(--pc-sub); } .today .v { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .today .v small { color: var(--pc-sub); font-size: 14px; }
      .feat { position: relative; border-radius: 26px; overflow: hidden; background: var(--pc-card) center/cover; box-shadow: var(--pc-shadow); border: var(--pc-border);
        backdrop-filter: var(--panel-blur, var(--pc-blur)); -webkit-backdrop-filter: var(--panel-blur, var(--pc-blur)); cursor: pointer;
        display: flex; flex-direction: column; justify-content: flex-end; min-height: 0; }
      .feat.np, .feat.idle { flex: 1.25; } .feat.art { flex: 1; }
      .tag { position: absolute; left: 14px; top: 14px; font-size: 12px; font-weight: 600; padding: 6px 11px; border-radius: 11px;
        background: rgba(0,0,0,.35); color: #fff; backdrop-filter: blur(10px); }
      .tag.dark { background: var(--pc-fill); color: var(--pc-sub); }
      .npb { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; padding: 18px 20px; color: #fff; }
      .npt { font-size: 24px; font-weight: 600; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .nps { font-size: 14px; opacity: .8; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .npc { display: flex; align-items: center; gap: 4px; --mdc-icon-size: 28px; flex: none; }
      .npc button { width: 42px; height: 42px; display: flex; align-items: center; justify-content: center; border-radius: 50%; color: #fff; }
      .npc .pp { background: #fff; color: #1d1d1f; width: 54px; height: 54px; }
      .idle { justify-content: center; }
      .idlebody { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 20px; text-align: center; }
      .t2 { font-size: 20px; font-weight: 600; margin-top: 4px; } .muted { color: var(--pc-sub); font-size: 14px; }
      .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 12px; }
      .chip { background: var(--pc-fill); border-radius: 14px; padding: 10px 14px; font-size: 14px; font-weight: 500; }
      .room:active, .sc:active, .chip:active, .feat.art:active, button.card:active, .clockc:active { transform: scale(.97); }
      .clockc { cursor: pointer; transition: transform .15s ease; }
      .links { display: flex; gap: 8px; margin-top: 12px; }
      .links button { background: var(--pc-fill); border-radius: 12px; padding: 7px 11px; font-size: 13px; font-weight: 500; display: flex; gap: 5px; align-items: center; --mdc-icon-size: 16px; color: var(--pc-sub); }
    </style>
    <div class="page">
      <div class="col">
        <div class="card clockc" data-act="nav|${esc(C.base + "clock")}">${this._analog(124)}
          <div class="date"><div class="dd"><b>${esc(n.toLocaleDateString(C.locale, { weekday: "short" }))}</b> ${esc(n.toLocaleDateString(C.locale, { month: "short" }))}</div>
            <div class="dn">${n.getDate()}</div><div class="dtime">${hhmm(n)}</div></div></div>
        <button class="card wx" data-act="hash|#weather"><div class="loc">Home</div>
          <div class="tmp">${wa.temperature != null ? Math.round(wa.temperature) : "–"}<sup>${esc(wa.temperature_unit || "°C")}</sup></div>
          <div class="sub">${esc(WNAME(w.state))} · Humidity ${wa.humidity != null ? Math.round(wa.humidity) + "%" : "–"}</div>
          <ha-icon class="wi" icon="${WICON[w.state] || "mdi:weather-cloudy"}"></ha-icon></button>
        <div class="card h24"><div class="lbl">Next 24 hours</div>${this._curve()}
          <div class="sun"><div><ha-icon icon="mdi:weather-sunset-up"></ha-icon><span><small>Sunrise</small><b>${rs}</b></span></div>
            <div><ha-icon icon="mdi:weather-sunset-down"></ha-icon><span><small>Sunset</small><b>${ss}</b></span></div></div></div>
      </div>
      <div class="col">
        <div class="rooms">${rooms}</div>
        <div class="scenes">${scenes}</div>
        <div class="card"><div class="lbl">Today</div><div class="today">
          <ha-icon icon="mdi:lightbulb-outline"></ha-icon><div class="v">${lightsOn ? `${lightsOn} of ${LAMPS.length} lights on` : "All lights off"}</div>
          ${switches.map((r) => `<ha-icon icon="${r.switch.icon}"></ha-icon><div class="v">${esc(r.switch.name)} ${esc(OFFLINE.includes(st(r.switch.entity).state) ? "offline" : st(r.switch.entity).state)}</div>`).join("")}
          ${set ? `<ha-icon icon="mdi:weather-sunset"></ha-icon><div class="v">Sunset at ${ss}</div>` : ""}</div>
          <div class="links"><button data-act="hash|#backgrounds"><ha-icon icon="mdi:image-outline"></ha-icon>Background</button></div></div>
      </div>
      <div class="col">${np}${art}</div>
    </div>`;
  }

  // ---------------- Echo Show-style wall layout  ----------------
  // The painting of the moment fills the screen like a photo frame; big time bottom-left with a rotating
  // info card above it; a column of Echo-like widgets on the right (weather, smart-home favourites, music, today).
  _echo() {
    const h = this._hass, n = new Date();
    const st = (e) => h.states[e] || { state: "unavailable", attributes: {} };
    const th = document.documentElement.dataset.panelTheme || "light", lt = th === "light";
    const w = st(C.weather), wa = w.attributes;
    const ai = parseInt(st("input_number.art_index").state, 10) || 0;
    const cap = (this._config.captions || [])[ai] || ["", "", ""];
    const fact = (this._config.facts || [])[ai] || "";
    const cnt = (ids) => ids.filter((e) => st(e).state === "on").length;
    const nAll = cnt(LAMPS);
    const hrs = (this._fc || []).slice(1, 6);
    const hi = this._fc && this._fc.length ? Math.round(Math.max(...this._fc.slice(0, 24).map((f) => f.temperature))) : null;
    const lo = this._fc && this._fc.length ? Math.round(Math.min(...this._fc.slice(0, 24).map((f) => f.temperature))) : null;
    const set = h.states["sensor.sun_next_setting"], rise = h.states["sensor.sun_next_rising"];
    const greet = n.getHours() < 12 ? "Good morning" : n.getHours() < 18 ? "Good afternoon" : "Good evening";

    // rotating info card (Echo's "things to try" spot)
    const slides = [
      fact && { k: "On the wall", icon: "mdi:palette-outline", t: cap[0], s: fact },
      set && { k: "Sunset", icon: "mdi:weather-sunset-down", t: `Sunset at ${hhmm(new Date(set.state))}`, s: rise ? `Sunrise tomorrow at ${hhmm(new Date(rise.state))}` : "" },
    ].filter(Boolean);
    const si = (this._slide || 0) % Math.max(1, slides.length), sl = slides[si];

    // smart home favourites: tap toggles, the small dots button opens the room's full controls
    const tile = (name, icon, on, sub, act, more) => `<button class="tile ${on ? "on" : ""}" data-act="${act}">
        <ha-icon icon="${icon}"></ha-icon><span class="tn">${esc(name)}</span><span class="ts">${esc(sub)}</span>
        ${more ? `<span class="more" data-act="hash|${more}"><ha-icon icon="mdi:dots-horizontal"></ha-icon></span>` : ""}</button>`;
    const tiles = [
      ...ROOMS.map((r) => {
        if (r.ids.length) { const n = cnt(r.ids); return tile(r.name, r.icon, n > 0, n ? `${n} on` : "Off", "group|" + r.ids.join(","), r.hash); }
        if (r.switch) { const x = st(r.switch.entity).state;
          return tile(r.switch.name, r.switch.icon, x === "on", OFFLINE.includes(x) ? "Offline" : x === "on" ? "On" : "Off", "switch|" + r.switch.entity, r.hash); }
        return tile(r.name, r.icon, false, "", "hash|" + r.hash);
      }),
      ...C.scenes.slice(0, 2).map((x) => tile(x.name, x.icon, false, "Scene", "scene|" + x.entity)),
      tile("All off", "mdi:power", false, nAll ? `${nAll} lights on` : "All off", "off|all"),
    ].join("");

    const p = bestPlayer(h);
    let music;
    if (p) {
      const a = h.states[p].attributes, playing = h.states[p].state === "playing";
      music = `<div class="w np" data-act="player|${p}">
        <div class="cov" style="${a.entity_picture ? `background-image:url('${esc(a.entity_picture)}')` : ""}">${a.entity_picture ? "" : `<ha-icon icon="mdi:music"></ha-icon>`}</div>
        <div class="npi"><div class="wk">Now playing</div><div class="npt">${esc(a.media_series_title || a.media_title || "Playing")}</div>
          <div class="nps">${esc(a.media_series_title ? a.media_title : [a.media_artist, a.media_album_name].filter(Boolean).join(" · "))}</div></div>
        <div class="npc"><button data-act="mp|media_previous_track|${p}"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
          <button class="pp" data-act="mp|media_play_pause|${p}"><ha-icon icon="${playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
          <button data-act="mp|media_next_track|${p}"><ha-icon icon="mdi:skip-next"></ha-icon></button></div></div>`;
    } else {
      music = `<div class="w"><div class="wk">Music</div><div class="chips">${C.radio.slice(0, 4).map((r) =>
        `<button class="chip" data-act="radio|${esc(r.query)}"><ha-icon icon="mdi:radio"></ha-icon>${esc(r.name)}</button>`).join("")}</div></div>`;
    }
    const nav = [["mdi:music-note-outline", "media"], ["mdi:chart-donut", "system"], ["mdi:palette-outline", "art"], ["mdi:clock-outline", "clock"]]
      .filter(([, pg]) => C.pages.includes(pg))
      .map(([ic, pg]) => `<button class="nb" data-act="nav|${C.base}${pg}"><ha-icon icon="${ic}"></ha-icon></button>`).join("");

    const W = lt ? { card: "rgba(255,255,255,.72)", ink: "#111", sub: "rgba(0,0,0,.55)", tile: "rgba(0,0,0,.05)", line: "rgba(0,0,0,.06)" }
                 : { card: "rgba(18,20,24,.62)", ink: "#fff", sub: "rgba(255,255,255,.62)", tile: "rgba(255,255,255,.08)", line: "rgba(255,255,255,.08)" };
    const CYAN = "#00CAFF";
    return `<style>${BASE_CSS}
      :host { z-index: 1; }
      .bg { position: absolute; inset: 0; background: #000 url('/local/art/${String(ai).padStart(2, "0")}.jpg') center/cover no-repeat; }
      .bg::after { content: ""; position: absolute; inset: 0;
        background: linear-gradient(90deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,.12) 45%, rgba(0,0,0,.35) 100%),
                    linear-gradient(0deg, rgba(0,0,0,.6) 0%, rgba(0,0,0,0) 45%); }
      .page { position: absolute; inset: 0; display: grid; grid-template-columns: 1fr 392px; gap: 22px; padding: 22px 22px 22px 34px; color: #fff; }
      .left { position: relative; display: flex; flex-direction: column; justify-content: space-between; min-width: 0; padding-bottom: 64px; }
      .top { display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 500; text-shadow: 0 1px 8px rgba(0,0,0,.4); }
      .top .hi { opacity: .9; }
      .slide { max-width: 560px; padding: 18px 22px; border-radius: 22px; background: rgba(12,14,18,.42); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
        border: 1px solid rgba(255,255,255,.08); animation: fade .8s ease; }
      @keyframes fade { from { opacity: 0; transform: translateY(8px); } }
      .slide .k { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${CYAN}; --mdc-icon-size: 18px; }
      .slide .t { font-size: 24px; font-weight: 600; margin-top: 8px; line-height: 1.2; }
      .slide .s { font-size: 16px; line-height: 1.45; opacity: .82; margin-top: 6px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      .dots { display: flex; gap: 6px; margin-top: 12px; } .dots i { width: 6px; height: 6px; border-radius: 3px; background: rgba(255,255,255,.35); } .dots i.on { width: 18px; background: #fff; }
      .clock { text-shadow: 0 2px 24px rgba(0,0,0,.35); }
      .dtime { font-size: 128px; font-weight: 300; line-height: .95; letter-spacing: -4px; font-variant-numeric: tabular-nums; }
      .dl { display: flex; align-items: center; gap: 10px; font-size: 22px; font-weight: 400; margin-top: 8px; --mdc-icon-size: 26px; opacity: .92; }
      .cred { position: absolute; right: 0; bottom: 64px; font-size: 13px; opacity: .7; text-align: right; max-width: 46%; text-shadow: 0 1px 6px rgba(0,0,0,.6); }
      .right { display: flex; flex-direction: column; justify-content: space-between; gap: 14px; min-height: 0; overflow-y: auto; scrollbar-width: none; padding-bottom: 2px; }
      .right::-webkit-scrollbar { display: none; }
      .navrow { display: flex; justify-content: flex-end; gap: 8px; }
      .nb { width: 44px; height: 44px; border-radius: 22px; display: flex; align-items: center; justify-content: center; background: ${W.card};
        color: ${W.ink}; backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); --mdc-icon-size: 22px; }
      .w { background: ${W.card}; color: ${W.ink}; border-radius: 22px; padding: 16px 18px; backdrop-filter: blur(24px) saturate(150%);
        -webkit-backdrop-filter: blur(24px) saturate(150%); box-shadow: 0 10px 30px rgba(0,0,0,.18); }
      .wk { font-size: 13px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: ${W.sub}; }
      .wx { display: flex; align-items: center; gap: 14px; margin-top: 6px; }
      .wx ha-icon { --mdc-icon-size: 52px; color: ${lt ? "#f0a400" : "#ffd36b"}; }
      .wx .tp { font-size: 56px; font-weight: 300; line-height: 1; letter-spacing: -2px; }
      .wx .cd { font-size: 16px; font-weight: 500; } .wx .hl { font-size: 14px; color: ${W.sub}; margin-top: 2px; }
      .hrs { display: grid; grid-template-columns: repeat(5, 1fr); margin-top: 12px; padding-top: 10px; border-top: 1px solid ${W.line}; text-align: center; font-size: 13px; color: ${W.sub}; }
      .hrs b { display: block; color: ${W.ink}; font-weight: 600; font-size: 15px; } .hrs > div { display: flex; flex-direction: column; align-items: center; gap: 3px; }
      .hrs ha-icon { display: block; --mdc-icon-size: 22px; color: ${W.ink}; opacity: .8; }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 10px; }
      .tile { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 12px; border-radius: 16px; min-height: 92px;
        background: ${W.tile}; text-align: left; --mdc-icon-size: 26px; transition: transform .12s ease, background .2s; }
      .tile:active { transform: scale(.96); }
      .tile ha-icon { margin-bottom: auto; color: ${W.sub}; }
      .tile .tn { font-size: 14px; font-weight: 600; line-height: 1.15; } .tile .ts { font-size: 12px; color: ${W.sub}; }
      .tile.on { background: ${CYAN}; color: #00222e; } .tile.on ha-icon, .tile.on .ts { color: #00222e; }
      .more { position: absolute; right: 6px; top: 6px; width: 30px; height: 30px; border-radius: 15px; display: flex; align-items: center; justify-content: center; --mdc-icon-size: 18px; }
      .more ha-icon { margin: 0 !important; color: inherit !important; }
      .np { display: grid; grid-template-columns: 64px 1fr; gap: 12px; align-items: center; cursor: pointer; }
      .cov { width: 64px; height: 64px; border-radius: 12px; background: ${W.tile} center/cover; display: flex; align-items: center; justify-content: center; }
      .npi { min-width: 0; } .npt { font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
      .nps { font-size: 13px; color: ${W.sub}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .npc { grid-column: 1 / -1; display: flex; justify-content: center; align-items: center; gap: 26px; --mdc-icon-size: 28px; }
      .npc .pp { width: 48px; height: 48px; border-radius: 24px; background: ${CYAN}; color: #00222e; display: flex; align-items: center; justify-content: center; }
      .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
      .chip { display: flex; align-items: center; gap: 6px; padding: 9px 12px; border-radius: 14px; background: ${W.tile}; font-size: 14px; font-weight: 500; --mdc-icon-size: 16px; }
      .today { display: flex; flex-direction: column; gap: 9px; margin-top: 10px; font-size: 15px; }
      .today div { display: flex; align-items: center; gap: 10px; --mdc-icon-size: 20px; } .today ha-icon { color: ${W.sub}; }
    </style>
    <div class="bg"></div>
    <div class="page">
      <div class="left">
        <div class="top"><span class="hi">${greet}</span></div>
        <div>
          ${sl ? `<div class="slide" data-act="nav|${esc(C.base + "art")}"><div class="k"><ha-icon icon="${sl.icon}"></ha-icon>${esc(sl.k)}</div>
            <div class="t">${esc(sl.t)}</div>${sl.s ? `<div class="s">${esc(sl.s)}</div>` : ""}
            <div class="dots">${slides.map((_, i) => `<i class="${i === si ? "on" : ""}"></i>`).join("")}</div></div>` : ""}
          <div class="clock" style="margin-top:26px"><div class="dtime">${hhmm(n)}</div>
            <div class="dl"><ha-icon icon="${WICON[w.state] || "mdi:weather-cloudy"}"></ha-icon>
              ${esc(n.toLocaleDateString(C.locale, { weekday: "long", day: "numeric", month: "long" }))} · ${wa.temperature != null ? Math.round(wa.temperature) + "°" : ""}</div></div>
        </div>
        <div class="cred">${esc(cap[0])}<br>${esc(cap[1])}${cap[2] ? " · " + esc(cap[2]) : ""}</div>
      </div>
      <div class="right">
        <div class="navrow">${nav}</div>
        <div class="w" data-act="hash|#weather"><div class="wk">Weather · Home</div>
          <div class="wx"><ha-icon icon="${WICON[w.state] || "mdi:weather-cloudy"}"></ha-icon>
            <div class="tp">${wa.temperature != null ? Math.round(wa.temperature) : "–"}°</div>
            <div><div class="cd">${esc(WNAME(w.state))}</div><div class="hl">${hi != null ? `H ${hi}° · L ${lo}°` : `Humidity ${wa.humidity ?? "–"}%`}</div></div></div>
          ${hrs.length ? `<div class="hrs">${hrs.map((f) => `<div>${new Date(f.datetime).getHours()}:00<ha-icon icon="${WICON[f.condition] || "mdi:weather-cloudy"}"></ha-icon><b>${Math.round(f.temperature)}°</b></div>`).join("")}</div>` : ""}
        </div>
        <div class="w"><div class="wk">Smart Home</div><div class="grid">${tiles}</div></div>
        ${music}
      </div>
    </div>`;
  }

}
customElements.get("panel-homeview") || customElements.define("panel-homeview", PanelHomeview);
})();
