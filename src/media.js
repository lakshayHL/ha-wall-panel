// HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence
// Media, art and clock cards (plain web components, no framework).
//   custom:panel-art-card    big album-art "now playing", with whatever plays elsewhere listed underneath
//   custom:panel-art-frame   the painting gallery
//   custom:panel-clock       digital / analog clock, also the screensaver
//   window.panelPlayer       full-screen player, opened by tapping "now playing"
const C = window.WALL_PANEL;
const GLASS = `background: rgba(18,14,12,0.42); backdrop-filter: var(--panel-blur, blur(30px) saturate(150%));
  -webkit-backdrop-filter: var(--panel-blur, blur(30px) saturate(150%)); border: 1px solid rgba(255,255,255,0.07);
  border-radius: 28px; box-shadow: 0 24px 48px -16px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.10);
  background-image: linear-gradient(160deg, rgba(255,255,255,0.09), rgba(255,255,255,0.02) 45%);`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Which room each player is in, and whether it is "near" the panel (shown big) or not (shown as a small line).
const PLAYER_ROOMS = C.player_rooms.map((r) => ({ re: new RegExp(r.match, "i"), name: r.name, near: !!r.near }));
function roomOf(entity, s) {
  const key = entity + " " + ((s && s.attributes.friendly_name) || "");
  return PLAYER_ROOMS.find((r) => r.re.test(key)) || { name: (s && s.attributes.friendly_name) || entity, near: false };
}

// TVs and Plex apps: no volume slider (Plex's in-app volume is separate from the TV's and easy to knock down)
const TV_RE = new RegExp(C.tv_match, "i");
const tvLike = (e, a) => TV_RE.test(e) || a.media_content_type === "episode" || a.media_content_type === "movie" || a.media_content_type === "tvshow";

window.wallPanelUtil = { roomOf, tvLike };

class PanelArtCard extends HTMLElement {
  setConfig(config) {
    this._config = { entities: [], empty: "Nothing playing", ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  set hass(hass) {
    this._hass = hass;
    const st = (e) => hass.states[e];
    const live = (e) => st(e) && ["playing", "paused"].includes(st(e).state);
    // candidates: Plex players, Music Assistant players (only when MA is the source), and Cast/DLNA devices
    const all = Object.keys(hass.states).filter((e) => e.startsWith("media_player.") && live(e));
    const isMA = (e) => this._config.entities.includes(e);
    const maSrcOk = (e) => { const src = st(e).attributes.source || st(e).attributes.active_source; return !src || /music assistant/i.test(src); };
    const rank = (e) => e.startsWith("media_player.plex_") ? 0 : isMA(e) ? 1 : 2;
    const byRoom = new Map();
    for (const e of all) {
      if (isMA(e) && !maSrcOk(e)) continue;               // e.g. MA mirror of a Plex session
      const room = roomOf(e, st(e));
      const cur = byRoom.get(room.name);
      const better = !cur || (st(e).state === "playing" && st(cur.e).state !== "playing") ||
        (st(e).state === st(cur.e).state && rank(e) < rank(cur.e));
      if (better) byRoom.set(room.name, { e, room });
    }
    const list = [...byRoom.values()];
    const near = list.filter((x) => x.room.near).sort((a, b) => (st(a.e).state === "playing" ? -1 : 1));
    const far = list.filter((x) => !x.room.near);
    // tapping an "Elsewhere" row pins that player as the big card (until it stops or you tap "Back to nearby")
    if (this._pin && !list.some((x) => x.e === this._pin)) this._pin = null;
    const pinned = this._pin ? list.find((x) => x.e === this._pin) : null;
    const main = pinned || near[0] || null;
    const others = [...near, ...far].filter((x) => x !== main);
    const sig = (x) => [x.e, st(x.e).state, st(x.e).attributes.entity_picture, st(x.e).attributes.media_title];
    const key = JSON.stringify([this._pin, main && sig(main), Math.round(((main && st(main.e).attributes.volume_level) || 0) * 100),
                                others.map(sig)]);
    if (key === this._key) return;
    this._key = key;
    this._others = others;
    this._room = main && main.room.name;
    this._render(main && main.e);
  }
  getCardSize() { return 6; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }

  _call(service, data = {}) {
    this._hass.callService("media_player", service, { entity_id: this._active, ...data }).catch(() => {});
  }

  _render(active) {
    this._active = active;
    const s = active ? this._hass.states[active] : null;
    const a = s ? s.attributes : {};
    const art = a.entity_picture || "";
    const playing = s && s.state === "playing";
    this.shadowRoot.innerHTML = `<style>
      ha-card { ${GLASS} overflow: hidden; position: relative; color: #F4EFEA; }
      .bg { position: absolute; inset: -40px; background: center/cover; filter: blur(40px) saturate(140%); opacity: .55; }
      .wrap { position: relative; padding: 18px; display: flex; flex-direction: column; gap: 14px; }
      .art { width: 100%; aspect-ratio: 1; border-radius: 20px; background: rgba(255,255,255,0.06) center/cover;
        box-shadow: 0 24px 50px -16px rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center;
        --mdc-icon-size: 64px; color: rgba(244,239,234,0.35); }
      .t { font-size: 20px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .s { font-size: 14px; opacity: .65; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ctl { display: flex; justify-content: center; align-items: center; gap: 22px; --mdc-icon-size: 30px; }
      .ctl button { background: none; border: none; color: inherit; padding: 6px; border-radius: 50%; }
      .ctl .pp { background: rgba(255,255,255,0.92); color: #1a1410; width: 62px; height: 62px; --mdc-icon-size: 34px; }
      input[type=range] { width: 100%; accent-color: #E8B26A; }
      .vol { display: flex; align-items: center; gap: 10px; --mdc-icon-size: 20px; opacity: .85; }
      .empty { padding: 26px 20px; display: flex; align-items: center; gap: 14px; opacity: .6; --mdc-icon-size: 28px; }
      .else { position: relative; padding: 4px 14px 14px; border-top: 1px solid rgba(255,255,255,0.07); }
      .eh { font-size: 12px; opacity: .55; margin: 10px 4px 6px; text-transform: uppercase; letter-spacing: .06em; }
      .row { display: flex; align-items: center; gap: 12px; padding: 6px 4px; }
      .th { width: 40px; height: 40px; border-radius: 10px; flex: none; background: rgba(255,255,255,0.07) center/cover;
        display: flex; align-items: center; justify-content: center; --mdc-icon-size: 20px; opacity: .9; }
      .tx { flex: 1; min-width: 0; } .rt { font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .rs { font-size: 12px; opacity: .6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .art.wide { aspect-ratio: 2/3; width: 62%; align-self: center; }
      .row { cursor: pointer; border-radius: 12px; } .row:active { background: rgba(255,255,255,0.06); }
      .back { background: rgba(255,255,255,0.10); border: none; color: inherit; font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 12px; }
      .rp { background: rgba(255,255,255,0.08); border: none; color: inherit; width: 36px; height: 36px; border-radius: 50%; --mdc-icon-size: 18px; }
    </style>
    <ha-card>${s ? `
      <div class="bg" style="${art ? `background-image:url('${esc(art)}')` : ""}"></div>
      <div class="wrap">
        <div class="art ${tvLike(active, a) ? "wide" : ""}" style="${art ? `background-image:url('${esc(art)}')` : ""}">${art ? "" : `<ha-icon icon="mdi:music"></ha-icon>`}</div>
        <div><div class="t">${esc(a.media_series_title || a.media_title || "Playing")}</div>
          <div class="s">${esc((a.media_series_title ? [a.media_season != null && a.media_episode != null ? `S${a.media_season}E${a.media_episode}` : "", a.media_title] : [a.media_artist, a.media_album_name]).filter(Boolean).join(" · ") || a.friendly_name)}</div></div>
        <div class="ctl">
          <button class="prev"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
          <button class="pp"><ha-icon icon="${playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
          <button class="next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
        </div>
        ${tvLike(active, a) ? "" : `<div class="vol"><ha-icon icon="mdi:volume-high"></ha-icon>
          <input type="range" min="0" max="100" value="${Math.round((a.volume_level || 0) * 100)}"></div>`}
        <div class="s" style="text-align:center">${esc(this._room || a.friendly_name)}${this._pin ? ` · <button class="back">Back to nearby</button>` : ""}</div>
      </div>` : `<div class="empty"><ha-icon icon="mdi:music-note-off-outline"></ha-icon>${esc(this._config.empty)}</div>`}
      ${(this._others || []).length ? `<div class="else"><div class="eh">Elsewhere</div>${this._others.map((o) => {
        const oa = this._hass.states[o.e].attributes; const op = oa.entity_picture;
        return `<div class="row" data-e="${o.e}">
          <div class="th" style="${op ? `background-image:url('${esc(op)}')` : ""}">${op ? "" : `<ha-icon icon="mdi:play-circle-outline"></ha-icon>`}</div>
          <div class="tx"><div class="rt">${esc(oa.media_series_title || oa.media_title || oa.app_name || "Playing")}</div>
            <div class="rs">${esc(o.room.name)} · ${this._hass.states[o.e].state === "paused" ? "Paused" : "Playing"}${oa.media_series_title && oa.media_title ? " · " + esc(oa.media_title) : ""}</div></div>
          <button class="rp"><ha-icon icon="${this._hass.states[o.e].state === "playing" ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
        </div>`; }).join("")}</div>` : ""}
    </ha-card>`;
    this.shadowRoot.querySelectorAll(".else .row").forEach((r) => r.addEventListener("click", () => {
      this._pin = r.dataset.e; this._key = null; this.hass = this._hass;
    }));
    const bk = this.shadowRoot.querySelector(".back");
    if (bk) bk.addEventListener("click", () => { this._pin = null; this._key = null; this.hass = this._hass; });
    this.shadowRoot.querySelectorAll(".else .rp").forEach((b) => b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const e = b.closest(".row").dataset.e;
      this._hass.callService("media_player", "media_play_pause", { entity_id: e }).catch(() => {});
    }));
    if (!s) return;
    const sr = this.shadowRoot;
    sr.querySelectorAll(".wrap > .art, .wrap > div:nth-child(2)").forEach((el) => el.addEventListener("click", () => {
      if (window.panelPlayer) window.panelPlayer.open(active);
    }));
    sr.querySelector(".pp").addEventListener("click", () => this._call("media_play_pause"));
    sr.querySelector(".prev").addEventListener("click", () => this._call("media_previous_track"));
    sr.querySelector(".next").addEventListener("click", () => this._call("media_next_track"));
    const vol = sr.querySelector(".vol input");
    if (vol) vol.addEventListener("change", (e) => this._call("volume_set", { volume_level: e.target.value / 100 }));
  }
}
customElements.get("panel-art-card") || customElements.define("panel-art-card", PanelArtCard);


