#!/usr/bin/env python3
# HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence
"""Turns config.json into everything Home Assistant needs, in dist/:

  dist/dashboard.json            the dashboard (paste into the raw configuration editor, or use deploy.py)
  dist/www/wall-panel.js         one Lovelace resource: your config + the custom cards + swipes, themes, weather
  dist/www/backgrounds/*.jpg     wallpapers
  dist/themes/wall-panel.yaml    dialog themes
  dist/packages/wall_panel.yaml  helpers, scripts and automation

Standard library only.  Usage: python3 build.py [config.json]
"""
import json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, "dist")
CONFIG = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "config.json")
if not os.path.exists(CONFIG):
    sys.exit("No config.json yet. Start with:  cp config.example.json config.json")
C = json.load(open(CONFIG, encoding="utf-8"))

# optional parts of the config
for key, default in {"title": "Wall Panel", "url_path": "wall-panel", "locale": "en-GB", "weather": "weather.forecast_home",
                     "idle_minutes": 5, "art_minutes": 5, "rooms": [], "scenes": [], "speakers": [], "radio": [], "player_rooms": [],
                     "tv_match": "plex_|_tv", "volume_devices": [], "announce": None, "system": None,
                     "backgrounds": {"light": ["Mist"], "dark": ["Silk"]}}.items():
    C.setdefault(key, default)
if "-" not in C["url_path"]:
    sys.exit("url_path needs a hyphen (Home Assistant requires it), e.g. wall-panel")
if not 1 <= int(C["art_minutes"]) <= 59:
    sys.exit("art_minutes must be between 1 and 59")
ids = [r["id"] for r in C["rooms"]]
if len(set(ids)) != len(ids) or set(ids) & {"scenes", "weather", "backgrounds", "announce", "player"}:
    sys.exit("Room ids must be unique and not one of: scenes, weather, backgrounds, announce, player")

BASE = f"/{C['url_path']}/"
PAGES = ["home", "media"] + (["system"] if C["system"] else []) + ["art", "clock"]
WEATHER = C["weather"]
PAINTINGS = json.load(open(os.path.join(HERE, "art", "paintings.json"), encoding="utf-8"))
CAPTIONS = [[p["title"], p["artist"], p["date"]] for p in PAINTINGS]
ART_INFO = [{k: p[k] for k in ("text", "where", "medium", "fact", "region", "famous") if p.get(k)} for p in PAINTINGS]
LIGHT_BG, DARK_BG = C["backgrounds"]["light"], C["backgrounds"]["dark"]
slug = lambda n: n.lower().replace(" ", "-")

# ---------- look: every colour is a CSS variable (--pc-*) that shell.js sets from the chosen theme ----------
ACCENT = "var(--pc-accent)"
NO_CARD = ("background: none !important; border: none !important; box-shadow: none !important; "
           "backdrop-filter: none !important; -webkit-backdrop-filter: none !important;")
BLUR = "backdrop-filter: var(--panel-blur, var(--pc-blur)); -webkit-backdrop-filter: var(--panel-blur, var(--pc-blur));"
GLASS = ("background-color: var(--pc-card) !important; " + BLUR + " border: var(--pc-border) !important; "
         "box-shadow: var(--pc-shadow) !important; background-image: none !important;")
DEPTH = (".bubble-button-card-container { background-color: var(--pc-card) !important; " + BLUR +
         " border: var(--pc-border); box-shadow: var(--pc-shadow) !important; background-image: none !important; } "
         ".bubble-name, .bubble-state, .bubble-icon { color: var(--pc-text) !important; } .bubble-state { opacity: .6; } "
         ".bubble-icon-container { background-color: var(--pc-fill) !important; }")
NAV_BTN = ("background-color: var(--pc-nav); color: var(--pc-text); border: none !important; box-shadow: var(--pc-shadow); "
           + BLUR + " } "
           ".bubble-button .bubble-name, .bubble-button .bubble-icon { color: inherit !important; } "
           ".bubble-button .bubble-background-color { border: none !important; } "
           ".bubble-button .bubble-background { background: none !important; } .bubble-button {")
