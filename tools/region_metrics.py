"""Compile multi-level regional indicators without flattening periods or class breaks."""
import json
from math import isfinite
import re
from urllib.parse import urlsplit

from regional_table import read_table


LEVELS = {"province", "city", "county"}


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]*", value):
        raise ValueError(f"Invalid metric identifier: {value!r}")
    return value


def display_text(value, *, empty=False):
    if not isinstance(value, str) or (not empty and not value.strip()) or re.search(r'[<>&"\x00-\x1f]', value):
        raise ValueError(f"Invalid display text: {value!r}")


def validate_period_and_breaks(metric):
    for key in ("period", "breaks"):
        value = metric[key]
        if isinstance(value, dict) and set(value) != LEVELS:
            raise ValueError(f"Incomplete {key} by level: {metric['id']}")
        for item in value.values() if isinstance(value, dict) else [value]:
            if key == "period":
                display_text(item)
            elif (not isinstance(item, list) or len(item) != 4
                  or not all(type(v) in (float, int) and isfinite(v) for v in item)
                  or sorted(set(item)) != item):
                raise ValueError(f"Invalid class breaks: {metric['id']}")


def validate_source_rule(rule, sources, *, allow_levels=True):
    if isinstance(rule, dict) and "byLevel" in rule:
        if not allow_levels or set(rule) != {"byLevel"} or set(rule["byLevel"]) != LEVELS:
            raise ValueError("Invalid source rules by level")
        for policy in rule["byLevel"].values():
            validate_source_rule(policy, sources, allow_levels=False)
        return
    if isinstance(rule, list):
        ids = rule
    elif isinstance(rule, dict) and not (rule.keys() - {"fallback", "byCodePrefix"}):
        prefixes = rule.get("byCodePrefix", {})
        if not all(re.fullmatch(r"[0-9]{4}", prefix) for prefix in prefixes):
            raise ValueError("Invalid regional source prefix")
        ids = list(prefixes.values())
        if "fallback" in rule:
            ids.append(rule["fallback"])
    else:
        raise ValueError("Invalid regional source rule")
    if set(ids) - sources.keys():
        raise ValueError(f"Unregistered source in {rule}")


def compile_region_metrics(dataset, root, regions, region_sources, metadata):
    schema = json.loads((root / dataset["schema"]).read_bytes())
    records = read_table(root / dataset["input"])
    apply_region_metrics(dataset, schema, records, regions, region_sources, metadata)


def apply_region_metrics(dataset, schema, records, regions, region_sources, metadata):
    groups, sources = schema["groups"], schema["sources"]
    for key, group in groups.items():
        identifier(key)
        identifier(group["icon"])
        display_text(group["name"])
        if len(group["colors"]) != 5 or not all(re.fullmatch(r"#[0-9a-fA-F]{6}", c) for c in group["colors"]):
            raise ValueError(f"Invalid color scale: {key}")
    if metadata["groups"].keys() & groups.keys():
        raise ValueError("Duplicate regional indicator group")
    for ref, source in {**sources, **records["sources"]}.items():
        url = urlsplit(source["url"])
        if not source["name"] or not source["owner"] or url.scheme not in ("http", "https") or not url.netloc:
            raise ValueError(f"Invalid source: {ref}")
    previous_fields = {row[6] if len(row) > 6 else row[0] for row in metadata["rows"]}
    fields = {}
    for metric in schema["indicators"]:
        key = identifier(metric["id"])
        field = identifier(metric.get("field", key))
        group = metric["group"]
        if key in metadata["notes"] or field in fields or field in previous_fields or group not in groups:
            raise ValueError(f"Invalid group or duplicate indicator: {key}")
        display_text(metric["name"])
        display_text(metric["note"])
        display_text(metric["unit"], empty=True)
        validate_period_and_breaks(metric)
        definition = [key, group, metric["name"], metric["unit"], metric["period"], metric["breaks"]]
        if field != key:
            definition.append(field)
        validate_source_rule(metric["sourceRule"], sources)
        metadata["sourceRules"][key] = metric["sourceRule"]
        fields[field] = key
        metadata["rows"].append(definition)
        metadata["notes"][key] = metric["note"]
    metadata["groups"].update(groups)
    metadata["sources"].update(sources)
    region_sources.update(records["sources"])
    rows = records["rows"]
    if rows.keys() - {str(code) for code in regions}:
        raise ValueError(f"Unknown region code in {dataset['id']}")
    for region in regions.values():
        row = rows.get(str(region["id"]), {})
        values, refs = row.get("values", {}), row.get("sources", {})
        if values.keys() - fields.keys() or refs.keys() - values.keys():
            raise ValueError(f"Unknown field or source without value in {region['id']}")
        for field in fields:
            value = values.get(field)
            if value is None:
                region["metrics"].pop(field, None)
            else:
                if type(value) not in (float, int) or not isfinite(value):
                    raise ValueError(f"Invalid {field} in {region['id']}")
                region["metrics"][field] = value
            if field in refs:
                if value is None or refs[field] not in records["sources"]:
                    raise ValueError(f"Unresolved source for {region['id']}/{field}")
                region.setdefault("localSources", {})[field] = refs[field]
            else:
                region.get("localSources", {}).pop(field, None)
