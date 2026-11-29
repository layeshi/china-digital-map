"""Package the checked-out web atlas as a standalone HTML file."""

import argparse
from base64 import b64encode
from pathlib import Path
import re
from tempfile import NamedTemporaryFile


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
ASSETS = DIST / "assets"
RENAMED_DATA = {
    "hex": "hex-terrain",
    "crops": "hex-crops",
    "crops-2010": "hex-crops-2010",
    "rail": "rail-links",
    "mining": "mining-footprints",
    "climate": "city-climate",
}


def encoded(name):
    return b64encode((ASSETS / name).read_bytes()).decode("ascii")


def json_script(name, attributes=""):
    data = (ASSETS / name).read_text(encoding="utf-8").replace("<", "\\u003c")
    return f'<script type="application/json"{attributes}>{data}</script>'


def embed_data(match):
    key = match[1]
    if key == "data":
        image = f' data-image="data:image/webp;base64,{encoded("relief.webp")}"'
        script = json_script("atlas.json", image)
    elif key in {"catalog", "civil"}:
        script = json_script(f"{key}.json")
    else:
        asset = RENAMED_DATA.get(key, key)
        script = f'<script type="application/octet-stream">{encoded(asset + ".bin")}</script>'
    return f'<template id="offline-{key}">{script}</template>'


def package(target):
    html = (DIST / "index.html").read_text(encoding="utf-8")
    html = re.sub(r"^<link data-online-preload [^\n]+>\n", "", html, flags=re.MULTILINE)
    html = html.replace('"assets/brand.svg"', f'"data:image/svg+xml;base64,{encoded("brand.svg")}"')
    style = (ASSETS / "style.css").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="assets/style\.css\?v=[\d.]+">', lambda _: f"<style>\n{style}</style>", html)
    script_tag = r'<script defer src="assets/([a-z-]+\.js)\?v=[\d.]+"></script>'
    scripts = re.findall(script_tag, html)
    if not scripts or scripts[-1] != "app.js":
        raise ValueError("Unable to find ordered web scripts")
    html = re.sub(script_tag, "", html)
    source = "\n".join((ASSETS / name).read_text(encoding="utf-8") for name in scripts)
    html = re.sub(r'<template id="offline-([\w-]+)"></template>', embed_data, html)
    html = html.replace("</body>", f"<script>\n{source}</script>\n</body>")
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as output:
        output.write(html)
    Path(output.name).replace(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, nargs="?", default=ROOT / "outputs/九域图志-策略地图.html")
    package(parser.parse_args().output)
