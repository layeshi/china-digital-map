"""Build the online region index and detail blocks from assets/regions.bin."""

from collections import Counter, defaultdict
import gzip
from hashlib import sha256
import json
import subprocess
from pathlib import Path

from regional_datasets import apply_registry


ASSETS = Path(__file__).resolve().parents[1] / "dist/assets"
INDEX_FIELDS = ("id", "level", "parent", "name", "short", "x", "y", "bounds")


def write_gzip(path, data):
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    path.write_bytes(subprocess.check_output(["libdeflate-gzip", "-12", "-c"], input=payload))


def point_metrics(bindings):
    """Collect just the metrics used by nationwide point layers."""
    by_region = defaultdict(set)
    for name, topics in bindings.items():
        if name.endswith("Topics"):
            for topic in topics.values():
                if topic.get("points"):
                    for region in topic["regions"]:
                        by_region[region].update(topic["keys"])
    return by_region


def main(assets=ASSETS):
    compressed = (assets / "regions.bin").read_bytes()
    data = json.loads(gzip.decompress(compressed))
    apply_registry(data, assets)
    by_id = {region["id"]: region for region in data["regions"]}
    blocks = defaultdict(list)
    coverage = defaultdict(Counter)
    points = point_metrics(json.loads((assets / "datasets/indicators.json").read_bytes()))
    atlas = json.loads((assets / "atlas.json").read_bytes())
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

    folder = assets / "region-data"
    folder.mkdir(exist_ok=True)
    revision = sha256((assets / "regions.bin").read_bytes())
    for name, rows in sorted(blocks.items()):
        path = folder / (name + ".bin")
        write_gzip(path, rows)
        revision.update(path.read_bytes())
    for path in folder.glob("*.bin"):
        if path.stem not in blocks:
            path.unlink()
    county = {name: rows for name, rows in blocks.items() if name.startswith("county-")}
    write_gzip(assets / "datasets/county-blocks.json.gz", county)
    write_gzip(assets / "regions-index.bin", {
        **data,
        "regions": index,
        "coverage": coverage,
        "blockRevision": revision.hexdigest()[:12],
    })


if __name__ == "__main__":
    from build_registered_data import build_lock, publish
    with build_lock():
        publish()