POP_BG, POP_TEXT = "#808080", "var(--pc-text)"
POP_EDGE = ("border: var(--pc-border); box-shadow: 0 -20px 60px rgba(0,0,0,0.25); } "
            ".bubble-pop-up-background { background-color: var(--pc-pop) !important; } .bubble-pop-up {")
CHIP = "--chip-background: var(--pc-card); --chip-box-shadow: var(--pc-shadow); color: var(--pc-text);"
PLAYER_SHADOW = ("background-color: var(--pc-card) !important; box-shadow: var(--pc-shadow) !important; "
                 "border: var(--pc-border); " + BLUR)


# ---------- building blocks ----------
def nav():
    names = {"home": ("Home", "mdi:home-variant-outline"), "media": ("Media", "mdi:music-note-outline"),
             "system": ("System", "mdi:server-outline"), "art": ("Art", "mdi:palette-outline")}
    card = {"type": "custom:bubble-card", "card_type": "horizontal-buttons-stack", "auto_order": False}
    for i, page in enumerate([p for p in PAGES if p in names], 1):
        card.update({f"{i}_name": names[page][0], f"{i}_icon": names[page][1], f"{i}_link": BASE + page})
    card.update({
        "hide_gradient": True,
            # no full-width frosted strip behind the buttons (the theme's glass blur hit the whole bar card)
            "styles": ".card-content { max-width: 720px !important; } "
                      ".horizontal-buttons-stack-card { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; "
                      "background: none !important; } .horizontal-buttons-stack-card::before { display: none !important; } "
                      ".bubble-button { backdrop-filter: var(--panel-blur, blur(24px)); -webkit-backdrop-filter: var(--panel-blur, blur(24px)); "
                      + NAV_BTN + " transition: background .3s; }"})
    return card


def heading(text, style="title"):
    return {"type": "heading", "heading": text, "heading_style": style}


def tap_nav(path):
    return {"action": "navigate", "navigation_path": path}


def action(service, entity=None, data=None):
    a = {"action": "perform-action", "perform_action": service}
    if entity:
        a["target"] = {"entity_id": entity}
    if data:
        a["data"] = data
    return a


def bubble_button(name, icon, tap, cols=None, entity=None, btype="name", state=False, styles=""):
    b = {"type": "custom:bubble-card", "card_type": "button", "button_type": btype, "name": name, "icon": icon,
         "show_state": state, "tap_action": tap, "button_action": {"tap_action": tap}, "styles": DEPTH + styles}
    if entity:
        b["entity"] = entity
    if cols:
        b["grid_options"] = {"columns": cols}
    return b


def player(entity, name, icon, styles=""):
    return {"type": "custom:bubble-card", "card_type": "media-player", "entity": entity, "name": name,
            "icon": icon, "show_state": True, "card_layout": "large",
            "styles": ".bubble-media-player-container { " + PLAYER_SHADOW + " } " + styles}


def popup(hash_, name, icon, cards):
    return {"type": "vertical-stack", "cards": [
        {"type": "custom:bubble-card", "card_type": "pop-up", "hash": hash_, "name": name, "icon": icon,
         "show_header": True, "bg_color": POP_BG, "bg_opacity": 72, "bg_blur": 24, "shadow_opacity": 40,
         "styles": ".bubble-pop-up-container, .bubble-header-container { color: " + POP_TEXT + "; } "
                   ".bubble-pop-up { " + POP_EDGE + " }"}] + cards}


def tile(entity, name, icon, cols=6):
    return {"type": "tile", "entity": entity, "name": name, "icon": icon, "vertical": True,
            "grid_options": {"columns": cols, "rows": 2}}


def glass(card):
    card = dict(card)
    card["card_mod"] = {"style": f"ha-card {{ {GLASS} }}"}
    return card


