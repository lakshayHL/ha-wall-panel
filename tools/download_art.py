#!/usr/bin/env python3
# HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence
"""Downloads the paintings listed in art/paintings.json, plus thumbnails, into dist/www/art/.

The images are not in this repository; they come straight from the Art Institute of Chicago and Wikimedia
Commons. It is deliberately slow (both sites limit bots) and can be stopped and re-run: finished files are skipped.

  python3 tools/download_art.py                 everything
  python3 tools/download_art.py --only 0,166    just these paintings (positions in paintings.json)

Standard library only. Resizing uses Pillow if installed, or `sips` on a Mac.
"""
import argparse, json, os, shutil, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "dist", "www", "art")
UA = "ha-wall-panel-art-downloader/1.0"


def get(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "AIC-User-Agent": UA})
            return urllib.request.urlopen(req, timeout=90).read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or k == tries - 1:
                raise
            wait = int(e.headers.get("Retry-After") or 0) if (e.headers.get("Retry-After") or "").isdigit() else 0
            wait = max(wait, 120 * (k + 1))
            print(f"    asked to slow down, waiting {wait} s", flush=True)
            time.sleep(wait)


def api(host, **params):
    return json.loads(get(f"https://{host}/w/api.php?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})))


def image_url(source):
    if "aic" in source:
        return f"https://www.artic.edu/iiif/2/{source['aic']}/full/1686,/0/default.jpg"
    name = source.get("commons")
    if not name:                                   # the main picture of a Wikipedia article
        page = api("en.wikipedia.org", action="query", titles=source["wikipedia"], prop="pageimages", piprop="name", redirects=1)["query"]["pages"][0]
        name = page.get("pageimage")
        if not name:
            raise ValueError("no picture on that Wikipedia page")
    page = api("commons.wikimedia.org", action="query", titles="File:" + name, prop="imageinfo", iiprop="url|size", iiurlwidth=1920)["query"]["pages"][0]
    info = (page.get("imageinfo") or [None])[0]
    if not info:
        raise ValueError("not on Wikimedia Commons")
    return info["thumburl"] if info["width"] > 1920 else info["url"]


def resize(src, dst, longest, quality):
    try:
        from PIL import Image
        im = Image.open(src).convert("RGB")
        im.thumbnail((longest, longest))
        im.save(dst, "JPEG", quality=quality)
    except ImportError:
        if not shutil.which("sips"):
            sys.exit("Install Pillow first:  python3 -m pip install Pillow")
        subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", str(quality), "-Z", str(longest), src, "--out", dst],
                       check=True, capture_output=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="comma-separated positions")
    ap.add_argument("--pause", type=float, default=20, help="seconds between Wikimedia images (default 20)")
    a = ap.parse_args()
    paintings = json.load(open(os.path.join(ROOT, "art", "paintings.json"), encoding="utf-8"))
    todo = [int(x) for x in a.only.split(",")] if a.only else range(len(paintings))
    os.makedirs(os.path.join(OUT, "t"), exist_ok=True)
    failed = []
    for i in todo:
        p, name = paintings[i], f"{i:02d}.jpg"
        full, thumb = os.path.join(OUT, name), os.path.join(OUT, "t", name)
        if os.path.exists(full) and os.path.exists(thumb):
            continue
        tmp = full + ".part"
        try:
            data = get(image_url(p["source"]))
            open(tmp, "wb").write(data)
            resize(tmp, thumb, 420, 75)
            resize(tmp, full, 2400, 82)
            print(f"{i:3d}  {p['title']}", flush=True)
        except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as e:
            failed.append(i)
            print(f"{i:3d}  FAILED  {p['title']}: {e}", flush=True)
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)
        time.sleep(1.5 if "aic" in p["source"] else a.pause)
    if failed:
        print("Not downloaded: " + ",".join(map(str, failed)) + "  (re-run to try again)")


if __name__ == "__main__":
    main()
