"""Build the online region index and detail blocks from assets/regions.bin."""

from collections import Counter, defaultdict
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re


ASSETS = Path(__file__).resolve().parents[1] / "dist/assets"
INDEX_FIELDS = ("id", "level", "parent", "name", "short", "x", "y", "bounds")


def write_gzip(path, data):
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    path.write_bytes(gzip.compress(payload, mtime=0))


def point_metrics():
    """Collect just the metrics used by nationwide point layers."""
    by_region = defaultdict(set)
    for script in sorted(ASSETS.glob("*-indicators.js")):
        # Topic declarations in the exported indicator files are JSON objects.
        match = re.search(r"^const \w+Topics\s*=\s*(\{.+\});$", script.read_text(), re.MULTILINE)
        if not match:
            continue
        for topic in json.loads(match[1]).values():
            if topic.get("points"):
                for region in topic["regions"]:
                    by_region[region].update(topic["keys"])
    return by_region


def main():
    compressed = (ASSETS / "regions.bin").read_bytes()
    data = json.loads(gzip.decompress(compressed))
    by_id = {region["id"]: region for region in data["regions"]}
    blocks = defaultdict(list)
    coverage = defaultdict(Counter)
    points = point_metrics()
    atlas = json.loads((ASSETS / "atlas.json").read_bytes())
    marker_names = {
        (city["region"], city["name"] + suffix)
        for city in atlas["cities"] for suffix in ("", "市", "县", "区")
    }
    index = []
    for region in data["regions"]:
        level = region["level"]
        coverage[level].update(
            key for key, value in region["metrics"].items()
            if type(value) in (int, float)
        )
        if level == "province":
            index.append(region)
            continue

        province = region
        while province["parent"] is not None:
            province = by_id[province["parent"]]
        block = f"{level}-{province['id']}"
        row = {key: region[key] for key in INDEX_FIELDS}
        if level == "city":
            points[region["id"]].update(("pop", "gdp"))
        if (level == "city" or (province["id"], region["name"]) in marker_names) and "profile" in region:
            row["profile"] = region["profile"]
        for field in ("metrics", "localSources"):
            values = {key: value for key, value in region.get(field, {}).items() if key in points[region["id"]]}
            if values:
                row[field] = values
        fields = {key: value for key, value in region.items() if key not in row or row[key]!=value}
        blocks[block].append({"id": region["id"], **fields})
        index.append({**row, "block": block})

    folder = ASSETS / "region-data"
    folder.mkdir(exist_ok=True)
    revision = sha256(compressed)
    for name, rows in sorted(blocks.items()):
        path = folder / (name + ".bin")
        write_gzip(path, rows)
        revision.update(path.read_bytes())
    for path in folder.glob("*.bin"):
        if path.stem not in blocks:
            path.unlink()
    write_gzip(ASSETS / "regions-index.bin", {
        **data,
        "regions": index,
        "coverage": coverage,
        "blockRevision": revision.hexdigest()[:12],
    })


if __name__ == "__main__":
    main()