def lamp_tile(entity, name, icon):
    """Tile whose icon and glow follow the lamp's real colour; slider for brightness.
    Tap the icon = on/off, tap the card = full colour wheel / white temperature / effects."""
    glow = ("{% set c = state_attr(config.entity, 'rgb_color') %}"
            "{% if is_state(config.entity, 'on') %}{% set k = (c or [255,190,120]) | join(',') %}"
            "ha-card { background-image: linear-gradient(150deg, rgba({{ k }},0.34) 0%, rgba({{ k }},0.10) 60%, "
            "rgba({{ k }},0.04) 100%) !important; border-color: rgba({{ k }},0.40) !important; "
            "box-shadow: 0 18px 40px -16px rgba({{ k }},0.45), inset 0 1px 0 rgba(255,255,255,0.14) !important; }"
            "{% endif %}")
    return {"type": "tile", "entity": entity, "name": name, "icon": icon, "vertical": False,
            "state_content": ["state", "brightness"],
            "icon_tap_action": {"action": "toggle"}, "tap_action": {"action": "more-info"},
            "features": [{"type": "light-brightness"}], "features_position": "bottom",
            "card_mod": {"style": "ha-card { " + GLASS + " transition: background .6s, box-shadow .6s; } " + glow}}


SWATCHES = [  # (label, icon, chip colour, light.turn_on data)
    ("", "mdi:lightbulb-on", "#FFB46B", {"color_temp_kelvin": 2700}),
    ("", "mdi:white-balance-sunny", "#F3F1FF", {"color_temp_kelvin": 5000}),
    ("", "mdi:circle", "#FF4D4D", {"rgb_color": [255, 40, 40]}),
    ("", "mdi:circle", "#FF8A3D", {"rgb_color": [255, 120, 30]}),
    ("", "mdi:circle", "#FF5FA8", {"rgb_color": [255, 70, 160]}),
    ("", "mdi:circle", "#A066FF", {"rgb_color": [150, 80, 255]}),
    ("", "mdi:circle", "#3D8BFF", {"rgb_color": [40, 110, 255]}),
    ("", "mdi:circle", "#2ED3C6", {"rgb_color": [30, 210, 190]}),
    ("", "mdi:circle", "#5BD66B", {"rgb_color": [60, 220, 80]}),
]


def swatches(entities):
    chips = [{"type": "template", "icon": icon, "icon_color": col, "content": label,
              "tap_action": action("light.turn_on", entities, data)} for label, icon, col, data in SWATCHES]
    return {"type": "custom:mushroom-chips-card", "alignment": "center", "chips": chips,
            "card_mod": {"style": "ha-card { --chip-height: 46px; --chip-border-radius: 23px; --chip-icon-size: 24px; "
                                  "--chip-padding: 0 11px; --chip-spacing: 6px; " + CHIP + " "
                                  "--chip-font-size: 14px; padding: 4px 0 8px; }"}}


THEMES = [("Sunset", "mdi:weather-sunset", "#FF7A4D", "sunset"), ("Ocean", "mdi:waves", "#3DA5FF", "ocean"),
          ("Forest", "mdi:pine-tree", "#5BD66B", "forest"), ("Aurora", "mdi:shimmer", "#A066FF", "aurora"),
          ("Candle", "mdi:candle", "#FFB46B", "candle"), ("Cosy", "mdi:sofa-outline", "#FFC98A", "cosy"),
          ("Focus", "mdi:book-open-variant", "#E9F0FF", "focus")]


def themes(entities):
    chips = [{"type": "template", "icon": icon, "icon_color": col, "content": label,
              "tap_action": action("script.panel_light_theme", None, {"theme": key, "lights": entities})}
             for label, icon, col, key in THEMES]
    return {"type": "custom:mushroom-chips-card", "alignment": "center", "chips": chips,
            "card_mod": {"style": "ha-card { --chip-height: 42px; --chip-border-radius: 21px; --chip-icon-size: 20px; "
                                  "--chip-padding: 0 12px; --chip-spacing: 6px; " + CHIP + " --chip-font-size: 13px; padding: 0 0 6px; }"}}


def lights_block(entities, tiles):
    return [heading("Colour", style="subtitle"), swatches(entities),
            heading("Themes", style="subtitle"), themes(entities), grid(all_lights(entities)),
            heading("Lamps", style="subtitle"), grid(tiles)]


def view(title, path, sections, max_columns=3):
    # wallpaper + nav bar live in their own (last) section so the swipe animation can leave them still
    # (the wallpaper itself is painted by shell.js on the view background, so weather effects can sit on top of it)
    sections = sections + [{"type": "grid", "column_span": 1, "cards": [nav()]}]
    return {"title": title, "path": path, "type": "sections", "max_columns": max_columns, "dense_section_placement": True, "sections": sections}


