#!/usr/bin/env python3
"""Build the offline atlas packages using Node.js and libdeflate-gzip."""

import gzip
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "work/huaxia-atlas/dist/assets"
MINIPROGRAM = ROOT / "miniprogram"
MAIN_LIMIT = 1_600_000
BIN_LIMIT = 1_750_000
SUBPACKAGE_LIMIT = 1_850_000
TOTAL_LIMIT = 19_000_000
REGION_SCALE = 20
REGION_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"
SVG_TOKEN = re.compile(r"[MLZ]|[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?")
SVG_SEPARATOR = re.compile(r"[,\s]*")

INDICATOR_SCRIPTS = """
air-quality-indicators commuting-indicators county-economy-indicators
freight-city-indicators knowledge-indicators local-service-indicators
monitoring-indicators public-service-indicators transport-indicators
urban-epochs urban-wup-index freight-road-index
""".split()
THEMATIC = """
civil catalog mining-footprints air-quality air-routes local-services
water-stations water-sync water-gloria water-poyang water-poyang-flood
crop-admin crop-admin-2010 county-economy rail-links transport freight-city
public-services surface-water commuting university-research knowledge
air-monitoring energy city-climate disaster-archive disaster-cases disaster-loss
""".split()
URBAN_FIELDS = """
id sourceId sourceEpochId name sourceName sourceTag sourceCountryId
provinceId cityId countyId population area elevation point bounds parts
""".split()
FREIGHT_FIELDS = """
id regionId districtId sourceCityCode sourceDistrictCode ppm routeCount lengthKm parts
""".split()
STUBS = {
    "index.js": b"Page({});\n",
    "index.json": b"{}\n",
    "index.wxml": b"<view></view>\n",
    "index.wxss": b"",
    "ready.js": b"module.exports = true;\n",
}


def json_bytes(data, *, pretty=False, ascii_only=False):
    options = {"indent": 2} if pretty else {"separators": (",", ":")}
    return json.dumps(data, ensure_ascii=ascii_only, allow_nan=False, **options).encode()


def gzip_bytes(data):
    # Different search depths sometimes find smaller streams. All emit gzip
    # with mtime 0 and preserve the input byte for byte.
    candidates = [
        subprocess.run(
            ["libdeflate-gzip", f"-{level}", "-c"], input=data,
            stdout=subprocess.PIPE, check=True,
        ).stdout
        for level in (12, 11, 10)
    ]
    return min(candidates, key=len)


def read_indicator_bundles():
    # Acorn ships inside Node. Parse declaration patterns, then read the actual
    # bindings from each isolated VM context, including lexical bindings.
    script = r"""
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { parse } = require('internal/deps/acorn/acorn/dist/acorn');
const [directory, ...scripts] = process.argv.slice(1);
const bundle = Object.create(null);

function bindings(pattern) {
  switch (pattern.type) {
    case 'Identifier': return [pattern.name];
    case 'ObjectPattern':
      return pattern.properties.flatMap(prop => bindings(prop.value || prop.argument));
    case 'ArrayPattern': return pattern.elements.filter(Boolean).flatMap(bindings);
    case 'RestElement': return bindings(pattern.argument);
    case 'AssignmentPattern': return bindings(pattern.left);
    default: throw new Error('Unknown declaration pattern: ' + pattern.type);
  }
}

for (const name of scripts) {
  const filename = join(directory, name + '.js');
  const code = readFileSync(filename, 'utf8');
  const program = parse(code, { ecmaVersion: 'latest' });
  const names = program.body
    .filter(node => node.type === 'VariableDeclaration')
    .flatMap(node => node.declarations.flatMap(decl => bindings(decl.id)));
  if (!names.length) throw new Error('No bindings in ' + filename);
  const context = vm.createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false }
  });
  vm.runInContext(code, context, { filename, timeout: 5000 });
  for (const key of names) {
    if (Object.hasOwn(bundle, key)) throw new Error('Duplicate indicator binding: ' + key);
    bundle[key] = vm.runInContext(key, context, { filename, timeout: 1000 });
  }
}

process.stdout.write(JSON.stringify(bundle, (key, value) => {
  if (value === undefined || typeof value === 'function' ||
      (typeof value === 'number' && !Number.isFinite(value))) {
    throw new Error('Non-JSON indicator value: ' + key);
  }
  return value;
}));
"""
    return subprocess.run(
        ["node", "--expose-internals", "-e", script, str(SOURCE), *INDICATOR_SCRIPTS],
        stdout=subprocess.PIPE,
        check=True,
    ).stdout


