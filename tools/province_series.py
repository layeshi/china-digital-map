"""Project published province tables to regional map values; keep the full original for detail views."""
import gzip
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import re

from region_metrics import apply_region_metrics
from regional_table import compressed


def add_value(rows, code, metric, value, source):
    if value is None:
        return
    if type(value) not in (int, float) or not isfinite(value):
        raise ValueError(f"Invalid provincial value: {code}/{metric}")
    if str(code) == "100000":
        return
    record = rows.setdefault(str(code), {"values": {}, "sources": {}})
    record["values"][metric] = value
    record["sources"][metric] = source


def read_nested(dataset, table, metrics, provinces):
    rows, fields, sources = {}, {}, {}
    for section, ref in dataset["sourceIds"].items():
        part = table[section]
        raw = part["source"]
        sources[ref] = {"name": raw["title"], "url": raw["url"], "owner": raw["publisher"]}
        codes = set(part["rows"])
        if "100000" not in codes or codes - provinces - {"100000"}:
            raise ValueError(f"Invalid national or provincial rows in {section}")
    paths = set()
    for metric in metrics:
        section, *path = metric["path"]
        key = metric["id"]
        if len(path) not in (1, 2) or tuple(metric["path"]) in paths:
            raise ValueError(f"Unsupported or duplicate field path: {key}")
        paths.add(tuple(metric["path"]))
        fields[key] = metric["path"]
        ref = dataset["sourceIds"][section]
        for code, record in table[section]["rows"].items():
            value = record
            for name in path:
                if value is None:
                    break
                if not isinstance(value, dict) or name not in value:
                    raise ValueError(f"Missing field {name} for {section}/{code}")
                value = value[name]
            add_value(rows, code, metric.get("field", key), value, ref)
    return rows, fields, sources


def read_columns(dataset, table, metrics, provinces):
    rows = {}
    columns = table["columns"]
    fields = {m["column"]: m["id"] for m in metrics}
    properties = {m["column"]: m.get("field", m["id"]) for m in metrics}
    column_keys = [col["key"] for col in columns]
    if len(set(column_keys)) != len(columns) or len(fields) != len(metrics) or set(fields) != set(column_keys):
        raise ValueError("Published columns differ from the registered indicator mapping")
    units = {m["column"]: m["unit"] for m in metrics}
    if any(units[col["key"]] != col["unit"] for col in columns):
        raise ValueError("Published and registered indicator units differ")
    ref = dataset["sourceIds"]["regions"]
    raw, = table["sources"]
    sources = {ref: {"name": raw["title"], "url": raw["url"], "owner": raw["creator"]}}
    seen = set()
    if str(table["national"]["id"]) != "100000":
        raise ValueError("Missing published national total")
    for record in [table["national"], *table["regions"]]:
        code = str(record["id"])
        if code in seen or (code != "100000" and code not in provinces) or len(record["values"]) != len(columns):
            raise ValueError(f"Invalid provincial table row: {code}")
        seen.add(code)
        for field, value in zip(column_keys, record["values"]):
            add_value(rows, code, properties[field], value, ref)
    return rows, fields, sources


def refresh_loss_summary(table, provinces):
    values = [row["values"] for row in table["regions"]]
    present = {str(row["id"]) for row in table["regions"]}
    coverage = {
        "provinceRows": len(values), "nationalRows": 1,
        "sourceBlanks": sum(v is None for row in values for v in row),
        "sourcePrintedZeros": sum(v == 0 for row in values for v in row),
        "noProvinceRowIds": sorted(int(code) for code in provinces - present),
    }
    comparisons = {}
    for index, col in enumerate(table["columns"]):
        published = table["national"]["values"][index]
        observed = [row[index] for row in values if row[index] is not None]
        subtotal = round(sum(observed), col["decimals"]) if observed else None
        difference = None if subtotal is None or published is None else round(subtotal - published, col["decimals"])
        comparisons[col["key"]] = {"roundedProvinceSubtotal": subtotal, "publishedNational": published,
                                   "subtotalMinusNational": difference}
    current = table.setdefault("validation", {})
    changed = table.get("coverage") != coverage or current.get("provinceRoundedSumComparison") != comparisons
    current["provinceRoundedSumComparison"] = comparisons
    table["coverage"] = coverage
    return changed


def compile_province_series(dataset, root, regions, region_sources, metadata, catalog, artifacts):
    name = dataset["id"]
    asset = dataset["asset"]
    if not re.fullmatch(r"[a-z][a-z0-9-]*\.bin", asset) or asset in artifacts:
        raise ValueError(f"Invalid or duplicate provincial asset: {asset}")
    content = (root / dataset["input"]).read_bytes()
    table = json.loads(gzip.decompress(content))
    schema = json.loads((root / dataset["schema"]).read_bytes())
    provinces = {str(r["id"]) for r in regions.values() if r["level"] == "province"}
    readers = {"nested-rows": read_nested, "column-values": read_columns}
    rows, fields, sources = readers[dataset["layout"]](dataset, table, schema["indicators"], provinces)
    apply_region_metrics(dataset, schema, {"rows": rows, "sources": sources}, regions, region_sources, metadata)
    metadata.setdefault("series", {})[name] = {"asset": Path(asset).stem, "fields": fields}
    if dataset["layout"] == "column-values" and refresh_loss_summary(table, provinces):
        content = compressed(table)
    artifacts[asset] = content
    entry = next(item for item in catalog["items"] if item["asset"] == asset)
    entry.update(bytes=len(content), sha256=sha256(content).hexdigest())