def all_lights(entities):
    return [bubble_button("All on", "mdi:lightbulb-group-outline", action("light.turn_on", entities), cols=6),
            bubble_button("All off", "mdi:lightbulb-group-off-outline", action("light.turn_off", entities), cols=6)]


def grid(cards):
    return {"type": "grid", "columns": 2, "square": False, "cards": cards}



def bg_tile(b):
    sel = "{% if is_state('input_select.panel_background', '" + b + "') %}" \
          "ha-card { outline: 3px solid " + ACCENT + "; outline-offset: 2px; }{% endif %}"
    return {"type": "picture", "image": f"/local/backgrounds/{slug(b)}.jpg",
            "tap_action": action("input_select.select_option", "input_select.panel_background", {"option": b}),
            "card_mod": {"style": "ha-card { border-radius: 16px !important; overflow: hidden; aspect-ratio: 16/10; "
                                  "box-shadow: 0 12px 28px -10px rgba(0,0,0,0.6) !important; } "
                                  "img { object-fit: cover; height: 100%; } " + sel}}


auto_tile = {"type": "custom:mushroom-template-card", "primary": "Auto",
             "secondary": "Changes with the time of day and the weather · now {{ states('sensor.panel_background_auto') | replace('-', ' ') | title }}",
             "icon": "mdi:weather-partly-cloudy",
             "icon_color": "{% if is_state('input_select.panel_background', 'Auto') %}" + ACCENT + "{% else %}disabled{% endif %}",
             "tap_action": action("input_select.select_option", "input_select.panel_background", {"option": "Auto"}),
             "card_mod": {"style": "ha-card { " + GLASS + " } {% if is_state('input_select.panel_background', 'Auto') %}"
                                   "ha-card { outline: 2px solid " + ACCENT + "; }{% endif %}"}}
bg_tiles = [auto_tile,
            heading("Light", style="subtitle"),
            {"type": "grid", "columns": 4, "square": False, "cards": [bg_tile(b) for b in LIGHT_BG]},
            heading("Dark", style="subtitle"),
            {"type": "grid", "columns": 4, "square": False, "cards": [bg_tile(b) for b in DARK_BG]}]



# ---------- room pop-ups ----------
def switch_card(sw):
    return {"type": "custom:bubble-card", "card_type": "button", "button_type": "switch", "entity": sw["entity"],
            "name": sw["name"], "icon": sw["icon"], "show_state": True, "card_layout": "large", "styles": DEPTH,
            "sub_button": [{"entity": x["entity"], "show_state": True, "icon": x["icon"]} for x in sw.get("sensors", [])]}


def room_popup(r):
    cards = []
    if r.get("lights"):
        cards += lights_block([l["entity"] for l in r["lights"]], [lamp_tile(l["entity"], l["name"], l["icon"]) for l in r["lights"]])
    if r.get("switch"):
        cards.append(switch_card(r["switch"]))
    if r.get("media"):
        cards += [heading("Media", style="subtitle")] + [player(m["entity"], m["name"], m["icon"]) for m in r["media"]]
    return popup("#" + r["id"], r["name"], r["icon"], cards)


weather_full = glass({"type": "weather-forecast", "entity": WEATHER, "forecast_type": "daily", "show_current": True, "show_forecast": True})
POPUPS = [room_popup(r) for r in C["rooms"]] + [
    popup("#scenes", "Scenes", "mdi:creation-outline", [grid(
        [bubble_button(x["name"], x["icon"], action("scene.turn_on", x["entity"])) for x in C["scenes"]]
        + [bubble_button("All lights off", "mdi:power", action("light.turn_off", "all"))])]),
    popup("#weather", "Weather", "mdi:weather-partly-cloudy", [weather_full]),
    popup("#backgrounds", "Background", "mdi:image-outline", bg_tiles),
]


def panel_view(title, path, cards):
    return {"title": title, "path": path, "type": "panel", "cards": cards}


home = panel_view("Home", "home", [{"type": "vertical-stack", "cards": [
    {"type": "custom:panel-homeview", "page": "big", "captions": CAPTIONS}, nav()] + POPUPS}])
echo = panel_view("Echo", "echo", [{"type": "vertical-stack", "cards": [
    {"type": "custom:panel-homeview", "page": "echo", "captions": CAPTIONS, "facts": [p.get("fact", "") for p in PAINTINGS]}] + POPUPS}])

