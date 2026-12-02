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
from data_resources import finalize_assets, manifest, stage_sources


def publish():
    with TemporaryDirectory(prefix=".dataset-build-", dir=mini.ROOT) as temp:
        stage = Path(temp) / "dist/assets"
        copytree(ASSETS, stage)
        data = manifest()
        stage_sources(stage, data)
        build_regions(stage)
        inventory, web = finalize_assets(stage, data)
        revision = sha256()
        for name in ("regions-index.bin", "registered-indicators.js", "data-resources.js", "catalog.json"):
            revision.update((stage / name).read_bytes())
        version = str(int(revision.hexdigest()[:14], 16))
        html = (ASSETS.parent / "index.html").read_text()
        html = re.sub(r'(?<=data-registry-version=")\d+', version, html)
        html = re.sub(r'(assets/(?:registered-indicators\.js|data-resources\.js|regions-index\.bin)\?v=)\d+',
                      lambda match: match[1] + version, html)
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
                                                      "registered-indicators.js", "data-resources.js"}}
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
