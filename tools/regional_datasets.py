"""Compile registered regional observations into atlas metrics and provenance."""
from collections import defaultdict
import gzip
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import re
from urllib.parse import urlsplit

from build_fiscal_dataset import load_observations
from regional_table import compile_table, compressed
from region_metrics import compile_region_metrics
from province_series import compile_province_series
from data_resources import declarations, load_definitions, manifest
from topic_tables import apply_topic_tables

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "dist/assets"


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


def token(value):
    if not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]*", value):
        raise ValueError(f"Invalid identifier: {value}")
    return value


def load_input(dataset, regions):
    path = ROOT / dataset["input"]
    if dataset["adapter"] == "fiscal":
        return load_observations(path, regions)
    if dataset["adapter"] == "json":
        obj = json.loads(path.read_bytes())
        return obj["sources"], obj["rows"]
    raise ValueError(f"Unknown adapter: {dataset['adapter']}")


def compile_dataset(dataset, regions, sources_out, definitions):
    group = "ds_" + token(dataset["id"])
    sources, rows = load_input(dataset, regions)
    scopes = dataset["scopes"]
    priority = dataset["statusPriority"]
    indicators = dataset["indicators"]
    fields = {token(metric["field"]): metric for metric in indicators}
    if not fields or len(fields) != len(indicators) or len(set(priority)) != len(priority):
        raise ValueError(f"Invalid indicators or status priority in {group}")
    labels = [dataset["title"], dataset.get("note", ""), *scopes.values(), *dataset["statusLabels"].values(),
              *(metric[k] for metric in indicators for k in ("name", "unit"))]
    if any(not isinstance(label, str) or re.search(r'[<>&"\x00-\x1f]', label) for label in labels):
        raise ValueError(f"Expected plain display labels in {group}")
    levels = dataset.get("levels", [dataset["level"]])
    if (dataset["level"] not in levels or not set(levels) <= {"province", "city", "county"}
            or set(priority) != set(dataset["statusLabels"])):
        raise ValueError(f"Invalid levels or publication statuses in {group}")
    for metric in indicators:
        if type(metric.get("divisor", 1)) not in (int, float) or not isfinite(metric.get("divisor", 1)) or metric.get("divisor", 1) <= 0:
            raise ValueError(f"Invalid unit divisor: {metric}")
        breaks = metric["breaks"]
        if len(breaks) != 4 or not all(type(v) in (float, int) and isfinite(v) for v in breaks) or sorted(set(breaks)) != breaks:
            raise ValueError(f"Invalid legend breaks in {metric}")
    divisors = {}
    candidates = defaultdict(list)
    records = []
    seen = set()
    for row in rows:
        code, year, scope, status, ref = (row[k] for k in ("code", "year", "scope", "status", "source"))
        if code not in regions or type(year) != int or not 1900 <= year <= 2100 or scope not in scopes or status not in priority:
            raise ValueError(f"Invalid observation dimensions: {row}")
        source = sources[ref]
        url = urlsplit(source["url"])
        if url.scheme not in ("https", "http") or not url.netloc or not all(
            (row["locator"], source["title"], source["publisher"])
        ):
            raise ValueError(f"Incomplete provenance: {ref}")
        if regions[code]["level"] not in levels:
            continue
        identity = (code, year, scope, ref)
        if identity in seen:
            raise ValueError(f"Duplicate source observation: {identity}")
        seen.add(identity)
        has_value = False
        for field, metric in fields.items():
            value = row.get(field)
            if value is None:
                continue
            if type(value) not in (float, int) or not isfinite(value):
                raise ValueError(f"Invalid measurement: {row}")
            has_value = True
            key = f"{group}_{field}_{year}_{token(scope)}"
            label = f"{year}年 · {scopes[scope]}"
            if key in definitions and definitions[key][1] != group:
                raise ValueError(f"Indicator identifier collision: {key}")
            definitions[key] = [key, group, f"{metric['name']}（{label}）", metric["unit"], label, metric["breaks"]]
            divisors[key] = metric.get("divisor", 1)
            candidates[code, key].append((priority.index(status), ref, value, row))
        if has_value:
            records.append(row)
    if not records:
        raise ValueError(f"No matching observations for {group}")

    source_ids = {}
    conflicts = []
    for (code, key), options in sorted(candidates.items()):
        best_rank = min(option[0] for option in options)
        best = [option for option in options if option[0] == best_rank]
        if len({option[2] for option in best}) > 1:
            conflicts.append([code, key, [option[1] for option in best]])
            continue
        _, ref, value, row = min(best, key=lambda option: option[1])
        source = sources[ref]
        detail = {"name": source["title"], "url": source["url"],
                  "owner": " · ".join([source["publisher"], dataset["statusLabels"][row["status"]],
                                       source.get("tableLocator", row["locator"])])}
        source_key = source_ids.setdefault(tuple(detail.values()), f"{group}.{len(source_ids)}")
        sources_out[source_key] = detail
        region = regions[code]
        if key in region["metrics"]:
            raise ValueError(f"Existing metric: {key}")
        divisor = divisors[key]
        region["metrics"][key] = value / divisor if divisor != 1 else value
        region.setdefault("localSources", {})[key] = source_key
    used = sorted({row["source"] for row in records})
    return {"version": 1, "dataset": dataset, "sources": {k: sources[k] for k in used},
            "rows": records, "conflicts": conflicts}


