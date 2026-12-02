"""Project legacy thematic columns into the regional index using registered provenance."""
import gzip
import json
from math import isfinite
from urllib.parse import urlsplit


def apply_topic_tables(dataset, root, assets, data, bindings, resources):
    fields = {row[0]: row[6] if len(row) > 6 else row[0]
              for name, definition in bindings.items() if name.endswith("IndicatorRows") for row in definition}
    provenance = json.loads((root / dataset["provenance"]).read_bytes())
    rules, sources = provenance["rules"], provenance["sources"]
    regions = {str(region["id"]): region for region in data["regions"]}
    for key, source in sources.items():
        url = urlsplit(source["url"])
        if not source["name"] or not source["owner"] or url.scheme not in {"http", "https"} or not url.netloc:
            raise ValueError(f"Invalid thematic source: {key}")

    candidates = {}
    projected = set()
    for key, policy in dataset["tables"].items():
        table = json.loads(gzip.decompress((assets / resources[key]["file"]).read_bytes()))
        allowed = set(policy.get("nonRegionalRows", []))
        detail_only = policy.get("detailOnlyRows", {})
        for name, topic in table.items():
            rows = topic["rows"]
            unknown = rows.keys() - regions.keys() - allowed
            if unknown:
                raise ValueError(f"Unknown thematic regions in {key}/{name}: {sorted(unknown)}")
            excluded = allowed | set(detail_only.get(name, []))
            for column in topic["columns"]:
                metric = column["key"]
                if metric not in fields:
                    continue  # Detail-only columns have no public map indicator.
                projected.add(metric)
                field = fields[metric]
                rule = rules[metric]
                overrides = rule.get("byRegion", {})
                for code, row in rows.items():
                    value = row.get(metric)
                    if code in excluded or value is None:
                        continue
                    if type(value) not in (int, float) or not isfinite(value):
                        raise ValueError(f"Invalid thematic observation: {key}/{metric}/{code}")
                    ref = overrides.get(code, rule["source"])
                    if ref is not None and ref not in sources:
                        raise ValueError(f"Unknown thematic source: {ref}")
                    identity = code, field
                    observation = value, ref
                    if candidates.setdefault(identity, observation) != observation:
                        raise ValueError(f"Conflicting thematic observation: {identity}")
    if projected != fields.keys() or rules.keys() != projected:
        raise ValueError("Thematic definitions, table columns and provenance do not agree")

    data["economySources"].update(sources)
    properties = set(fields.values())
    for region in regions.values():
        for field in properties.intersection(region["metrics"]):
            del region["metrics"][field]
        if refs := region.get("localSources"):
            for field in properties.intersection(refs):
                del refs[field]
    for (code, field), (value, ref) in candidates.items():
        region = regions[code]
        region["metrics"][field] = value
        if ref is not None:
            region.setdefault("localSources", {})[field] = ref