# ---------- media ----------
SPEAKERS = C["speakers"]
speaker_toggle = lambda s: "input_boolean.panel_music_" + s["key"]


def speaker_pick(s):
    """Toggle: music plays on every highlighted speaker."""
    b = speaker_toggle(s)
    on = "${hass.states['" + b + "']?.state === 'on' ? "
    return bubble_button(s["name"], s["icon"], action("input_boolean.toggle", b), cols=6,
                         styles=".bubble-button-card-container { background-color: " + on + "'rgba(232,178,106,0.38)' : ''} !important; "
                                "transition: background .3s; } .bubble-icon { color: " + on + "'#F2A93B' : ''} !important; }")


media_sections = [{"type": "grid", "cards": [heading("Now playing"),
    {"type": "custom:panel-art-card", "entities": [s["entity"] for s in SPEAKERS], "empty": "Nothing playing"}]}]
if SPEAKERS:
    media_sections.append({"type": "grid", "cards": [heading("Play on")] + [speaker_pick(s) for s in SPEAKERS] + [
        glass({"type": "entities", "show_header_toggle": False,
               "entities": [{"entity": "input_text.panel_music_search", "name": "Search song, artist or station"}]}),
        bubble_button("Play", "mdi:play-circle-outline", action("script.panel_music_play"), cols=6),
        bubble_button("Stop all", "mdi:stop-circle-outline", action("media_player.media_stop", [s["entity"] for s in SPEAKERS]), cols=6),
        heading("Volume", style="subtitle")] + [
        glass({"type": "tile", "entity": s["entity"], "name": s["name"], "icon": s["icon"],
               "features": [{"type": "media-player-volume-slider"}], "features_position": "bottom", "grid_options": {"columns": 12}})
        for s in SPEAKERS if s.get("volume", True)]})
extras = []
if C["radio"] and SPEAKERS:
    extras += [heading("Radio")] + [bubble_button(r["name"], r["icon"], action("script.panel_music_play", None,
               {"media_id": r["query"], "media_type": "radio"}), cols=6) for r in C["radio"]]
if C["announce"]:
    extras += [heading("Talk", style="subtitle"), bubble_button("Announce", "mdi:bullhorn-outline", tap_nav("#announce")),
               popup("#announce", "Announce", "mdi:bullhorn-outline", [
                   glass({"type": "entities", "show_header_toggle": False, "entities": [
                       {"entity": "input_text.panel_announcement", "name": "Message"},
                       {"entity": "input_select.panel_announce_on", "name": "Speaker"}]}),
                   bubble_button("Speak it", "mdi:account-voice", action("script.turn_on", "script.panel_announce"))])]
if extras:
    media_sections.append({"type": "grid", "cards": extras})
media = view("Media", "media", media_sections)

# ---------- system ----------
VIEWS = [home, media]
if C["system"]:
    sy = C["system"]
    VIEWS.append(view("System", "system", [
        {"type": "grid", "cards": [heading(sy.get("title", "System"))] + [tile(t["entity"], t["name"], t["icon"]) for t in sy.get("tiles", [])]},
        {"type": "grid", "cards": [heading("Activity")] + [
            glass({"type": "history-graph", "hours_to_show": 12, "title": g["title"], "entities": g["entities"],
                   "grid_options": {"columns": 12, "rows": 6}}) for g in sy.get("graphs", [])]}]))

# ---------- art + clock ----------
VIEWS += [panel_view("Art", "art", [{"type": "custom:panel-art-frame", "entity": "input_number.art_index",
                                    "count": len(PAINTINGS), "captions": CAPTIONS, "info": ART_INFO}]),
          panel_view("Clock", "clock", [{"type": "custom:panel-clock"}]), echo]
dashboard = {"title": C["title"], "kiosk_mode": {"kiosk": True}, "views": VIEWS}


