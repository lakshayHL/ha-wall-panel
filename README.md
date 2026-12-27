# HA Wall Panel

A full-screen Home Assistant dashboard for a wall tablet: big, calm, touch-first, with a painting gallery and a clock for when nobody is using it.

![Home page, light theme](docs/home-light.jpg)

| | |
|---|---|
| ![Dark theme](docs/home-dark.jpg) | ![Glass theme](docs/home-glass.jpg) |
| ![Echo Show-style layout](docs/echo.jpg) | ![Full-screen player](docs/player.jpg) |
| ![Painting with its story](docs/art.jpg) | ![Clock](docs/clock.jpg) |

*Screenshots are from the built-in demo, with made-up data.*

**Contents:** [Why](#why) · [Features](#features) · [Try the demo](#try-it-without-home-assistant) · [Install](#install) · [Configuration](#configuration) · [Paintings](#paintings) · [Customise](#customise) · [How it works](#how-it-works) · [Troubleshooting](#troubleshooting) · [Limits](#limits)

## Why

Most dashboards are built for a phone and end up on a wall. This one starts from the wall: it should be readable from across the kitchen, work with one tap, and look good during the 23 hours a day when nobody is touching it.

## Features

### Two home layouts

- **Standard:** clock, weather with a 24-hour temperature curve, room tiles, scenes, a short "today" summary, what's playing, and the current painting.
- **Echo Show-style:** the painting fills the screen, with a large clock, a rotating info card, and a column of weather, smart home and music widgets.

Switch between them from the button in the bottom-left corner. Each tablet remembers its own choice.

### Four themes

Light, Dark, Glass, and Auto, which is light by day and dark after sunset. Switching is instant, and dialogs and pop-ups follow along.

![The theme and layout menu](docs/theme-menu.jpg)

### Rooms and lights

- Room tiles show how many lights are on and glow in the lamp's colour.
- Tap a room for brightness sliders, nine colour and white swatches, and all on / all off.
- Seven light themes spread colours across the room's lamps: Sunset, Ocean, Forest, Aurora, Candle, Cosy and Focus.
- A room can also hold a switch (such as a heater) with its sensors, and media players.

### Music

- Tap what's playing for a full-screen player coloured from the cover art.
- Seek, shuffle, repeat, previous, next, stop and volume. Buttons a player doesn't support are dimmed or hidden.
- **Play on** moves the music to another speaker without starting again (Music Assistant).
- The Media page has search, radio stations, multi-speaker playback, volume for each speaker, and spoken announcements.

### Painting gallery

![The must-know paintings in the gallery](docs/gallery.jpg)

- 234 public-domain paintings, nearly all with a short story, plus where each one hangs and a fun fact.
- Browse by region, or start with the 25 must-knows.
- Four ways to show them: Framed, Gallery, Fit and Fill. The label and fun fact can be turned off.
- The painting changes every five minutes by default.

### Clock screensaver

Digital or analog, in the current theme. It opens after five idle minutes on touch screens, and dims between 23:00 and 06:00 in Dark and Glass.

### Small touches

- Swipe between pages by touch, or with two fingers on a trackpad.
- Light rain, snow, fog, wind, sun or stars drift over the wallpaper to match the weather. They stop after about 14 seconds to save power.
- The wallpaper can follow the time of day and the weather.

## Try it without Home Assistant

Needs Python 3.9+ and nothing else.

```bash
python3 build.py config.example.json
python3 tools/download_art.py --only 0,133,138,166
python3 demo/serve.py
```

Then open <http://localhost:8765>. Add `?art=138` to the address to pick a painting. The demo shows the custom cards only; room pop-ups, most of Media and the System page need real Home Assistant.

## Install

**You need**

- Home Assistant with these front-end cards (all in HACS): [Bubble Card](https://github.com/Clooos/Bubble-Card), [Mushroom](https://github.com/piitaya/lovelace-mushroom), [card-mod](https://github.com/thomasloven/lovelace-card-mod), and [kiosk-mode](https://github.com/NemesisRE/kiosk-mode) to hide the header
- [Music Assistant](https://www.music-assistant.io/) for radio, search and moving music (leave `speakers` empty to skip it)

**1. Describe your home**

```bash
cp config.example.json config.json
```

Edit `config.json` (see [Configuration](#configuration)), then build:

```bash
python3 build.py
```

**2. Download the paintings.** The images are not in this repo. The script fetches them from the museum and Wikimedia Commons, slowly on purpose, so allow around an hour. You can stop and restart it.

```bash
python3 tools/download_art.py
```

**3. Copy the files** into your Home Assistant config folder:

| From | To |
|---|---|
| contents of `dist/www/` | `<config>/www/` |
| `dist/themes/wall-panel.yaml` | `<config>/themes/` |
| `dist/packages/wall_panel.yaml` | `<config>/packages/` |

Make sure `configuration.yaml` loads them, then restart Home Assistant:

```yaml
homeassistant:
  packages: !include_dir_named packages
frontend:
  themes: !include_dir_merge_named themes
```

**4. Add the dashboard**, either way:

- *By hand:* add `/local/wall-panel.js` as a JavaScript module under Settings → Dashboards → Resources. Create an empty dashboard whose URL is `wall-panel`, open its raw configuration editor and paste in `dist/dashboard.json`.
- *By script:* set `HA_URL` and `HA_TOKEN_FILE` as described at the top of `deploy.py`, then run it. It replaces the dashboard at that URL and saves the old one to `backup/` first.

**5. Open** `/wall-panel/home` on the tablet. A kiosk browser such as Fully Kiosk works well. After an update, reload the page on the tablet, or it keeps the old version.

## Configuration

| Key | What it is |
|---|---|
| `url_path` | Dashboard address; must contain a hyphen |
| `rooms` | Each has an `id`, `name`, `icon`, and any of `lights`, `switch`, `media` |
| `scenes` | Scenes you already have. The first three appear on Home, the first two on the Echo layout |
| `speakers` | Your **Music Assistant** players. `key` is a short unique name; `"volume": false` hides the slider |
| `radio` | Stations, searched by name in Music Assistant |
| `player_rooms` | Which room a player is in, matched on its entity ID or name. The first match wins. `near: true` shows it first |
| `tv_match` | Pattern for players that are TVs (tall artwork, no volume slider on the small card) |
| `volume_devices` | Which device's volume to use when an app's own volume isn't what you hear, e.g. Plex on a TV |
| `announce`, `system` | Optional; remove them to hide those parts |
| `idle_minutes` | When the clock appears; `0` turns it off |
| `art_minutes` | How often the painting changes (1–59) |
| `backgrounds` | Wallpaper names. For your own, add `backgrounds/my-photo.jpg` and list it as `"My photo"` |

`match` values are regular expressions and ignore case.

## Paintings

| Collection | Paintings |
|---|---|
| Art Institute of Chicago | 132 |
| Europe | 42 |
| India | 27 |
| United Kingdom | 21 |
| Nordic | 10 |
| Around the world | 2 |

**Add your own** by appending an entry to the end of `art/paintings.json` (the position in the list is the file number):

```json
{"title": "The Hay Wain", "artist": "John Constable", "date": "1821", "region": "United Kingdom",
 "where": "National Gallery, London", "medium": "Oil on canvas",
 "text": "A short story about the painting.", "fact": "Something surprising.",
 "source": {"commons": "Exact file name on Wikimedia Commons.jpg"}}
```

`source` can be `{"commons": "file name"}`, `{"wikipedia": "Article title"}` for that article's main picture, or `{"aic": "image id"}` for the Art Institute of Chicago. Then run the download and build again, and copy the files across.

Please check that a work is in the public domain where you live before adding it.

## Customise

| To change | Edit |
|---|---|
| Rooms, lights, speakers, stations | `config.json` |
| Theme colours and blur | `TOKENS` at the top of `src/shell.js` |
| Light themes (Sunset, Ocean…) | `THEMES` and `LIGHT_THEME_SCRIPT` in `build.py` |
| Colour swatches | `SWATCHES` in `build.py` |
| Which wallpaper goes with which weather | the `auto` template in `build.py` |
| Wallpapers | drop a JPG in `backgrounds/` and list it in `config.json` |

Run `python3 build.py` after any change, copy the files across, and reload the page on the tablet.

To preview a weather effect, run `panelWeatherPreview("snow")` in the browser console. Others are `rain`, `pour`, `storm`, `fog`, `cloud`, `wind`, `sun` and `stars`.

## How it works

`build.py` reads `config.json` and writes a normal Home Assistant dashboard, a package of helpers and scripts, and one JavaScript file. There is no framework, no bundler and nothing to install with npm.

```
config.json ──┐
src/*.js ─────┼── build.py ──> dist/dashboard.json              the pages and pop-ups
art/ ─────────┤                dist/www/wall-panel.js           custom cards, swipes, themes, weather
themes/ ──────┘                dist/packages/wall_panel.yaml    helpers, scripts, painting timer
                               dist/themes/wall-panel.yaml      dialog colours
```

- **Home, player, art and clock** are custom cards written as plain web components.
- **Room pop-ups, Media and System** use Bubble Card, Mushroom and Home Assistant's own cards.
- **Themes** are CSS variables set on the page, so switching needs no reload.

```
config.example.json   your home, in one file
build.py              config + src -> dist/
deploy.py             optional: push the dashboard to Home Assistant
src/                  media.js (player, art, clock)  home.js (both home layouts)  shell.js (swipe, themes, weather)
art/paintings.json    captions, stories and image sources
tools/                painting downloader, wallpaper generator
demo/                 a pretend Home Assistant
```

## Troubleshooting

**"Custom element doesn't exist: panel-homeview".** `wall-panel.js` isn't loaded. Open `/local/wall-panel.js` in the browser. If it's missing, check that it is in `<config>/www/`, and restart Home Assistant if you have just created that folder. If it opens, check the resource is added as a JavaScript *module*.

**The tablet still shows the old version.** Reload the page on the tablet. If you added the resource by hand, change its URL to `/local/wall-panel.js?v=2`, and raise the number on each update. `deploy.py` does this for you.

**Paintings are blank.** Check that `<config>/www/art/00.jpg` exists. Re-run the downloader to fetch any that failed.

**The painting never changes, or wallpapers can't be picked.** The package isn't loaded. Look for `input_number.art_index` under Developer tools → States.

**Pop-ups or the bottom bar look broken.** Check that Bubble Card, Mushroom and card-mod are all installed.

**Volume does nothing on a TV.** The app may be reporting its own volume. Point `volume_devices` at the TV itself. Some TVs don't accept volume changes at all.

**The downloader says it was asked to slow down.** That's normal. It waits and carries on.

## Limits

- Designed on an 11-inch tablet in landscape. Phones and portrait are not supported.
- The interface is in English.
- It changes page elements outside its own cards (wallpaper, dialogs), so a Home Assistant update can break those parts.
- This is a cleaned-up version of a dashboard running on Home Assistant 2026.5 with Bubble Card 3.4, Mushroom 5.3, card-mod 4.2 and kiosk-mode 16. The configurable version has been tested in the demo, and its scripts and templates checked by Home Assistant, but it hasn't yet had a fresh install.

## Contributing

Bug reports and ideas are welcome. For a bug, please include your Home Assistant version, the tablet and browser, and any errors from the browser console. Corrections to painting stories are welcome too. Remove tokens and private addresses before you share anything.

## Credits and licence

Code and wallpapers: [MIT](LICENSE). You can use and change them freely; just keep the copyright notice. Paintings and their texts have their own terms; see [CREDITS.md](CREDITS.md).

Made with help from Claude, an AI assistant. Not affiliated with Home Assistant, Amazon or the museums.

---

Made by [@lakshayHL](https://github.com/lakshayHL)