def format_keys(bundle):
    # Use the same topic order as public-services.js, including its last-wins lookup.
    topics = {}
    for key in ("publicServiceTopics", "transportTopics", "airQualityTopics",
                "countyEconomyTopics", "monitoringTopics", "commutingTopics",
                "freightCityTopics", "localServiceTopics"):
        topics.update(bundle[key])
    keys = {key: topic.get("listingKey") == key
            for topic in topics.values() for key in topic["keys"]}
    trie = {}
    for key in sorted(keys):
        if not re.fullmatch(r"[A-Za-z0-9_]+", key):
            raise ValueError(f"Unexpected characters in indicator key: {key}")
        node = trie
        for char in key:
            node = node.setdefault(char, {})
        node[""] = None

    def pattern(node):
        suffixes = {}
        for char, child in node.items():
            if char:
                suffixes.setdefault(pattern(child), []).append(char)
        options = [(chars[0] if len(chars) == 1 else "[" + "".join(chars) + "]") + tail
                   for tail, chars in suffixes.items()]
        if not options:
            return ""
        if "" in node:
            return "(?:" + "|".join(options) + ")?"
        return options[0] if len(options) == 1 else "(?:" + "|".join(options) + ")"

    return {
        "publicServicePattern": "^" + pattern(trie) + r"(?![\s\S])",
        "rosterKeys": sorted(key for key in keys if keys[key]),
    }


def normalize_json_numbers(data):
    # Hex crop grids contain many trailing zeroes and numbers with extra decimal
    # digits. Write the shortest JSON form of the exact numbers the app reads.
    script = r"""
const fs = require('node:fs');
const input = fs.readFileSync(0, 'utf8');
let preserveOriginal = false;
const data = JSON.parse(input, (_, value) => {
  if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) {
    preserveOriginal = true;
  }
  return value;
});
process.stdout.write(preserveOriginal ? input : JSON.stringify(data));
"""
    return subprocess.run(
        ["node", "-e", script], input=data, stdout=subprocess.PIPE, check=True
    ).stdout


def delta_ring(ring, scale):
    if ring and isinstance(ring[0], list):
        if any(len(point) != 2 for point in ring):
            raise ValueError("Expected two coordinates per point")
        ring = [value for point in ring for value in point]
    if len(ring) % 2:
        raise ValueError("Expected x/y coordinate pairs")
    quantized = [round(value * scale) for value in ring]
    return quantized[:2] + [
        value - previous for value, previous in zip(quantized[2:], quantized)
    ]


def region_path(path):
    """Read absolute SVG lines, retaining ring order, vertices and closure."""
    points = []
    x = None
    command = None
    position = 0
    for match in SVG_TOKEN.finditer(path):
        if not SVG_SEPARATOR.fullmatch(path[position:match.start()]):
            raise ValueError("Unsupported region path syntax")
        position = match.end()
        token = match.group()
        if token in ("M", "L", "Z"):
            if x is not None or command == "M":
                raise ValueError("Incomplete region path point")
            if token == "M" and points:
                yield points, False
                points = []
            if token == "Z":
                if not points:
                    raise ValueError("Unexpected region path closure")
                yield points, True
                points = []
            if token == "L" and not points:
                raise ValueError("Region path must start with a move")
            command = None if token == "Z" else token
        elif command is None:
            raise ValueError("Region path coordinate without a command")
        elif x is None:
            x = float(token)
        else:
            points.extend((x, float(token)))
            x = None
            command = "L"
    if x is not None or command == "M" or not SVG_SEPARATOR.fullmatch(path[position:]):
        raise ValueError("Incomplete region path")
    if points:
        yield points, False