LIGHT_THEME_SCRIPT = {'alias': 'Wall panel: light theme',
 'icon': 'mdi:palette',
 'mode': 'parallel',
 'fields': {'theme': {'selector': {'select': {'options': ['sunset', 'ocean', 'forest', 'aurora', 'candle', 'cosy', 'focus']}}},
            'lights': {'selector': {'entity': {'domain': 'light', 'multiple': True}}}},
 'sequence': [{'variables': {'t': '{{ {"sunset": {"rgb": [[255, 96, 40], [255, 60, 120], [170, 60, 255]], "bri": 190}, "ocean": {"rgb": '
                                  '[[30, 110, 255], [20, 200, 200], [90, 160, 255]], "bri": 170}, "forest": {"rgb": [[60, 200, 80], [30, '
                                  '170, 130], [255, 170, 70]], "bri": 160}, "aurora": {"rgb": [[40, 230, 140], [140, 70, 255], [40, 120, '
                                  '255]], "bri": 170}, "candle": {"kelvin": 2200, "bri": 70}, "cosy": {"kelvin": 2700, "bri": 130}, '
                                  '"focus": {"kelvin": 5000, "bri": 255}}[theme] }}',
                             'ls': '{{ [lights] if lights is string else lights }}'}},
              {'repeat': {'for_each': '{{ ls }}',
                          'sequence': [{'if': [{'condition': 'template', 'value_template': '{{ t.kelvin is defined }}'}],
                                        'then': [{'action': 'light.turn_on',
                                                  'target': {'entity_id': '{{ repeat.item }}'},
                                                  'data': {'color_temp_kelvin': '{{ t.kelvin }}',
                                                           'brightness': '{{ t.bri }}',
                                                           'transition': 2}}],
                                        'else': [{'action': 'light.turn_on',
                                                  'target': {'entity_id': '{{ repeat.item }}'},
                                                  'data': {'rgb_color': '{{ t.rgb[(repeat.index - 1) % (t.rgb | count)] }}',
                                                           'brightness': '{{ t.bri }}',
                                                           'transition': 2}}]}]}}]}