// ---------- Art mode: painting in a frame on a gallery wall ----------
// Styles (tap the screen to show controls): framed (wood frame + mat), gallery (thin black frame),
// fit (whole painting over a blurred copy — no black bars), fill (edge to edge, cropped).
const ART_STYLES = [
  { id: "framed", name: "Framed", icon: "mdi:image-frame" },
  { id: "gallery", name: "Gallery", icon: "mdi:checkbox-blank-outline" },
  { id: "fit", name: "Fit", icon: "mdi:fit-to-screen-outline" },
  { id: "fill", name: "Fill", icon: "mdi:fullscreen" },
];
class PanelArtFrame extends HTMLElement {
  setConfig(config) {
    this._config = { entity: "input_number.art_index", count: 1, captions: [], info: [], home: C.base + "home", ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._style = localStorage.getItem("panelArtStyle") || "framed";
    this._label = localStorage.getItem("panelArtLabel") || "full";  // full | title | off
    this._fact = localStorage.getItem("panelArtFact") !== "off";       // "Did you know?" fun fact
  }
  set hass(hass) {
    this._hass = hass;
    const i = parseInt((hass.states[this._config.entity] || {}).state || "0", 10) || 0;
    if (i === this._i && this.shadowRoot.innerHTML) return;
    if (this._pending === i) return;
    // load the next painting first so the screen never flashes empty
    this._pending = i;
    const img = new Image();
    const show = () => { if (this._pending !== i) return; this._pending = null; this._i = i; this._render(); };
    img.onload = show; img.onerror = show;
    img.src = `/local/art/${String(i).padStart(2, "0")}.jpg`;
  }
  getCardSize() { return 12; }

  _set(v) {
    const n = this._config.count;
    this._hass.callService("input_number", "set_value", { entity_id: this._config.entity, value: ((v % n) + n) % n });
  }
  // scrollable gallery of every painting, grouped by where it comes from
  _browseHtml(cur) {
    const ORDER = ["India", "United Kingdom", "Europe", "Nordic", "Around the world", "Art Institute of Chicago"];
    const caps = this._config.captions, info = this._config.info;
    const groups = {};
    caps.forEach((c, i) => { const r = (info[i] || {}).region || "Art Institute of Chicago"; (groups[r] = groups[r] || []).push(i); });
    const regions = ORDER.filter((r) => groups[r]).concat(Object.keys(groups).filter((r) => !ORDER.includes(r)));
    // "Must-know": the world's most recognised paintings, in order (info[i].famous = rank)
    const must = caps.map((c, i) => i).filter((i) => (info[i] || {}).famous).sort((a, b) => info[a].famous - info[b].famous);
    if (must.length) groups["Must-know"] = must;
    const sel = this._region && groups[this._region] ? this._region : "all";
    const shown = sel === "all" ? regions : [sel];
    const label = (r) => r === "Art Institute of Chicago" ? "Chicago" : r;
    return `<div class="browse">
      <div class="bh"><div class="bt">Paintings<span>${caps.length}</span></div>
        <button class="rchip ${sel === "all" ? "on" : ""}" data-r="all">All</button>
        ${must.length ? `<button class="rchip must ${sel === "Must-know" ? "on" : ""}" data-r="Must-know">★ Must-know · ${must.length}</button>` : ""}
        ${regions.map((r) => `<button class="rchip ${sel === r ? "on" : ""}" data-r="${esc(r)}">${esc(label(r))} · ${groups[r].length}</button>`).join("")}
        <button class="bx" data-a="bclose"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="bgrid">${shown.map((r) => `<div class="sec">${esc(r === "Must-know" ? "The world's most recognised paintings" : r)}</div><div class="tiles">${groups[r].map((i) =>
        `<button class="tile ${i === cur ? "cur" : ""}" data-i="${i}">${r === "Must-know" ? `<span class="rank">${info[i].famous}</span>` : ""}<img loading="lazy" src="/local/art/t/${String(i).padStart(2, "0")}.jpg" alt="">
          <span class="tt">${esc(caps[i][0])}</span><span class="ta">${esc(caps[i][1])}${(info[i] || {}).where ? " · " + esc(info[i].where) : ""}</span></button>`).join("")}</div>`).join("")}
      </div></div>`;
  }
  _showControls() {
    this._controls = true; this._render();
    clearTimeout(this._hide);
    this._hide = setTimeout(() => { this._controls = false; this._render(); }, 6000);
  }

  _render() {
    const i = this._i || 0;
    const url = `/local/art/${String(i).padStart(2, "0")}.jpg`;
    const cap = this._config.captions[i] || ["", "", ""];
    const info = this._config.info[i] || {};
    const side = this._label === "full" && (this._style === "framed" || this._style === "gallery");
    const s = this._style;
    const bar = this._controls ? `<div class="bar">
        <button data-a="home"><ha-icon icon="mdi:home-variant-outline"></ha-icon></button>
        <span class="sep"></span>
        <button data-a="prev"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
        <button data-a="next"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
        <button data-a="browse"><ha-icon icon="mdi:view-grid-outline"></ha-icon><span>Browse</span></button>
        <span class="sep"></span>
        ${ART_STYLES.map((x) => `<button class="${x.id === s ? "on" : ""}" data-s="${x.id}">
          <ha-icon icon="${x.icon}"></ha-icon><span>${x.name}</span></button>`).join("")}
        <span class="sep"></span>
        <button class="${this._fact ? "on" : ""}" data-a="fact"><ha-icon icon="mdi:lightbulb-on-outline"></ha-icon><span>Fun fact</span></button>
        <button class="${this._label !== "off" ? "on" : ""}" data-a="cap"><ha-icon icon="${this._label === "full" ? "mdi:text-box-outline" : this._label === "title" ? "mdi:format-title" : "mdi:text-box-remove-outline"}"></ha-icon><span>${this._label === "full" ? "Story" : this._label === "title" ? "Title" : "No label"}</span></button>
      </div>` : "";
    this.shadowRoot.innerHTML = `<style>
      :host { position: fixed; inset: 0; z-index: 5; display: block; }
      .room { position: absolute; inset: 0; overflow: hidden; background: #15110e; }
      /* gallery wall: warm dark plaster with a soft spotlight from above */
      .wall { position: absolute; inset: 0;
        background: radial-gradient(ellipse 60% 55% at 50% 38%, rgba(255,236,210,0.16), rgba(255,236,210,0) 70%),
          radial-gradient(ellipse at 50% 120%, rgba(0,0,0,0.55), rgba(0,0,0,0) 60%),
          linear-gradient(180deg, #2a231e 0%, #1c1713 100%); }
      .blur { position: absolute; inset: -60px; background: url('${url}') center/cover; filter: blur(50px) brightness(0.45) saturate(1.2); }
      .stage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
      img { display: block; transition: opacity .8s; }
      .framed .frame { padding: 3.6vmin; background: #f1ece3;
        border: 2.2vmin solid; border-image: linear-gradient(140deg, #5a4331 0%, #2a1d14 35%, #47331f 65%, #1b130d 100%) 1;
        box-shadow: 0 4vmin 7vmin rgba(0,0,0,0.55), 0 1vmin 2vmin rgba(0,0,0,0.4),
          inset 0 0 0 1px rgba(0,0,0,0.12), inset 0 0.6vmin 1.2vmin rgba(0,0,0,0.18); }
      .framed img { max-width: 64vw; max-height: 64vh; box-shadow: 0 0 0 1px rgba(0,0,0,0.25), inset 0 0 6px rgba(0,0,0,.3); }
      .gallery .frame { border: 1.1vmin solid #0d0b0a; box-shadow: 0 0 0 1px rgba(255,255,255,0.05), 0 4vmin 8vmin rgba(0,0,0,0.6); }
      .gallery img { max-width: 80vw; max-height: 78vh; }
      .fit img { max-width: 100vw; max-height: 100vh; box-shadow: 0 3vmin 8vmin rgba(0,0,0,0.6); }
      .fill .stage { display: block; }
      .fill img { width: 100vw; height: 100vh; object-fit: cover; }
      .label { position: absolute; left: 4vmin; bottom: 4vmin; padding: 12px 18px; border-radius: 6px;
        background: rgba(245,240,232,0.92); color: #2a221c; box-shadow: 0 8px 24px rgba(0,0,0,0.35);
        font-family: Georgia, 'Times New Roman', serif; max-width: 40vw; }
      .label .n { font-size: 18px; font-style: italic; } .label .a { font-size: 13px; opacity: .75; margin-top: 2px; }
      .label .m { font-size: 12px; opacity: .6; margin-top: 2px; }
      .label .d { font-size: 13.5px; line-height: 1.5; margin-top: 10px; opacity: .9; }
      .label .w { display: flex; align-items: center; gap: 6px; font-size: 12px; opacity: .7; margin-top: 10px; --mdc-icon-size: 15px; }
      .label.full { max-width: 34vw; }
      .label .f { display: flex; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(0,0,0,0.12);
        font-size: 12.5px; line-height: 1.45; --mdc-icon-size: 16px; color: #6b4a1c; }
      .label .f ha-icon { flex: none; margin-top: 1px; } .label .f b, .factpill b { font-weight: 600; }
      .fit .label .f, .fill .label .f { color: #F2D29B; border-top-color: rgba(255,255,255,0.15); }
      .factpill { position: absolute; right: 4vmin; top: 4vmin; max-width: 30vw; display: flex; gap: 10px; padding: 12px 16px;
        border-radius: 14px; background: rgba(20,16,13,0.55); color: #F4EFEA; backdrop-filter: blur(16px);
        border: 1px solid rgba(255,255,255,0.1); font-size: 13px; line-height: 1.45; --mdc-icon-size: 18px; }
      .factpill ha-icon { color: #F2D29B; flex: none; }
      .side .stage { padding-left: 30vw; box-sizing: border-box; }
      .side.framed img { max-width: 52vw; } .side.gallery img { max-width: 58vw; }
      .side .label { left: 4.5vmin; bottom: auto; top: 50%; transform: translateY(-50%); width: 24vw; max-width: 24vw;
        padding: 18px 20px; }
      .fit .label, .fill .label { background: rgba(0,0,0,0.38); color: #F4EFEA; backdrop-filter: blur(16px);
        font-family: inherit; border-radius: 14px; border: 1px solid rgba(255,255,255,0.1); }
      .bar { position: absolute; left: 50%; bottom: 3vmin; transform: translateX(-50%); display: flex; align-items: center; gap: 6px;
        padding: 8px; border-radius: 26px; background: rgba(20,16,13,0.62); backdrop-filter: blur(24px);
        -webkit-backdrop-filter: blur(24px); border: 1px solid rgba(255,255,255,0.1); box-shadow: 0 14px 40px rgba(0,0,0,0.5); }
      .bar button { display: flex; align-items: center; gap: 6px; border: none; background: none; color: #F4EFEA;
        font: inherit; font-size: 13px; padding: 9px 12px; border-radius: 18px; --mdc-icon-size: 20px; }
      .bar button.on { background: rgba(232,178,106,0.35); }
      .bar .sep { width: 1px; height: 22px; background: rgba(255,255,255,0.12); margin: 0 2px; }
      .browse { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; color: #F4EFEA;
        background: rgba(14,12,10,0.88); backdrop-filter: blur(30px); -webkit-backdrop-filter: blur(30px); animation: bin .3s ease; }
      @keyframes bin { from { opacity: 0; } to { opacity: 1; } }
      .bh { display: flex; align-items: center; gap: 16px; padding: 22px 28px 14px; flex-wrap: wrap; }
      .bt { font-size: 26px; font-weight: 600; margin-right: auto; } .bt span { font-size: 15px; opacity: .55; font-weight: 400; margin-left: 6px; }
      .bh button { border: none; font: inherit; color: inherit; cursor: pointer; }
      .rchip { padding: 9px 15px; border-radius: 16px; background: rgba(255,255,255,0.08); font-size: 14px !important; }
      .rchip.on { background: #F2C27B; color: #1a1410 !important; font-weight: 600 !important; }
      .rank { position: absolute; left: 8px; top: 8px; z-index: 1; min-width: 30px; height: 30px; padding: 0 6px; box-sizing: border-box; border-radius: 15px;
        background: rgba(0,0,0,.6); backdrop-filter: blur(8px); color: #F2C27B; font-weight: 700; font-size: 14px; display: flex; align-items: center; justify-content: center; }
      .bx { width: 44px; height: 44px; border-radius: 50%; background: rgba(255,255,255,0.12); display: flex; align-items: center; justify-content: center; --mdc-icon-size: 24px; }
      .bgrid { flex: 1; overflow-y: auto; padding: 4px 28px 40px; -webkit-overflow-scrolling: touch; }
      .sec { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; opacity: .6; margin: 18px 2px 12px; font-weight: 600; }
      .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 18px 16px; }
      .tile { position: relative; border: none; background: none; color: inherit; font: inherit; text-align: left; padding: 0; cursor: pointer; min-width: 0; }
      .tile img { width: 100%; aspect-ratio: 4/5; object-fit: cover; border-radius: 12px; display: block; background: rgba(255,255,255,0.06);
        box-shadow: 0 10px 24px -12px rgba(0,0,0,0.7); transition: transform .2s; }
      .tile:active img { transform: scale(.96); }
      .tile.cur img { outline: 3px solid #F2C27B; outline-offset: 3px; }
      .tt { display: block; font-size: 13.5px; font-weight: 600; margin-top: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ta { display: block; font-size: 12px; opacity: .6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    </style>
    <div class="room ${s} ${side ? "side" : ""}">
      ${s === "fit" ? `<div class="blur"></div>` : s === "fill" ? "" : `<div class="wall"></div>`}
      <div class="stage">${s === "framed" || s === "gallery" ? `<div class="frame"><img src="${url}"></div>` : `<img src="${url}">`}</div>
      ${this._label !== "off" && cap[0] ? `<div class="label ${this._label}">
          <div class="n">${esc(cap[0])}</div><div class="a">${esc(cap[1])}${cap[2] ? " · " + esc(cap[2]) : ""}</div>
          ${this._label === "full" && info.medium ? `<div class="m">${esc(info.medium)}</div>` : ""}
          ${this._label === "full" && info.text ? `<div class="d">${esc(info.text)}</div>` : ""}
          ${this._label === "full" && info.where ? `<div class="w"><ha-icon icon="mdi:map-marker-outline"></ha-icon>${esc(info.where)}</div>` : ""}
          ${this._fact && info.fact && this._label === "full" ? `<div class="f"><ha-icon icon="mdi:lightbulb-on-outline"></ha-icon><div><b>Did you know?</b> ${esc(info.fact)}</div></div>` : ""}
        </div>` : ""}
      ${this._fact && info.fact && (this._label !== "full" || !cap[0]) ? `<div class="factpill"><ha-icon icon="mdi:lightbulb-on-outline"></ha-icon><div><b>Did you know?</b> ${esc(info.fact)}</div></div>` : ""}
      ${bar}
      ${this._browse ? this._browseHtml(i) : ""}
    </div>`;
    const sr = this.shadowRoot;
    const grid = sr.querySelector(".bgrid");
    if (grid) {
      if (this._scroll != null) grid.scrollTop = this._scroll;
      else { const cur = grid.querySelector(".tile.cur"); if (cur) grid.scrollTop = Math.max(0, cur.offsetTop - 120); }
      grid.addEventListener("scroll", () => { this._scroll = grid.scrollTop; }, { passive: true });
    }
    sr.querySelector(".room").addEventListener("click", (e) => {
      const b = e.target.closest ? e.target.closest("button") : null;
      if (!b) { if (this._browse) return; this._controls ? (this._controls = false, this._render()) : this._showControls(); return; }
      e.stopPropagation();
      if (b.dataset.i != null) { this._browse = false; this._scroll = null; this._set(Number(b.dataset.i)); this._showControls(); return; }
      if (b.dataset.r != null) { this._region = b.dataset.r; this._scroll = 0; this._render(); return; }
      if (b.dataset.a === "browse") { clearTimeout(this._hide); this._browse = true; this._controls = false; this._scroll = null; this._render(); return; }
      if (b.dataset.a === "bclose") { this._browse = false; this._scroll = null; this._render(); return; }
      if (b.dataset.s) { this._style = b.dataset.s; localStorage.setItem("panelArtStyle", this._style); this._showControls(); }
      else if (b.dataset.a === "fact") { this._fact = !this._fact; localStorage.setItem("panelArtFact", this._fact ? "on" : "off"); this._showControls(); }
      else if (b.dataset.a === "cap") {
        this._label = { full: "title", title: "off", off: "full" }[this._label] || "full";
        localStorage.setItem("panelArtLabel", this._label); this._showControls(); }
      else if (b.dataset.a === "prev") { this._set(this._i - 1); this._showControls(); }
      else if (b.dataset.a === "next") { this._set(this._i + 1); this._showControls(); }
      else if (b.dataset.a === "home") { history.pushState(null, "", this._config.home); window.dispatchEvent(new CustomEvent("location-changed")); }
    });
  }
}
customElements.get("panel-art-frame") || customElements.define("panel-art-frame", PanelArtFrame);

// ---------- Full-screen Now playing: window.panelPlayer.open(entity_id) ----------
// Gradient taken from the album art, big cover, progress (tap to seek), shuffle / previous / play / next / repeat,
// a volume slider, and — for Music Assistant speakers only — "Play on" to move the music to another speaker.
const MA_SPEAKERS = C.speakers.map((x) => [x.entity, x.name, x.icon]);
// The device whose own volume the slider should move. Plex apps report their in-app volume, which isn't what
// you hear, so for those (and TVs) use the Cast / Music Assistant entity of the same device.
const VOLUME_DEVICES = C.volume_devices.map((v) => [new RegExp(v.match, "i"), v.entities]);
function volEntity(h, e) {
  const st = h.states[e], ok = (x) => h.states[x] && h.states[x].state !== "unavailable" && (h.states[x].attributes.supported_features & 4);
  const isPlex = e.startsWith("media_player.plex_");
  if (!isPlex && st && st.attributes.volume_level != null && ok(e)) return e;
  const d = (VOLUME_DEVICES.find(([re]) => re.test(e + " " + ((st && st.attributes.friendly_name) || "").toLowerCase().replace(/ /g, "_"))) || [])[1];
  if (!d) return isPlex ? null : (ok(e) ? e : null);
  const cands = d.filter(ok);
  return cands.find((x) => h.states[x].attributes.volume_level != null) || cands[0] || null;
}
const F = { SEEK: 2, VOLUME_SET: 4, PREV: 16, NEXT: 32, SHUFFLE: 32768, REPEAT: 262144 };
const fmtT = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
const PLAYER_CSS = `
  :host { position: fixed; inset: 0; z-index: 9; display: block; font-family: Inter, -apple-system, Roboto, system-ui, sans-serif;
    color: #fff; -webkit-font-smoothing: antialiased; animation: pin .35s cubic-bezier(.16,.84,.3,1); }
  @keyframes pin { from { opacity: 0; transform: translateY(40px) scale(.98); } to { opacity: 1; transform: none; } }
  * { box-sizing: border-box; }
  button { font: inherit; color: inherit; background: none; border: none; padding: 0; cursor: pointer; }
  ha-icon { display: inline-flex; }
  .bg { position: absolute; inset: 0; transition: background 1.2s ease; }
  .blur { position: absolute; inset: -80px; background: center/cover; filter: blur(70px) saturate(150%); opacity: .45; transition: background-image .8s; }
  .shade { position: absolute; inset: 0; background: radial-gradient(ellipse at 30% 20%, rgba(255,255,255,.10), rgba(255,255,255,0) 60%),
    linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,.35) 100%); }
  .close { position: absolute; left: 24px; top: 20px; width: 48px; height: 48px; border-radius: 50%; background: rgba(255,255,255,.16);
    backdrop-filter: blur(12px); display: flex; align-items: center; justify-content: center; --mdc-icon-size: 30px; z-index: 2; }
  .wrap { position: absolute; inset: 0; display: grid; grid-template-columns: auto minmax(0, 560px); align-items: center; justify-content: center;
    gap: 6vw; padding: 70px 6vw 50px; }
  .cover { width: min(62vh, 40vw); aspect-ratio: 1; border-radius: 24px; background: rgba(255,255,255,.12) center/cover;
    box-shadow: 0 40px 80px -24px rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; --mdc-icon-size: 96px; color: rgba(255,255,255,.5);
    transition: transform .4s; }
  .cover.tv { aspect-ratio: 2/3; width: auto; height: min(66vh, 60vw); }
  .cover.paused { transform: scale(.92); }
  .dev { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase;
    opacity: .75; --mdc-icon-size: 18px; }
  .t { font-size: 34px; font-weight: 700; line-height: 1.15; margin-top: 12px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .s { font-size: 18px; opacity: .75; margin-top: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bar { margin-top: 26px; } .track { height: 6px; border-radius: 3px; background: rgba(255,255,255,.25); overflow: hidden; cursor: pointer; }
  .fill { height: 100%; background: #fff; border-radius: 3px; width: 0; }
  .times { display: flex; justify-content: space-between; font-size: 12px; opacity: .7; margin-top: 7px; font-variant-numeric: tabular-nums; }
  .ctl { display: flex; align-items: center; justify-content: space-between; margin-top: 18px; --mdc-icon-size: 40px; }
  .ctl .sm { --mdc-icon-size: 26px; opacity: .55; width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border-radius: 50%; }
  .ctl .sm.on { opacity: 1; background: rgba(255,255,255,.18); }
  .ctl .pp { width: 84px; height: 84px; border-radius: 50%; background: #fff; color: #111; --mdc-icon-size: 46px; display: flex; align-items: center; justify-content: center;
    box-shadow: 0 14px 30px rgba(0,0,0,.25); }
  .ctl button:active { transform: scale(.92); }
  .low { display: flex; flex-direction: column; gap: 22px; margin-top: 28px; max-width: 560px; }
  .volrow { display: flex; align-items: center; gap: 14px; }
  .vs { flex: 1; display: flex; align-items: center; gap: 12px; padding: 0 16px; height: 52px; border-radius: 26px; background: rgba(255,255,255,.12);
    backdrop-filter: blur(10px); --mdc-icon-size: 22px; touch-action: none; }
  .vs input { flex: 1; -webkit-appearance: none; appearance: none; height: 8px; border-radius: 4px; margin: 0; outline: none;
    background: linear-gradient(90deg, #fff var(--p), rgba(255,255,255,.25) var(--p)); }
  .vs input::-webkit-slider-thumb { -webkit-appearance: none; width: 26px; height: 26px; border-radius: 50%; background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.3); }
  .vs .pct { min-width: 46px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; font-size: 16px; }
  .stop { display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 20px; border-radius: 26px; background: rgba(255,255,255,.12);
    backdrop-filter: blur(10px); font-size: 15px; font-weight: 600; --mdc-icon-size: 22px; flex: none; }
  .on-lbl { font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; opacity: .65; margin-bottom: 8px; }
  .devs { display: flex; flex-wrap: wrap; gap: 8px; }
  .devs button { display: flex; align-items: center; gap: 6px; padding: 9px 13px; border-radius: 14px; background: rgba(255,255,255,.14);
    font-size: 13px; font-weight: 600; --mdc-icon-size: 17px; backdrop-filter: blur(10px); }
  .devs button.cur { background: #fff; color: #111; }
  .toast { position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); background: rgba(0,0,0,.55); backdrop-filter: blur(12px);
    padding: 10px 18px; border-radius: 16px; font-size: 14px; font-weight: 600; }
  .idle { opacity: .7; font-size: 15px; margin-top: 18px; }
`;
const panelPlayer = {
  open(entity) {
    if (!entity) return;
    this.e = entity;
    if (!this.host) {
      this.host = document.createElement("div");
      this.host.id = "panel-player";
      this.sr = this.host.attachShadow({ mode: "open" });
      this.sr.innerHTML = `<style>${PLAYER_CSS}</style><div class="bg"></div><div class="blur"></div><div class="shade"></div>
        <button class="close" aria-label="Close"><ha-icon icon="mdi:chevron-down"></ha-icon></button><div class="wrap"></div><div class="toastbox"></div>`;
      this.sr.querySelector(".close").addEventListener("click", () => this.close());
      this.sr.querySelector(".wrap").addEventListener("click", (ev) => this._click(ev));
      this._onLoc = () => { if (location.hash !== "#player") this.close(true); };
    }
    if (!this.host.isConnected) {
      document.body.appendChild(this.host);
      window.addEventListener("location-changed", this._onLoc);
      window.addEventListener("popstate", this._onLoc);
      // own hash: page swipes, pop-ups and the theme button stay out of the way while the player is open
      if (location.hash !== "#player") {
        history.pushState(null, "", location.pathname + "#player");
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      }
    }
    this.key = null; this.tick();
    clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 1000);
  },
  close(fromNav) {
    clearInterval(this.timer);
    if (!this.host || !this.host.isConnected) return;
    window.removeEventListener("location-changed", this._onLoc);
    window.removeEventListener("popstate", this._onLoc);
    this.host.remove();
    if (!fromNav && location.hash === "#player") history.back();
  },
  get hass() { const ha = document.querySelector("home-assistant"); return ha && ha.hass; },
  call(svc, data = {}, domain = "media_player") {
    const h = this.hass; if (!h) return Promise.resolve();
    return h.callService(domain, svc, { entity_id: this.e, ...data }).catch(() => {
      this.toast(this.e.startsWith("media_player.plex_") ? "This Plex app won't take remote control — turn on “Advertise as player” in Plex on the TV"
        : "The device didn't accept that");
    });
  },
  setVol(v) {
    const h = this.hass; if (!h || !this._ve) return;
    h.callService("media_player", "volume_set", { entity_id: this._ve, volume_level: v / 100 }).catch(() => {});
  },
  toast(msg) {
    const b = this.sr.querySelector(".toastbox");
    b.innerHTML = `<div class="toast">${esc(msg)}</div>`;
    clearTimeout(this._tt); this._tt = setTimeout(() => { b.innerHTML = ""; }, 2600);
  },
  // two colours from the artwork (same-origin images only), darkened so white text stays readable
  colours(url) {
    if (!url) return Promise.resolve(null);
    if (this._cUrl === url) return Promise.resolve(this._c);
    return new Promise((res) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const c = document.createElement("canvas"); c.width = c.height = 12;
          const g = c.getContext("2d"); g.drawImage(img, 0, 0, 12, 12);
          const d = g.getImageData(0, 0, 12, 12).data;
          const avg = (y0, y1) => { let r = 0, gg = 0, b = 0, n = 0;
            for (let y = y0; y < y1; y++) for (let x = 0; x < 12; x++) { const i = (y * 12 + x) * 4; r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
            const k = 0.62; return `rgb(${Math.round(r / n * k)},${Math.round(gg / n * k)},${Math.round(b / n * k)})`; };
          this._cUrl = url; this._c = [avg(0, 6), avg(6, 12)]; res(this._c);
        } catch (e) { res(null); }
      };
      img.onerror = () => res(null);
      img.src = url;
    });
  },
  tick() {
    const h = this.hass; if (!h || !this.sr) return;
    const st = h.states[this.e];
    if (!st) return;
    const a = st.attributes, playing = st.state === "playing";
    const dur = a.media_duration || 0, pos = a.media_position || 0;
    const upd = a.media_position_updated_at ? new Date(a.media_position_updated_at).getTime() : Date.now();
    const now = Math.min(dur, playing ? pos + (Date.now() - upd) / 1000 : pos);
    const key = JSON.stringify([this.e, st.state, a.media_title, a.media_artist, a.entity_picture, a.repeat, a.shuffle,
      this._drag ? "d" : (() => { const v = volEntity(h, this.e); return v ? Math.round((h.states[v].attributes.volume_level || 0) * 100) : -1; })(), MA_SPEAKERS.map(([e]) => (h.states[e] || {}).state)]);
    if (key !== this.key && !this._drag) { this.key = key; this.render(st); }
    const fill = this.sr.querySelector(".fill");
    if (fill && dur) {
      fill.style.width = (now / dur * 100) + "%";
      const ts = this.sr.querySelectorAll(".times span");
      if (ts.length === 2) { ts[0].textContent = fmtT(now); ts[1].textContent = "-" + fmtT(Math.max(0, dur - now)); }
    }
  },
  render(st) {
    const h = this.hass, a = st.attributes, e = this.e, sf = a.supported_features || 0;
    const playing = st.state === "playing", live = ["playing", "paused", "buffering"].includes(st.state);
    const tv = tvLike(e, a);
    const room = roomOf(e, st).name;
    const art = a.entity_picture || "";
    const isMA = MA_SPEAKERS.some(([x]) => x === e);
    const src = a.source || a.active_source;
    const canMove = isMA && live && (!src || /music assistant/i.test(src));
    const rep = a.repeat || "off";
    this._ve = volEntity(h, e);
    const vol = this._ve ? Math.round((h.states[this._ve].attributes.volume_level || 0) * 100) : 0;
    const sub = a.media_series_title
      ? [a.media_season != null && a.media_episode != null ? `S${a.media_season}E${a.media_episode}` : "", a.media_title].filter(Boolean).join(" · ")
      : [a.media_artist, a.media_album_name].filter(Boolean).join(" · ");
    this.sr.querySelector(".blur").style.backgroundImage = art ? `url('${art}')` : "none";
    const bg = this.sr.querySelector(".bg");
    if (!bg.style.background) bg.style.background = "linear-gradient(135deg,#3a3f58,#1e2130)";
    this.colours(art).then((c) => { bg.style.background = c ? `linear-gradient(140deg, ${c[0]} 0%, ${c[1]} 100%)` : "linear-gradient(135deg,#3a3f58,#1e2130)"; });
    const dial = this._ve ? `<div class="vs"><ha-icon icon="mdi:volume-${vol === 0 ? "off" : vol < 40 ? "low" : vol < 75 ? "medium" : "high"}"></ha-icon>
      <input type="range" min="0" max="100" step="1" value="${vol}" style="--p:${vol}%"><span class="pct">${vol}%</span></div>` : "";
    const stop = live ? `<button class="stop" data-a="stop"><ha-icon icon="mdi:stop"></ha-icon>Stop</button>` : "";
    const volrow = dial || stop ? `<div class="volrow">${dial}${stop}</div>` : "";
    const moves = canMove ? MA_SPEAKERS.filter(([x]) => h.states[x] && h.states[x].state !== "unavailable") : [];
    this.sr.querySelector(".wrap").innerHTML = `
      <div class="cover ${tv ? "tv" : ""} ${playing ? "" : "paused"}" style="${art ? `background-image:url('${esc(art)}')` : ""}">${art ? "" : `<ha-icon icon="mdi:music-note"></ha-icon>`}</div>
      <div class="info">
        <div class="dev"><ha-icon icon="${tv ? "mdi:television" : "mdi:speaker"}"></ha-icon>${esc(room)}</div>
        <div class="t">${esc(a.media_series_title || a.media_title || (live ? "Playing" : "Nothing playing"))}</div>
        <div class="s">${esc(sub || a.app_name || "")}</div>
        ${a.media_duration ? `<div class="bar"><div class="track" data-a="seek"><div class="fill"></div></div><div class="times"><span></span><span></span></div></div>` : ""}
        <div class="ctl">
          ${sf & F.SHUFFLE ? `<button class="sm ${a.shuffle ? "on" : ""}" data-a="shuffle"><ha-icon icon="mdi:shuffle-variant"></ha-icon></button>` : `<span class="sm"></span>`}
          <button data-a="prev" ${sf & F.PREV ? "" : "disabled style='opacity:.3'"}><ha-icon icon="mdi:skip-previous"></ha-icon></button>
          <button class="pp" data-a="pp"><ha-icon icon="${playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
          <button data-a="next" ${sf & F.NEXT ? "" : "disabled style='opacity:.3'"}><ha-icon icon="mdi:skip-next"></ha-icon></button>
          ${sf & F.REPEAT ? `<button class="sm ${rep !== "off" ? "on" : ""}" data-a="repeat"><ha-icon icon="${rep === "one" ? "mdi:repeat-once" : "mdi:repeat"}"></ha-icon></button>` : `<span class="sm"></span>`}
        </div>
        ${volrow || moves.length ? `<div class="low">${volrow}${moves.length ? `<div><div class="on-lbl">Play on</div><div class="devs">${moves.map(([x, n, ic]) =>
          `<button class="${x === e ? "cur" : ""}" data-a="move" data-e="${x}"><ha-icon icon="${ic}"></ha-icon>${esc(n)}</button>`).join("")}</div></div>` : ""}</div>` : ""}
        ${live ? "" : `<div class="idle">Playback has stopped on this ${tv ? "TV" : "speaker"}.</div>`}
      </div>`;
    this._bindDial();
  },
  _bindDial() {
    const r = this.sr.querySelector(".vs input"); if (!r) return;
    const show = (v) => { r.style.setProperty("--p", v + "%"); r.nextElementSibling.textContent = v + "%"; };
    r.addEventListener("pointerdown", () => { this._drag = true; });
    r.addEventListener("input", () => {
      const v = +r.value; show(v); this._v = v;
      const t = Date.now();
      if (!this._lastSend || t - this._lastSend > 350) { this._lastSend = t; this.setVol(v); }
    });
    const up = () => { if (this._v != null) this.setVol(this._v); this._v = null; this._lastSend = 0;
      setTimeout(() => { this._drag = false; this.key = null; }, 1200); };   // let the device catch up before redrawing
    r.addEventListener("change", up);
  },
  _click(ev) {
    const b = ev.target.closest("[data-a]"); if (!b) return;
    const h = this.hass, st = h && h.states[this.e]; if (!st) return;
    const a = st.attributes;
    switch (b.dataset.a) {
      case "pp": this.call("media_play_pause"); break;
      case "stop": this.call("media_stop"); break;
      case "prev": this.call("media_previous_track"); break;
      case "next": this.call("media_next_track"); break;
      case "shuffle": this.call("shuffle_set", { shuffle: !a.shuffle }); break;
      case "repeat": this.call("repeat_set", { repeat: { off: "all", all: "one", one: "off" }[a.repeat || "off"] }); break;
      case "seek": {
        const r = b.getBoundingClientRect();
        if (a.media_duration && (a.supported_features & F.SEEK)) this.call("media_seek", { seek_position: Math.round((ev.clientX - r.left) / r.width * a.media_duration) });
        break; }
      case "move": {
        const to = b.dataset.e; if (to === this.e) break;
        const from = this.e, name = (MA_SPEAKERS.find(([x]) => x === to) || [])[1] || "speaker";
        this.toast(`Moving to ${name}…`);
        h.callService("music_assistant", "transfer_queue", { entity_id: to, source_player: from, auto_play: true })
          .then(() => { this.e = to; this.key = null; this.tick(); })
          .catch(() => this.toast(`Couldn't move to ${name}`));
        break; }
    }
  },
};
window.panelPlayer = panelPlayer;


