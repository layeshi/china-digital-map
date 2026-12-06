"""Resolve the shared data manifest and materialize static atlas inputs."""
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil


ROOT = Path(__file__).resolve().parents[1]
TYPES = {"gzip-json", "json", "image"}
GROUPS = {"base", "regions", "thematic", "hex-base", "hex-crops", "hazards", "urban", "freight"}


def manifest(root=ROOT):
    registry = json.loads((root / "datasets/registry.json").read_bytes())
    data = json.loads((root / registry["resources"]).read_bytes())
    if data["version"] != 1:
        raise ValueError("Unsupported data resource manifest version")
    files, templates = set(), set()
    for key, entry in data["assets"].items():
        file = entry["file"]
        offline = entry.get("offline")
        if (not re.fullmatch(r"[a-z0-9-]+", key) or entry["format"] not in TYPES
                or not re.fullmatch(r"[a-z0-9./{}-]+", file) or Path(file).is_absolute()
                or ".." in Path(file).parts or file in files
                or entry.get("group", "thematic") not in GROUPS
                or (offline and (not re.fullmatch(r"[a-z0-9_-]+", offline) or offline in templates))):
            raise ValueError(f"Invalid or duplicate data resource: {key}")
        files.add(file)
        if offline:
            templates.add(offline)
    return data


def resource_source(key, root=ROOT):
    return root / manifest(root)["assets"][key]["source"]


def definition_source(key, root=ROOT):
    return root / manifest(root)["definitions"][key]


def declarations(data):
    return b"".join(
        f"const {key} = ".encode() + json.dumps(value, ensure_ascii=False, allow_nan=False,
            separators=(",", ":")).replace("<", "\\u003c").encode() + b";\n"
        for key, value in data.items()
    )


def load_definitions(root=ROOT):
    result = {}
    for file in manifest(root)["definitions"].values():
        group = json.loads((root / file).read_bytes())
        for key, value in group.items():
            if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*", key) or key in result:
                raise ValueError(f"Invalid or duplicate declaration: {key}")
            result[key] = value
    return result


def stage_sources(assets, data, root=ROOT):
    for entry in data["assets"].values():
        if "source" not in entry:
            continue
        path = root / entry["source"]
        target = assets / entry["file"]
        if entry["format"] == "gzip-json":
            json.loads(gzip.decompress(path.read_bytes()))
        elif entry["format"] == "json":
            json.loads(path.read_bytes())
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)


def finalize_assets(assets, data, application_revision):
    web = {}
    inventory = set()
    for key, entry in data["assets"].items():
        file = entry["file"]
        web[key] = {k: entry[k] for k in ("file", "format", "offline") if k in entry}
        if "{block}" in file:
            folder = assets / Path(file).parent
            inventory.update(p.relative_to(assets).as_posix() for p in folder.glob("*.bin"))
            continue
        path = assets / file
        if not path.is_file():
            raise ValueError(f"Missing registered data resource: {key} ({file})")
        inventory.add(file)
        if key != "catalog":
            web[key]["revision"] = sha256(path.read_bytes()).hexdigest()[:12]
    actual = {
        p.relative_to(assets).as_posix() for p in assets.rglob("*") if p.is_file()
        and p.suffix in {".bin", ".json", ".gz", ".webp", ".svg"}
    }
    if actual != inventory | {"datasets/indicators.json"}:
        raise ValueError(f"Unregistered static data: {sorted(actual - inventory - {'datasets/indicators.json'})}")
    catalog_path = assets / data["assets"]["catalog"]["file"]
    catalog = json.loads(catalog_path.read_bytes())
    for item in catalog["items"]:
        if item["asset"] not in inventory:
            raise ValueError(f"Catalog points to unregistered resource: {item['asset']}")
        content = (assets / item["asset"]).read_bytes()
        item.update(bytes=len(content), sha256=sha256(content).hexdigest())
    identity = sha256(json.dumps([web, catalog], ensure_ascii=False, sort_keys=True).encode())
    identity.update((assets / "datasets/indicators.json").read_bytes())
    catalog["dataRevision"] = identity.hexdigest()[:12]
    identity.update(application_revision.encode())
    catalog["releaseRevision"] = identity.hexdigest()[:12]
    catalog["release"] += " · " + catalog["releaseRevision"]
    catalog_path.write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n")
    web["catalog"]["revision"] = sha256(catalog_path.read_bytes()).hexdigest()[:12]
    (assets / "data-resources.js").write_bytes(declarations({"webDataAssets": web}))
    return inventory, web
