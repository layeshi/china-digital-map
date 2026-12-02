"""Package the checked-out web atlas as a standalone HTML file."""

import argparse
import gzip
import json
from base64 import b64encode
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

from data_resources import manifest


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
ASSETS = DIST / "assets"
def encoded(name):
    return b64encode((ASSETS / name).read_bytes()).decode("ascii")


def json_script(name):
    data = (ASSETS / name).read_text(encoding="utf-8").replace("<", "\\u003c")
    return f'<script type="application/json">{data}</script>'


def offline_regions():
    # Reassemble the published blocks so the standalone edition contains the
    # same registered measurements and source references as the online atlas.
    data = json.loads(gzip.decompress((ASSETS / "regions-index.bin").read_bytes()))
    data.pop("blockRevision")
    regions = {row["id"]: row for row in data["regions"]}
    for block in sorted({row["block"] for row in regions.values() if "block" in row}):
        for detail in json.loads(gzip.decompress((ASSETS / "region-data" / (block + ".bin")).read_bytes())):
            region = regions[detail["id"]]
            region.update(detail)
            del region["block"]
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    return b64encode(gzip.compress(payload, mtime=0)).decode("ascii")


def embed_data(key, entry):
    file = entry["file"]
    if key == "regions-index":
        value = offline_regions()
    elif entry["format"] == "json":
        value = None
    else:
        value = encoded(file)
    script = json_script(file) if value is None else f'<script type="application/octet-stream">{value}</script>'
    return f'<template id="offline-{entry["offline"]}">{script}</template>'


def package(target):
    registry = manifest()["assets"]
    html = (DIST / "index.html").read_text(encoding="utf-8")
    html = re.sub(r"^<link data-online-preload [^\n]+>\n", "", html, flags=re.MULTILINE)
    html = html.replace('"assets/brand.svg"', f'"data:image/svg+xml;base64,{encoded(registry["brand"]["file"])}"')
    style = (ASSETS / "style.css").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="assets/style\.css\?v=[\d.]+">', lambda _: f"<style>\n{style}</style>", html)
    script_tag = r'<script defer src="assets/([a-z-]+\.js)\?v=[\d.]+"></script>'
    scripts = re.findall(script_tag, html)
    if not scripts or scripts[-1] != "app.js":
        raise ValueError("Unable to find ordered web scripts")
    html = re.sub(script_tag, "", html)
    source = "\n".join((ASSETS / name).read_text(encoding="utf-8") for name in scripts)
    templates = "\n".join(embed_data(key, entry) for key, entry in registry.items() if entry.get("offline"))
    html = html.replace("</body>", templates + "\n</body>")
    html = html.replace("</body>", f"<script>\n{source}</script>\n</body>")
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as output:
        output.write(html)
    Path(output.name).replace(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, nargs="?", default=ROOT / "outputs/九域图志-策略地图.html")
    package(parser.parse_args().output)