window.customCards = window.customCards || [];
window.customCards.push({ type: "panel-art-card", name: "Panel: album art now playing" });


// ---------- Clock page (also the screensaver): giant digital or analog clock in the panel's theme ----------
// Tap to show the controls (Home · Digital · Analog). Hands sweep with CSS animations, so it costs almost nothing to run.
class PanelClock extends HTMLElement {
  setConfig(config) {
    this._config = { home: C.base + "home", ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._mode = localStorage.getItem("panelClockStyle") || "digital";
  }
  set hass(h) { this._hass = h; if (!this._built) this._build(); else this._info(); }
  connectedCallback() {
    this._onTheme = () => this._build();
    window.addEventListener("panel-theme", this._onTheme);
    this._tick = setInterval(() => this._update(), 1000);
    this._resync = setInterval(() => { if (this._mode === "analog") this._build(); }, 10 * 60000);   // keep the sweep exact
    if (this._hass) this._build();
  }
  disconnectedCallback() {
    window.removeEventListener("panel-theme", this._onTheme);
    clearInterval(this._tick); clearInterval(this._resync); clearTimeout(this._hide);
  }
  getCardSize() { return 12; }
  _theme() { return document.documentElement.dataset.panelTheme || "light"; }
  _build() {
    if (!this.shadowRoot || !this._hass) return;
    this._built = true;
    const th = this._theme(), dark = th !== "light", glass = th === "glass";
    const now = new Date(), s = now.getSeconds() + now.getMilliseconds() / 1000, m = now.getMinutes() + s / 60, hr = (now.getHours() % 12) + m / 60;
    const ticks = Array.from({ length: 60 }, (_, i) => {
      const big = i % 5 === 0, a = i * 6;
      return `<line x1="200" y1="${big ? 26 : 30}" x2="200" y2="${big ? 46 : 38}" transform="rotate(${a} 200 200)" class="${big ? "tb" : "ts"}"/>`;
    }).join("");
    const nums = [[12, 200, 82], [3, 322, 205], [6, 200, 340], [9, 78, 205]].map(([n, x, y]) => `<text x="${x}" y="${y}" class="num">${n}</text>`).join("");
    this.shadowRoot.innerHTML = `<style>
      :host { position: fixed; inset: 0; z-index: 5; display: block; font-family: Inter, -apple-system, Roboto, system-ui, sans-serif;
        --ink: ${dark ? "#f6f3ee" : "#1d1d1f"}; --sub: ${glass ? "rgba(255,255,255,.72)" : dark ? "rgba(246,243,238,.55)" : "rgba(29,29,31,.5)"}; --acc: ${glass ? "#FFC46B" : "#F5A524"};
        --face: ${glass ? "rgba(0,0,0,.28)" : dark ? "rgba(255,255,255,.035)" : "rgba(255,255,255,.55)"}; }
      ${glass ? ".room { text-shadow: 0 1px 12px rgba(0,0,0,.35); } svg { filter: drop-shadow(0 2px 10px rgba(0,0,0,.35)); }" : ""}
      .room { position: absolute; inset: 0; overflow: hidden; color: var(--ink); display: flex; align-items: center; justify-content: center;
        background: ${glass ? "radial-gradient(120% 90% at 50% 40%, rgba(14,14,18,.74) 0%, rgba(8,8,12,.86) 100%)" : dark
          ? "radial-gradient(120% 90% at 70% 15%, #26221d 0%, #121113 45%, #08080a 100%)"
          : "radial-gradient(120% 90% at 70% 10%, #fffdf8 0%, #f1eee8 45%, #e3dfd8 100%)"};
        ${glass ? "backdrop-filter: blur(40px) saturate(140%); -webkit-backdrop-filter: blur(40px) saturate(140%);" : ""}
        transition: opacity 2s ease; }
      .room.night { opacity: .55; }
      .glow { position: absolute; width: 70vmax; height: 70vmax; border-radius: 50%; left: 50%; top: 50%; transform: translate(-50%,-50%);
        background: radial-gradient(circle, ${dark ? "rgba(245,165,36,.10)" : "rgba(245,165,36,.13)"} 0%, rgba(245,165,36,0) 60%);
        pointer-events: none; }   /* static: nothing on the screensaver animates except the colon and the analog hands */
      @keyframes breathe { 50% { transform: translate(-50%,-50%) scale(1.12); opacity: .7; } }

      /* digital */
      .dig { position: relative; display: flex; flex-direction: column; align-items: center; }
      .time { display: flex; align-items: baseline; font-weight: 200; font-size: min(38vw, 62vh); line-height: .9; letter-spacing: -.04em;
        font-variant-numeric: tabular-nums; }
      .time > span { background: linear-gradient(180deg, var(--ink) 30%, ${dark ? "rgba(246,243,238,.45)" : "rgba(29,29,31,.55)"} 100%);
        -webkit-background-clip: text; background-clip: text; color: transparent; }
      .colon { display: inline-block; width: .32em; text-align: center; transform: translateY(-.06em); animation: blink 2s steps(1) infinite; }
      @keyframes blink { 50% { opacity: .25; } }
      .ampm { font-size: .14em; letter-spacing: .02em; margin-left: .25em; font-weight: 400; color: var(--sub); -webkit-text-fill-color: var(--sub); }
      .line { width: min(56vw, 760px); height: 3px; border-radius: 2px; background: ${dark ? "rgba(255,255,255,.10)" : "rgba(0,0,0,.08)"}; margin-top: 3.2vh; overflow: hidden; }
      .line i { display: block; height: 100%; width: 0; background: var(--acc); border-radius: 2px; transition: width 1s linear; }
      .meta { display: flex; gap: 2.2vw; align-items: center; margin-top: 5vh; font-size: min(2.6vw, 4.2vh); font-weight: 300; color: var(--sub); letter-spacing: .01em; }
      .meta b { color: var(--ink); font-weight: 500; }
      .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--acc); }

      /* analog */
      .ana { position: relative; display: flex; align-items: center; gap: 6vw; }
      .face { width: min(80vh, 58vw); height: min(80vh, 58vw); }
      .face svg { width: 100%; height: 100%; overflow: visible; }
      .dial { fill: var(--face); stroke: ${dark ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.06)"}; stroke-width: 1; }
      .tb { stroke: var(--ink); stroke-width: 3.2; stroke-linecap: round; }
      .ts { stroke: var(--sub); stroke-width: 1.2; stroke-linecap: round; opacity: .7; }
      .num { fill: var(--ink); font-size: 34px; font-weight: 200; text-anchor: middle; dominant-baseline: middle; font-family: inherit; }
      .hand { transform-origin: 200px 200px; animation-name: spin; animation-timing-function: linear; animation-iteration-count: infinite; }
      @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      .h line, .m line { stroke: var(--ink); stroke-linecap: round; }
      .s line { stroke: var(--acc); stroke-width: 2.2; stroke-linecap: round; }
      .hub { fill: var(--acc); } .hub2 { fill: ${dark ? "#121113" : "#f1eee8"}; }
      .side { display: flex; flex-direction: column; gap: 1.2vh; }
      .side .day { font-size: min(5.5vw, 8vh); font-weight: 200; line-height: 1; }
      .side .date { font-size: min(2.6vw, 4.2vh); font-weight: 300; color: var(--sub); }
      .side .dig2 { font-size: min(2.6vw, 4.2vh); font-weight: 500; font-variant-numeric: tabular-nums; margin-top: 2vh; display: flex; align-items: center; gap: 10px; }
      .side .wx { font-size: min(2.2vw, 3.6vh); color: var(--sub); font-weight: 300; }

      .bar { position: absolute; left: 50%; bottom: 4vh; transform: translate(-50%, 20px); opacity: 0; pointer-events: none; transition: all .35s ease;
        display: flex; gap: 6px; padding: 8px; border-radius: 26px; background: ${dark ? "rgba(40,38,36,.55)" : "rgba(255,255,255,.7)"};
        backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); box-shadow: 0 10px 30px rgba(0,0,0,.18); }
      .bar.show { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
      .bar button { all: unset; display: flex; align-items: center; gap: 8px; padding: 12px 18px; border-radius: 20px; font-size: 16px; font-weight: 600;
        color: var(--ink); --mdc-icon-size: 22px; cursor: pointer; }
      .bar button.on { background: var(--acc); color: #1d1d1f; }
      .bar .sep { width: 1px; background: ${dark ? "rgba(255,255,255,.15)" : "rgba(0,0,0,.1)"}; margin: 6px 4px; }
    </style>
    <div class="room">
      <div class="glow"></div>
      ${this._mode === "analog" ? `<div class="ana">
        <div class="face"><svg viewBox="0 0 400 400">
          <circle class="dial" cx="200" cy="200" r="196"/>${ticks}${nums}
          <g class="hand h" style="animation-duration:43200s;animation-delay:-${hr * 3600}s"><line x1="200" y1="214" x2="200" y2="112" style="stroke-width:9"/></g>
          <g class="hand m" style="animation-duration:3600s;animation-delay:-${m * 60}s"><line x1="200" y1="218" x2="200" y2="58" style="stroke-width:5.5"/></g>
          <g class="hand s" style="animation-duration:60s;animation-delay:-${s}s"><line x1="200" y1="236" x2="200" y2="40"/></g>
          <circle class="hub" cx="200" cy="200" r="8"/><circle class="hub2" cx="200" cy="200" r="3"/>
        </svg></div>
        <div class="side"><div class="day"></div><div class="date"></div><div class="dig2"><span class="dot"></span><span class="t2"></span></div><div class="wx"></div></div>
      </div>` : `<div class="dig">
        <div class="time"><span class="hh"></span><span class="colon">:</span><span class="mm"></span></div>
        <div class="meta"><span class="date"></span><span class="dot"></span><span class="wx"></span></div>
      </div>`}
      <div class="bar">
        <button data-a="home"><ha-icon icon="mdi:home-outline"></ha-icon></button><span class="sep"></span>
        <button data-a="digital" class="${this._mode === "digital" ? "on" : ""}"><ha-icon icon="mdi:clock-digital"></ha-icon>Digital</button>
        <button data-a="analog" class="${this._mode === "analog" ? "on" : ""}"><ha-icon icon="mdi:clock-outline"></ha-icon>Analog</button>
      </div>
    </div>`;
    this.shadowRoot.querySelector(".room").addEventListener("click", (e) => this._click(e));
    this._update(); this._info();
  }
  _update() {
    const r = this.shadowRoot; if (!r || !this._built) return;
    const d = new Date(), hh = String(d.getHours()).padStart(2, "0"), mm = String(d.getMinutes()).padStart(2, "0");
    const set = (sel, v) => { const e = r.querySelector(sel); if (e && e.textContent !== v) e.textContent = v; };
    set(".hh", hh); set(".mm", mm); set(".t2", `${hh}:${mm}`);
    set(".day", d.toLocaleDateString(C.locale, { weekday: "long" }));
    set(".date", this._mode === "analog" ? d.toLocaleDateString(C.locale, { day: "numeric", month: "long" })
                                          : d.toLocaleDateString(C.locale, { weekday: "long", day: "numeric", month: "long" }));
    // softer at night in the dark themes
    const night = this._theme() !== "light" && (d.getHours() >= 23 || d.getHours() < 6);
    const room = r.querySelector(".room"); if (room) room.classList.toggle("night", night);
  }
  _info() {
    const r = this.shadowRoot, h = this._hass; if (!r || !h) return;
    const w = h.states[C.weather];
    const COND = { "clear-night": "Clear", cloudy: "Cloudy", fog: "Fog", hail: "Hail", lightning: "Storm", "lightning-rainy": "Storm", partlycloudy: "Partly cloudy",
      pouring: "Heavy rain", rainy: "Rain", snowy: "Snow", "snowy-rainy": "Sleet", sunny: "Sunny", windy: "Windy", "windy-variant": "Windy" };
    const txt = w ? `${Math.round(w.attributes.temperature)}° · ${COND[w.state] || w.state}` : "";
    r.querySelectorAll(".wx").forEach((e) => { if (e.textContent !== txt) e.textContent = txt; });
  }
  _click(e) {
    const b = e.target.closest("button");
    const bar = this.shadowRoot.querySelector(".bar");
    if (!b) { bar.classList.toggle("show"); }
    else if (b.dataset.a === "home") { history.pushState(null, "", this._config.home); window.dispatchEvent(new CustomEvent("location-changed")); return; }
    else if (b.dataset.a !== this._mode) { this._mode = b.dataset.a; localStorage.setItem("panelClockStyle", this._mode); this._build();
      this.shadowRoot.querySelector(".bar").classList.add("show"); }
    clearTimeout(this._hide);
    this._hide = setTimeout(() => { const x = this.shadowRoot.querySelector(".bar"); if (x) x.classList.remove("show"); }, 6000);
  }
}
customElements.get("panel-clock") || customElements.define("panel-clock", PanelClock);