def apply_registry(data, assets=ASSETS):
    registry = json.loads((ROOT / "datasets/registry.json").read_bytes())
    if registry["version"] != 1:
        raise ValueError("Unsupported dataset registry version")
    regions = {r["id"]: r for r in data["regions"]}
    groups, definitions, items = {}, {}, []
    artifacts = {}
    catalog = json.loads((assets / "catalog.json").read_bytes())
    bindings = load_definitions() if "resources" in registry else {}
    seen = set()
    for dataset in registry["datasets"]:
        name = token(dataset["id"])
        if name in seen or dataset["kind"] != "regional-observations":
            raise ValueError(f"Duplicate or unsupported dataset: {name}")
        seen.add(name)
        if dataset["adapter"] in {"region-metrics", "province-series"}:
            metadata = bindings.setdefault("regionalCore", {"groups": {}, "rows": [], "notes": {}, "sources": {}, "sourceRules": {}})
            if dataset["adapter"] == "province-series":
                compile_province_series(dataset, ROOT, regions, data["economySources"], metadata, catalog, artifacts)
            else:
                compile_region_metrics(dataset, ROOT, regions, data["economySources"], metadata)
        elif dataset["adapter"] == "topic-tables":
            apply_topic_tables(dataset, ROOT, assets, data, bindings, manifest()["assets"])
        elif dataset["adapter"] == "regional-table":
            compile_table(dataset, ROOT, regions, data["economySources"], catalog, groups,
                          definitions, bindings, artifacts)
    if "regionalCore" in bindings or groups:
        # Keep the full legacy region download synchronized, before fiscal overlays.
        payload = compressed(data)
        artifacts["regions.bin"] = payload
        entry = next(i for i in catalog["items"] if i["asset"] == "regions.bin")
        entry.update(bytes=len(payload), sha256=sha256(payload).hexdigest())
    for dataset in registry["datasets"]:
        if dataset["adapter"] in {"regional-table", "region-metrics", "province-series", "topic-tables"}:
            continue
        group = "ds_" + token(dataset["id"])
        if group in groups or dataset["kind"] != "regional-observations":
            raise ValueError(f"Duplicate or unsupported dataset: {group}")
        archive = compile_dataset(dataset, regions, data["economySources"], definitions)
        groups[group] = {"name": dataset["title"], "icon": "chart", "level": dataset["level"],
                         "colors": ["#3d4c59", "#516e79", "#749293", "#acb28d", "#dbc698"]}
        if "levels" in dataset:
            groups[group]["levels"] = dataset["levels"]
        if dataset.get("showMissingInProfile"):
            groups[group]["showMissingInProfile"] = True
        content = gzip.compress(encode(archive), mtime=0)
        asset = f"datasets/{dataset['id']}.json.gz"
        artifacts[asset] = content
        notes = dataset.get("note") or (
            f"按{'、'.join(dataset['statusLabels'][k] for k in dataset['statusPriority'])}顺序取值。"
            "同优先级数值冲突留缺，相同数值取来源编号排序第一条。下载文件保留全部匹配观测及冲突清单。")
        groups[group]["note"] = notes
        items.append({"id": group, "title": dataset["title"], "asset": asset,
                      "scope": f"{len(archive['rows'])} 条观测，{len(archive['conflicts'])} 个同口径取值冲突",
                      "notes": notes, "source": {"name": "逐条来源与表内位置见观测档案", "publisher": "各原始发布机构"},
                      "bytes": len(content), "sha256": sha256(content).hexdigest(),
                      "download": {"template": "offline-" + group, "filename": dataset["id"] + ".json.gz"}})
    if "nationalHeadlines" in bindings:
        core = bindings["regionalCore"]
        headlines = bindings.pop("nationalHeadlines")
        if any(item["source"] not in core["sources"] for item in headlines.values()):
            raise ValueError("Unregistered national headline source")
        core["nationalHeadlines"] = headlines
    bindings.update(registeredGroups=groups, registeredIndicatorRows=list(definitions.values()))
    artifacts["datasets/indicators.json"] = encode(bindings)
    artifacts["registered-indicators.js"] = declarations(bindings)
    catalog["items"] = [item for item in catalog["items"] if not item["id"].startswith("ds_")] + items
    artifacts["catalog.json"] = encode(catalog) + b"\n"
    for filename, content in artifacts.items():
        dest = assets / filename
        dest.parent.mkdir(exist_ok=True)
        dest.write_bytes(content)
    for item in items:
        print(item["title"], item["scope"])