def encode_region_integer(value, output):
    # Zigzag sign, then 5-bit groups. The upper half of the alphabet continues.
    value = -2 * value - 1 if value < 0 else 2 * value
    while value >= 32:
        output.append(REGION_DIGITS[32 + (value & 31)])
        value >>= 5
    output.append(REGION_DIGITS[value])


def compact_regions(records):
    rows = []
    for record in records:
        row = record.copy()
        if isinstance(row.get("path"), str):
            encoded = []
            for points, closed in region_path(row.pop("path")):
                count = len(points) // 2
                encode_region_integer(-count if closed else count, encoded)
                for delta in delta_ring(points, REGION_SCALE):
                    encode_region_integer(delta, encoded)
            row["rings"] = "".join(encoded)
        rows.append(row)
    return {"v": 1, "scale": REGION_SCALE, "rows": rows}


def compact(data, urban):
    scale = 10 if urban else 20
    records_key = "places" if urban else "segments"
    records = data[records_key]
    fields = URBAN_FIELDS if urban else FREIGHT_FIELDS
    allowed = set(fields)
    if urban:
        allowed.add("pointSource")
    encoded = {"v": 1, **{key: value for key, value in data.items() if key != records_key},
               "scale": scale}
    rows = []
    omitted = {}
    for index, record in enumerate(records):
        extra = record.keys() - allowed
        if extra:
            raise ValueError(f"Unexpected {records_key} fields: {sorted(extra)}")
        row = []
        for key in fields:
            value = record.get(key)
            if key not in record:
                omitted.setdefault(key, []).append(index)
            elif value is not None and key in ("point", "bounds"):
                value = [round(coordinate * scale) for coordinate in value]
            elif value is not None and key == "parts":
                if urban:
                    if any(ring and isinstance(ring[0], list) for part in value for ring in part):
                        raise ValueError("Expected urban rings in the source's flat coordinate format")
                    value = [[delta_ring(ring, scale) for ring in part] for part in value]
                else:
                    if any(part and not isinstance(part[0], list) for part in value):
                        raise ValueError("Expected freight lines in the source's coordinate-pair format")
                    value = [delta_ring(part, scale) for part in value]
            row.append(value)
        rows.append(row)
    if omitted:
        encoded["omitted"] = {key: True if len(indexes) == len(records) else indexes
                              for key, indexes in omitted.items()}
    if urban and any("pointSource" in record for record in records):
        encoded["pointSources"] = [record.get("pointSource") for record in records]
        missing_points = [index for index, record in enumerate(records) if "pointSource" not in record]
        if missing_points:
            encoded.setdefault("omitted", {})["pointSource"] = missing_points
    encoded[records_key] = rows
    return encoded


def source_files(directory, pattern, count):
    names = sorted(path.stem for path in directory.glob("*.bin") if re.fullmatch(pattern, path.stem))
    if len(names) != count:
        raise ValueError(f"Expected {count} matching {pattern}, found {len(names)}")
    return names


def package_bins(entries):
    """First-fit decreasing, with a stable key order for size ties."""
    packages = []
    for entry in sorted(entries, key=lambda item: (-len(item[1]), item[0])):
        key, contents, _ = entry
        size = len(contents)
        if size > BIN_LIMIT:
            raise ValueError(f"{key} alone exceeds the subpackage data cap ({size:,} bytes)")
        for index, (used, assets) in enumerate(packages):
            if used + size <= BIN_LIMIT:
                assets.append(entry)
                packages[index] = (used + size, assets)
                break
        else:
            packages.append((size, [entry]))
    return [assets for _, assets in packages]


