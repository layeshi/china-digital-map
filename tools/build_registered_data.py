"""Build and validate both atlas editions, then install their generated resources."""
from contextlib import contextmanager
import fcntl
from hashlib import sha256
import json
import os
from pathlib import Path
import re
from shutil import copytree
from tempfile import TemporaryDirectory

import build_miniprogram_data as mini
from build_region_blocks import ASSETS, main as build_regions
from build_web_bundle import WEB_SCRIPTS, build_bundle
from data_resources import finalize_assets, manifest, stage_sources


def application_revision(assets, html):
    # Ignore values written by this build so rebuilding an unchanged checkout is idempotent.
    template = re.sub(r"^<link data-online-preload[^\n]*>\n", "", html, flags=re.MULTILINE)
    template = re.sub(r'(?<=data-registry-version=")\d+|(?<=\?v=)[a-f0-9.]+', "", template)
    digest = sha256(template.encode())
    names = [name + ".js" for name in WEB_SCRIPTS if name not in {"registered-indicators", "data-resources"}]
    for name in [*names, "style.css"]:
        digest.update((assets / name).read_bytes())
    generated = {"tables.js", "regional-core.js", "indicator-format-keys.js", "data-manifest.js",
                 "brotli-assets.js", "subpackage-loaders.js", "indicator-order.js", "region-sources.js", "study.js"}
    for path in sorted(mini.MINIPROGRAM.rglob("*")):
        rel = path.relative_to(mini.MINIPROGRAM)
        if rel.parts[0].startswith("pkg-") or rel.parts[0] == "assets" or path.name in generated:
            continue
        if path.suffix not in {".js", ".json", ".wxml", ".wxss"} and path.name != "SKILL.md":
            continue
        digest.update(rel.as_posix().encode())
        if rel.as_posix() == "app.json":
            config = json.loads(path.read_bytes())
            config.pop("subpackages", None)
            digest.update(json.dumps(config, sort_keys=True).encode())
        elif rel.as_posix() != "ai/atlas/gunzip.js":  # copied from lib/gunzip.js
            digest.update(path.read_bytes())
    tools_dir = Path(__file__).parent
    for path in [tools_dir / name for name in ("atlas_ai_data.py", "build_miniprogram_data.py",
                                               "build_web_bundle.py", "package_web_offline.py", "package_release.py")]:
        digest.update(path.read_bytes())
    for path in sorted((tools_dir / "local_web").iterdir()):
        if path.is_file() and not path.name.startswith("."):
            digest.update(path.read_bytes())
    return digest.hexdigest()


def publish():
    with TemporaryDirectory(prefix=".dataset-build-", dir=mini.ROOT) as temp:
        stage = Path(temp) / "dist/assets"
        copytree(ASSETS, stage)
        data = manifest()
        stage_sources(stage, data)
        build_regions(stage)
        html = (ASSETS.parent / "index.html").read_text()
        inventory, web = finalize_assets(stage, data, application_revision(stage, html))
        revision = sha256()
        for name in ("regions-index.bin", "registered-indicators.js", "data-resources.js", "catalog.json"):
            revision.update((stage / name).read_bytes())
        version = str(int(revision.hexdigest()[:14], 16))
        html = re.sub(r'(?<=data-registry-version=")\d+', version, html)
        bundle = build_bundle(stage, mini.MINIPROGRAM / "lib/gunzip.js")
        html = re.sub(r'(assets/atlas-app\.js\?v=)[a-f0-9]+', lambda m: m[1] + bundle, html)
        style = sha256((stage / "style.css").read_bytes()).hexdigest()[:12]
        html = re.sub(r'(assets/style\.css\?v=)[a-f0-9.]+', lambda m: m[1] + style, html)
        preloads = []
        for key, item in data["assets"].items():
            if not item.get("preload"):
                continue
            entry = web[key]
            kind = "image" if entry["format"] == "image" else "fetch"
            crossorigin = ' crossorigin' if kind == "fetch" else ''
            preloads.append(f'<link data-online-preload rel="preload" as="{kind}" href="assets/{entry["file"]}?v={entry["revision"]}"{crossorigin}>')
        html = re.sub(r"^<link data-online-preload[^\n]*>\n", "", html, flags=re.MULTILINE)
        html = html.replace("</head>", "\n".join(preloads) + "\n</head>")
        (stage.parent / "index.html").write_text(html)
        files, packages = mini.build_files(stage)
        names = [p["root"] for p in packages]
        mini.validate_sizes(files, names)

        # Install the catalog and source index from the same successful build.
        # If mini installation fails its own writer restores its previous files.
        paths = {Path(name) for name in inventory | {"../index.html", "datasets/indicators.json",
                                                      "registered-indicators.js", "data-resources.js", "atlas-app.js"}}
        paths.update(p.relative_to(ASSETS) for p in (ASSETS / "region-data").glob("*.bin"))
        saved = []
        try:
            for key in sorted(paths):
                dest, new = ASSETS / key, stage / key
                remove = not new.exists()
                if not remove and dest.exists() and dest.read_bytes() == new.read_bytes():
                    continue
                backup = None
                if dest.exists():
                    backup = Path(temp) / "backup" / dest.resolve().relative_to(ASSETS.parent)
                    backup.parent.mkdir(parents=True, exist_ok=True)
                    os.link(dest, backup)
                saved.append((dest, backup))
                if remove:
                    dest.unlink(missing_ok=True)
                else:
                    dest.parent.mkdir(exist_ok=True)
                    new.replace(dest)
            mini.write_files(files, names)
        except BaseException:
            for dest, backup in reversed(saved):
                if backup:
                    backup.replace(dest)
                else:
                    dest.unlink(missing_ok=True)
            raise


@contextmanager
def build_lock():
    directory = os.open(mini.ROOT, os.O_RDONLY)
    try:
        fcntl.flock(directory, fcntl.LOCK_EX)
        yield
    finally:
        os.close(directory)


if __name__ == "__main__":
    with build_lock():
        publish()
