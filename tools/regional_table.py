"""Build map records and the existing topic download from one sourced regional table."""
import gzip
from hashlib import sha256
import json
from math import ceil, floor, isfinite
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from urllib.parse import urlsplit


def table_path(root, dataset_id):
    registry = json.loads((root / "datasets/registry.json").read_bytes())
    ds = next(item for item in registry["datasets"] if item["id"] == dataset_id)
    return root / ds["input"]


def read_table(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def compressed(value):
    return gzip.compress(json.dumps(value, ensure_ascii=False, allow_nan=False,
                                    separators=(",", ":")).encode(), mtime=0)


def save_table(path, value):
    payload = compressed(value)
    with NamedTemporaryFile(dir=path.parent, delete=False) as output:
        output.write(payload)
    Path(output.name).replace(path)


def compile_table(ds, root, regions, sources, catalog, groups, definitions, bindings, artifacts):
    group = ds["id"]
    src = read_table(root / ds["input"])
    table, refs = src["table"], src["sourceRefs"]
    rows, columns = table["rows"], table["columns"]
    fields = {m["field"]: m for m in ds["indicators"]}
    keys = [m["publicId"] for m in fields.values()]
    if (not fields or len(fields) != len(ds["indicators"]) or len(keys) != len(set(keys))
            or set(fields) != {c["key"] for c in columns} or len(columns) != len(fields)
            or not all(re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*", k) for k in keys)
            or set(keys).intersection(definitions) or ds["defaultIndicator"] not in keys):
        raise ValueError(f"Inconsistent or duplicate indicator IDs for {group}")
    if set(rows) != set(refs) or not set(rows) <= {str(r["id"]) for r in regions.values() if r["level"] == ds["level"]}:
        raise ValueError(f"Invalid region or missing source references for {group}")
    if any(c["year"] != ds["year"] for c in columns):
        raise ValueError(f"Inconsistent observation year for {group}")
    asset = ds["asset"]
    if not re.fullmatch(r"[a-z][a-z0-9-]*\.bin", asset):
        raise ValueError(f"Invalid table asset: {asset}")
    for ref, detail in src["sources"].items():
        url = urlsplit(detail["url"])
        if not detail["name"] or not detail["owner"] or url.scheme not in ("http", "https") or not url.netloc:
            raise ValueError(f"Invalid source: {ref}")
    sources.update(src["sources"])
    # Include regions absent from the new table to clear previously published values.
    for region in regions.values():
        if region["level"] != ds["level"]:
            continue
        code = str(region["id"])
        row = rows.get(code, {})
        references = refs.get(code, {})
        if set(row) - fields.keys() or {f for f, v in row.items() if v is not None} != references.keys():
            raise ValueError(f"Unexpected fields or missing source for {group}/{code}")
        for field, metric in fields.items():
            key = metric["publicId"]
            value = row.get(field)
            if value is None:
                region["metrics"].pop(key, None)
                region.get("localSources", {}).pop(key, None)
            else:
                if type(value) not in (int, float) or not isfinite(value) or references[field] not in src["sources"]:
                    raise ValueError(f"Invalid observation for {group}/{code}/{field}")
                region["metrics"][key] = value
                region.setdefault("localSources", {})[key] = references[field]

    scopes = [int(code) for code in table["scopeSources"]]
    if ds["defaultScope"] not in scopes:
        raise ValueError(f"Uncovered default scope for {group}")
    period = f"{ds['year']} 年 · {len(scopes)} 个省级地区"
    note = ds["note"].format(count=len(scopes))
    groups[group] = {"name": ds["title"], **ds["theme"], "note": note}
    for col in columns:
        metric = fields[col["key"]]
        key, breaks = metric["publicId"], metric["breaks"]
        if breaks == "quintiles":
            values = sorted(row[col["key"]] for row in rows.values() if row.get(col["key"]) is not None)
            if not values:
                raise ValueError(f"No observations for quintiles: {key}")
            breaks = []
            for fraction in (0.2, 0.4, 0.6, 0.8):
                rank = (len(values) - 1) * fraction
                low = floor(rank)
                breaks.append(round(values[low] + (values[ceil(rank)] - values[low]) * (rank - low), 6))
        if len(breaks) != 4 or not all(type(x) in (int, float) and isfinite(x) for x in breaks) or sorted(set(breaks)) != breaks:
            raise ValueError(f"Invalid legend for {key}")
        definitions[key] = [key, group, f"{col['name']}（{ds['year']}年）", col["unit"], period + "区县", breaks]
    topic = {"label": ds["topicLabel"], "period": period, "family": asset[:-4], "scope": ds["defaultScope"],
             "scopes": scopes, "level": ds["level"], "summaryId": None, "exportName": ds["topicLabel"],
             "recordSources": True, "defaultKey": ds["defaultIndicator"], "keys": keys}
    bindings[group + "Topics"] = {ds["topicId"]: topic}
    bindings[group + "MetricNotes"] = dict.fromkeys(keys, note)

    published = dict(table)
    published["columns"] = [{**c, "key": fields[c["key"]]["publicId"]} for c in columns]
    published["rows"] = {code: {fields[f]["publicId"]: v for f, v in row.items()} for code, row in rows.items()}
    payload = compressed({ds["topicId"]: published})
    artifacts[asset] = payload
    item = next(i for i in catalog["items"] if i["asset"] == asset)
    covered = sum(row.get(ds["defaultIndicator"]) is not None for row in published["rows"].values())
    item.update(bytes=len(payload), sha256=sha256(payload).hexdigest(),
                scope=ds["catalogScope"].format(period=period, count=len(rows), covered=covered))
