"""Audit every published dataset, delivery target, catalog hash and offline payload."""
import argparse
from base64 import b64decode
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess

from data_resources import ROOT, load_definitions, manifest
from package_web_offline import offline_regions


def audit(offline):
    assets = ROOT / "dist/assets"
    miniature = ROOT / "miniprogram"
    entries = manifest()["assets"]
    generated = (assets / "data-resources.js").read_text()
    web = json.loads(generated.removeprefix("const webDataAssets = ").removesuffix(";\n"))
    packed = json.loads(subprocess.check_output(
        ["node", "-e", "process.stdout.write(JSON.stringify(require(process.argv[1]).assets))",
         str(miniature / "utils/data-manifest.js")]))
    html = offline.read_text()
    payloads = dict(re.findall(r'<template id="offline-([\w-]+)"><script type="[^"]+">(.*?)</script></template>',
                               html, re.DOTALL))
    expected_templates = {e["offline"] for e in entries.values() if e.get("offline")}
    assert payloads.keys() == expected_templates, "Standalone dataset inventory differs from the registry"
    assert web.keys() == entries.keys(), "Website dataset inventory differs from the registry"
    expected_mini = {"indicator-bundles"}
    inventory = set()
    for key, entry in entries.items():
        name = entry["file"]
        if "{block}" in name:
            for path in (assets / Path(name).parent).glob("*.bin"):
                expected_mini.add(f"{key}/{path.stem}")
                inventory.add(path.relative_to(assets).as_posix())
            continue
        inventory.add(name)
        data = (assets / name).read_bytes()
        assert web[key]["revision"] == sha256(data).hexdigest()[:12], f"Incorrect web revision: {key}"
        if template := entry.get("offline"):
            payload = payloads[template]
            if key == "regions-index":
                assert payload == offline_regions()
            elif entry["format"] == "json":
                assert json.loads(payload) == json.loads(data), key
            else:
                assert b64decode(payload) == data, key
        if "group" in entry and entry["format"] != "image":
            expected_mini.add(key)
        if entry.get("group") == "base" and entry["format"] == "image":
            assert (miniature / "assets" / name).read_bytes() == data, key
    assert packed.keys() == expected_mini, "Mini-program dataset inventory differs from the registry"
    catalog = json.loads((assets / "catalog.json").read_bytes())
    grouped = json.loads(gzip.decompress((assets / web["county-blocks"]["file"]).read_bytes()))
    county = sorted((assets / "region-data").glob("county-*.bin"))
    assert set(grouped) == {path.stem for path in county}
    for path in county:
        assert grouped[path.stem] == json.loads(gzip.decompress(path.read_bytes())), path.stem
    catalog_path = miniature / packed["catalog"]["path"]
    compressed = catalog_path.read_bytes()
    if compressed.startswith(b"\x1f\x8b"):
        packaged_catalog = gzip.decompress(compressed)
    else:
        packaged_catalog = subprocess.check_output(["brotli", "-dc", str(catalog_path)])
    assert json.loads(packaged_catalog) == catalog
    for item in catalog["items"]:
        name = item["asset"]
        assert name in inventory, name
        data = (assets / name).read_bytes()
        assert item["sha256"] == sha256(data).hexdigest() and item["bytes"] == len(data), name
    options = json.loads((assets / "datasets/indicators.json").read_bytes())
    for key, value in load_definitions().items():
        actual = options["regionalCore"][key] if key == "nationalHeadlines" else options[key]
        assert actual == value, key
    package = json.loads(gzip.decompress((miniature / packed["indicator-bundles"]["path"]).read_bytes()))
    assert package == {k: v for k, v in options.items() if k != "regionalCore"}
    print(f"PASS {len(inventory)} published resources, {len(payloads)} offline datasets, "
          f"{len(packed)} mini-program data assets, {len(catalog['items'])} catalog checksums")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("offline", type=Path)
    audit(parser.parse_args().offline)