def build_files():
    files = {}
    assets = {}
    subpackages = []

    def add_asset(key, data, codec="json", package=None):
        name = key.rsplit("/", 1)[-1]
        path = f"{package}/data/{name}.bin" if package else f"assets/{name}.bin"
        files[path] = data
        assets[key] = {"subpackage": package, "path": path, "codec": codec}

    def entry(key, codec="json"):
        suffix = ".json" if key in ("civil", "catalog") else ".bin"
        original = (SOURCE / f"{key}{suffix}").read_bytes()
        data = gzip.decompress(original) if suffix == ".bin" else original
        if codec == "region-compact":
            data = json_bytes(compact_regions(json.loads(data)))
        elif codec != "json":
            urban = codec == "urban-compact"
            data = json_bytes(compact(json.loads(data), urban), ascii_only=urban)
        elif key in ("hex-crops", "hex-crops-2010"):
            data = normalize_json_numbers(data)
        compressed = gzip_bytes(data)
        if suffix == ".bin" and codec == "json" and len(original) < len(compressed):
            compressed = original
        return key, compressed, codec

    def add_group(group, entries, *, numbered=False):
        packages = package_bins(entries)
        for index, package_entries in enumerate(packages, start=1):
            root = f"pkg-{group}"
            if numbered or len(packages) > 1:
                root += f"-{index}"
            subpackages.append({"root": root, "name": root, "pages": ["stub/index"]})
            for filename, contents in STUBS.items():
                files[f"{root}/stub/{filename}"] = contents
            for key, contents, codec in package_entries:
                add_asset(key, contents, codec, root)

    files["assets/relief.webp"] = (SOURCE / "relief.webp").read_bytes()
    add_asset("atlas", gzip_bytes((SOURCE / "atlas.json").read_bytes()))
    add_asset("regions-index", (SOURCE / "regions-index.bin").read_bytes())
    bundles = read_indicator_bundles()
    add_asset("indicator-bundles", gzip_bytes(bundles))
    files["utils/indicator-format-keys.js"] = (
        b"// Generated by tools/build_miniprogram_data.py.\n"
        b"module.exports = " + json_bytes(format_keys(json.loads(bundles))) + b";\n"
    )

    regions = source_files(SOURCE / "region-data", r".+", 61)
    add_group("regions", [entry(f"region-data/{name}", "region-compact") for name in regions],
              numbered=True)
    add_group("hex-base", [entry(key) for key in ("hex-terrain", "hex-population")])
    add_group("hex-crops", [entry(key) for key in ("hex-crops", "hex-crops-2010")])
    add_group("thematic", [entry(key) for key in THEMATIC], numbered=True)
    add_group("hazards", [entry(key) for key in ("cyclones", "earthquakes")])

    urban = source_files(SOURCE, r"urban-epoch-\d{4}", 12)
    urban += source_files(SOURCE, r"urban-wup-\d{4}", 26)
    add_group("urban", [entry("urban-centres"), entry("urban-wup-backcast")] +
              [entry(key, "urban-compact") for key in urban], numbered=True)
    freight = source_files(SOURCE, r"freight-road-\d{6}", 29)
    add_group("freight", [entry("freight-road-overview"), entry("freight-roads")] +
              [entry(key, "freight-compact") for key in freight], numbered=True)

    app = json.loads((MINIPROGRAM / "app.json").read_bytes())
    app.pop("subPackages", None)
    app["subpackages"] = subpackages
    files["app.json"] = json_bytes(app, pretty=True) + b"\n"
    files["utils/data-manifest.js"] = (
        b"// Generated by tools/build_miniprogram_data.py.\n"
        b"module.exports = {\n  assets: {\n"
        + b"".join(b"    " + json_bytes(key) + b": " + json_bytes(assets[key]) + b",\n"
                   for key in sorted(assets))
        + b"  },\n  subpackages: " + json_bytes(subpackages) + b"\n};\n"
    )
    # WeChat's compiler needs literal paths to find cross-subpackage imports.
    files["utils/subpackage-loaders.js"] = (
        b"// Generated by tools/build_miniprogram_data.py.\n"
        b"module.exports = {\n"
        + b"".join(
            f'  "{name}": () => require.async("../{name}/stub/ready.js"),\n'.encode()
            for name in (package["name"] for package in subpackages)
        )
        + b"};\n"
    )
    return files, subpackages


