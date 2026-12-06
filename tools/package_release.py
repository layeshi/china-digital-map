"""Publish a verified offline HTML and local server ZIP for the current web build."""
from hashlib import sha256
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

from build_registered_data import build_lock
from package_web_offline import ROOT, DIST, package
from verify_data_resources import audit


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def update_link(path, target, stage):
    if path.is_symlink() and os.readlink(path) == target:
        return
    if path.is_file() and not path.is_symlink():
        # Preserve older downloads before migrating the original public filenames.
        history = path.parent / "历史交付"
        history.mkdir(exist_ok=True)
        saved = history / f"{path.stem}-{digest(path)[:12]}{path.suffix}"
        if not saved.exists():
            os.link(path, saved)
        elif digest(path) != digest(saved):
            raise ValueError(f"历史交付文件冲突 {saved}")
    link = stage / "next-link"
    link.symlink_to(target)
    link.replace(path)


def publish_pair():
    output = ROOT / "outputs"
    output.mkdir(exist_ok=True)
    catalog = json.loads((DIST / "assets/catalog.json").read_bytes())
    release = catalog["release"]
    templates = ROOT / "tools/local_web"
    bundle = DIST / "assets/atlas-app.js"
    html = DIST / "index.html"
    if f'assets/atlas-app.js?v={digest(bundle)[:12]}' not in html.read_text():
        raise ValueError("请先构建网页版并核对脚本版本")
    folder = "九域图志-" + release.replace(" · ", "-")
    offline_name, zip_name = folder + "-离线.html", folder + "-本地部署.zip"
    with TemporaryDirectory(dir=output, prefix=".release-") as temp:
        stage = Path(temp)
        pair = stage / folder
        pair.mkdir()
        standalone = pair / offline_name
        package(standalone)
        audit(standalone)
        archive = pair / zip_name
        with ZipFile(archive, "w", compression=ZIP_DEFLATED, compresslevel=6) as z:
            for path in sorted(DIST.rglob("*")):
                if path.is_file():
                    z.write(path, "九域图志/site/" + path.relative_to(DIST).as_posix())
            for template in sorted(templates.iterdir()):
                if not template.is_file() or template.name.startswith("."):
                    continue
                name = "九域图志/" + template.name
                if template.name == "README.md":
                    z.writestr(name, template.read_text().replace("{release}", release))
                else:
                    z.write(template, name)
        with ZipFile(archive) as z:
            if z.testzip() or json.loads(z.read("九域图志/site/assets/catalog.json")) != catalog:
                raise ValueError("部署包校验失败")
        destination = output / folder
        if destination.exists():
            # Reuse only a complete, identical edition; ZIP container dates can differ.
            if digest(standalone) != digest(destination / offline_name):
                raise ValueError(f"同一版号的离线 HTML 不一致 {destination}")
            with ZipFile(archive) as new, ZipFile(destination / zip_name) as old:
                if sorted(new.namelist()) != sorted(old.namelist()) or any(
                    new.read(n) != old.read(n) for n in new.namelist()
                ):
                    raise ValueError(f"同一版号的部署包不一致 {destination}")
        else:
            (pair / "九域图志.html").symlink_to(offline_name)
            (pair / "九域图志-本地部署.zip").symlink_to(zip_name)
            pair.rename(destination)
        current = "九域图志-当前版"
        update_link(output / current, folder, stage)
        for name, target in [("华夏数图.html", "九域图志.html"), ("华夏数图-本地部署.zip", "九域图志-本地部署.zip")]:
            update_link(output / name, current + "/" + target, stage)
        print(destination / offline_name, destination / zip_name, sep="\n")


if __name__ == "__main__":
    with build_lock():
        publish_pair()