# ---------- helpers, scripts, automation (a Home Assistant "package") ----------
def package():
    auto = """{% set e = state_attr('sun.sun', 'elevation') | float(0) %}{% set w = states('WEATHER') %}
{% if e < -4 %}{% set opts = {'cloudy': ['graphite', 'silk'], 'rainy': ['tide'], 'pouring': ['tide'], 'fog': ['slate'], 'snowy': ['slate']}.get(w, ['silk', 'graphite', 'slate']) %}
{% elif e < 6 %}{% set opts = {'sunny': ['dune', 'linen'], 'cloudy': ['sandstone'], 'rainy': ['tide'], 'partlycloudy': ['dune', 'blush']}.get(w, ['dune', 'linen']) %}
{% else %}{% set opts = {'sunny': ['sky', 'linen'], 'cloudy': ['pearl', 'mist'], 'rainy': ['pearl'], 'fog': ['mist']}.get(w, ['linen', 'sage', 'mist']) %}{% endif %}
{% set have = HAVE %}{% set ok = opts | select('in', have) | list or have %}{{ ok[now().hour % (ok | count)] }}""" \
        .replace("WEATHER", WEATHER).replace("HAVE", json.dumps([slug(b) for b in LIGHT_BG + DARK_BG]))
    p = {
        "input_number": {"art_index": {"name": "Art index", "min": 0, "max": max(1, len(PAINTINGS) - 1), "step": 1, "mode": "box", "icon": "mdi:palette"}},
        "input_select": {"panel_background": {"name": "Panel background", "options": ["Auto"] + LIGHT_BG + DARK_BG, "icon": "mdi:image-outline"}},
        "input_text": {"panel_music_search": {"name": "Music search", "max": 100}},
        "input_boolean": {"panel_music_" + s["key"]: {"name": "Music on " + s["name"], "icon": s["icon"]} for s in SPEAKERS},
        "template": [{"sensor": [{"name": "Panel background auto", "unique_id": "panel_background_auto", "state": auto}]}],
        "automation": [{
            "id": "panel_art_slideshow", "alias": "Wall panel: next painting", "mode": "single",
            "triggers": [{"trigger": "time_pattern", "minutes": f"/{int(C['art_minutes'])}"}],
            "actions": [{"action": "input_number.set_value", "target": {"entity_id": "input_number.art_index"}, "data": {
                "value": "{{ (states('input_number.art_index') | int(0) + 1) % (state_attr('input_number.art_index', 'max') | int(0) + 1) }}"}}]}],
        "script": {"panel_light_theme": LIGHT_THEME_SCRIPT},
    }
    if SPEAKERS:
        targets = ("{% set m = " + json.dumps({speaker_toggle(s): s["entity"] for s in SPEAKERS}) + " %}{% set ns = namespace(t=[]) %}"
                   "{% for k, e in m.items() if is_state(k, 'on') %}{% set ns.t = ns.t + [e] %}{% endfor %}"
                   "{{ ns.t if ns.t else ['" + SPEAKERS[0]["entity"] + "'] }}")
        play = lambda extra: {"action": "music_assistant.play_media", "target": {"entity_id": "{{ targets }}"},
                              "data": {"media_id": "{{ mid }}", "enqueue": "replace", **extra}}
        p["script"]["panel_music_play"] = {
            "alias": "Wall panel: play music", "mode": "restart", "icon": "mdi:play-circle-outline",
            "fields": {"media_id": {"selector": {"text": {}}}, "media_type": {"selector": {"text": {}}}},
            "sequence": [{"variables": {"targets": targets,
                                        "mid": "{{ media_id if media_id is defined and media_id else states('input_text.panel_music_search') }}"}},
                         {"if": [{"condition": "template", "value_template": "{{ media_type is defined and media_type }}"}],
                          "then": [play({"media_type": "{{ media_type }}"})], "else": [play({})]}]}
    else:
        p.pop("input_boolean")
    if C["announce"]:
        an = C["announce"]
        p["input_text"]["panel_announcement"] = {"name": "Announcement", "max": 200}
        p["input_select"]["panel_announce_on"] = {"name": "Announce on", "options": [s["name"] for s in an["speakers"]]}
        p["script"]["panel_announce"] = {"alias": "Wall panel: announce", "mode": "single", "sequence": [
            {"variables": {"speakers": {s["name"]: s["entity"] for s in an["speakers"]}}},
            {"condition": "template", "value_template": "{{ states('input_text.panel_announcement') | length > 0 }}"},
            {"action": "tts.speak", "target": {"entity_id": an["tts"]}, "data": {
                "media_player_entity_id": "{{ speakers[states('input_select.panel_announce_on')] }}",
                "message": "{{ states('input_text.panel_announcement') }}", "cache": False}},
            {"action": "input_text.set_value", "target": {"entity_id": "input_text.panel_announcement"}, "data": {"value": ""}}]}
    return p


def write(rel, text):
    path = os.path.join(DIST, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    print(f"  dist/{rel}  {len(text.encode()) // 1024 + 1} KB")


def main():
    front = {k: C[k] for k in ("title", "locale", "weather", "idle_minutes", "rooms", "scenes", "speakers", "radio",
                               "player_rooms", "tv_match", "volume_devices")}
    front.update(base=BASE, pages=PAGES)
    parts = ["window.WALL_PANEL = " + json.dumps(front, ensure_ascii=False) + ";"]
    for name in ("media.js", "home.js", "shell.js"):       # order matters: home.js uses helpers from media.js
        src = open(os.path.join(HERE, "src", name), encoding="utf-8").read()
        parts.append("(() => {\n" + src + "\n})();")
    write("www/wall-panel.js", "// HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence\n// Generated by build.py; edit src/ or config.json instead.\n" + "\n".join(parts))
    write("dashboard.json", json.dumps(dashboard, ensure_ascii=False, indent=1))
    write("packages/wall_panel.yaml", "# Generated by build.py (JSON is valid YAML).\n" + json.dumps(package(), ensure_ascii=False, indent=2) + "\n")
    write("themes/wall-panel.yaml", open(os.path.join(HERE, "themes", "wall-panel.yaml"), encoding="utf-8").read())
    os.makedirs(os.path.join(DIST, "www", "backgrounds"), exist_ok=True)
    for b in LIGHT_BG + DARK_BG:
        src = os.path.join(HERE, "backgrounds", slug(b) + ".jpg")
        if os.path.exists(src):
            shutil.copy(src, os.path.join(DIST, "www", "backgrounds"))
        else:
            print(f"  ! backgrounds/{slug(b)}.jpg is missing")


if __name__ == "__main__":
    main()