def validate_sizes(files, package_names):
    totals = {"main": 0, **dict.fromkeys(package_names, 0)}
    bin_sizes = dict.fromkeys(package_names, 0)
    for file in MINIPROGRAM.rglob("*"):
        relative = file.relative_to(MINIPROGRAM)
        if file.is_file() and not relative.parts[0].startswith("pkg-"):
            if relative.as_posix() not in files:
                totals["main"] += file.stat().st_size
    for path, contents in files.items():
        root = path.split("/", 1)[0]
        totals[root if root in bin_sizes else "main"] += len(contents)
        if root in bin_sizes and path.endswith(".bin"):
            bin_sizes[root] += len(contents)

    total = sum(totals.values())
    print(f'{"Package":<25} {"Bytes":>12} {"MB":>9} {"Subpackage .bin bytes":>22}')
    for package, size in [*totals.items(), ("TOTAL", total)]:
        bins = f"{bin_sizes[package]:,}" if package in bin_sizes else "-"
        print(f"{package:<25} {size:>12,} {size / 1_000_000:>9.6f} {bins:>22}")

    errors = [name for name, size in totals.items()
              if size > (MAIN_LIMIT if name == "main" else SUBPACKAGE_LIMIT)]
    errors.extend(f"{name} .bin data" for name, size in bin_sizes.items() if size > BIN_LIMIT)
    if total > TOTAL_LIMIT:
        errors.append("TOTAL")
    if errors:
        raise ValueError(f"Package budget exceeded: {', '.join(errors)}")


def write_files(files, package_names):
    # Only replace subpackage directories made up of generated data and stubs.
    previous = list(MINIPROGRAM.glob("pkg-*"))
    stub_paths = {f"stub/{name}" for name in STUBS}
    for package in previous:
        for path in [package, *package.rglob("*")]:
            relative = path.relative_to(package).as_posix()
            if (path.is_symlink() or
                not (path.is_dir() and relative in (".", "data", "stub") or
                     path.is_file() and (re.fullmatch(r"data/[^/]+\.bin", relative) or
                                         relative in stub_paths))):
                raise ValueError(f"Unrecognized subpackage content: {path}")
    with TemporaryDirectory(prefix=".atlas-build-", dir=ROOT) as tmp:
        staged = Path(tmp) / "new"
        backups = Path(tmp) / "previous"
        for name, contents in files.items():
            path = staged / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(contents)
        main_files = [name for name in files if name.split("/", 1)[0] not in package_names]
        targets = [*package_names, *main_files]
        removed = [package.name for package in previous if package.name not in package_names]
        saved = []
        installed = []
        try:
            for name in [*targets, *removed]:
                destination = MINIPROGRAM / name
                destination.parent.mkdir(parents=True, exist_ok=True)
                if destination.exists():
                    backup = backups / name
                    backup.parent.mkdir(parents=True, exist_ok=True)
                    destination.rename(backup)
                    saved.append(name)
                if name in targets:
                    (staged / name).rename(destination)
                    installed.append(name)
        except OSError:
            for name in reversed(installed):
                (MINIPROGRAM / name).rename(staged / name)
            for name in reversed(saved):
                (backups / name).rename(MINIPROGRAM / name)
            raise


if __name__ == "__main__":
    try:
        if not shutil.which("libdeflate-gzip"):
            raise ValueError("libdeflate-gzip is required to fit the offline package budget")
        generated, packages = build_files()
        names = [package["root"] for package in packages]
        validate_sizes(generated, names)
        write_files(generated, names)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"Build failed: {error}")
