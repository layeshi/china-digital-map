"""Fetch a public table, map observations and stage compiler-checked hxst inputs."""
import argparse
import csv
from datetime import datetime, timezone
from decimal import Decimal
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


def save(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
                    encoding="utf-8")


def column(record, path):
    for key in path.split("."):
        record = record[key]
    return record


def dimension(record, spec):
    if "constant" in spec:
        return spec["constant"]
    value = column(record, spec["column"])
    return spec["map"][str(value)] if "map" in spec else value


def number(value):
    if isinstance(value, bool):
        raise ValueError("Expected numeric measurement, got boolean")
    value = Decimal(str(value))
    if not value.is_finite():
        raise ValueError("Non-finite measurement")
    return int(value) if value == value.to_integral_value() else float(value)


def integer(value):
    result = number(value)
    if type(result) != int:
        raise ValueError(f"Expected integer dimension, got {value}")
    return result


def convert(raw, config):
    text = raw.decode(config.get("encoding", "utf-8-sig"))
    if config["format"] == "csv":
        records = list(csv.DictReader(io.StringIO(text, newline="")))
    elif config["format"] == "json":
        records = json.loads(text)
        for key in config.get("records", []):
            records = records[key]
    else:
        raise ValueError("Expected json or csv")
    if not isinstance(records, list) or len(records) != config["expectedRows"]:
        raise ValueError("Source row count differs from the recipe")
    ref = config["source"]["id"]
    rows = []
    for record in records:
        for key, expected in config.get("match", {}).items():
            if column(record, key) != expected:
                raise ValueError(f"Source dimension differs for {key}")
        row = {key: dimension(record, spec) for key, spec in config["dimensions"].items()}
        row.update(source=ref, locator=config["locator"].format_map(record))
        for key in ("code", "year"):
            row[key] = integer(row[key])
        for field, spec in config["measurements"].items():
            value = column(record, spec["column"])
            row[field] = None if value in spec.get("missing", [None, ""]) else number(value)
        rows.append(row)
    return {"sources": {ref: {k: config["source"][k] for k in ("title", "publisher", "url")}},
            "rows": rows}


def stage(args, directory):
    config = json.loads(args.recipe.read_bytes())
    dataset = config["dataset"]
    if dataset["kind"] != "regional-observations" or dataset["adapter"] != "json":
        raise ValueError("Expected regional-observations with json adapter")
    dataset_id = dataset["id"]
    # The regional compiler and the resource manifest both validate the generated filename.
    if not re.fullmatch(r"[a-z][a-z0-9]*", dataset_id):
        raise ValueError("Use lowercase ASCII letters and digits for a publishable dataset ID")
    fields = set(config["measurements"])
    dimensions = {"code", "year", "scope", "status"}
    if (set(config["dimensions"]) != dimensions or fields & (dimensions | {"source", "locator"})
            or fields != {item["field"] for item in dataset["indicators"]}):
        raise ValueError("Recipe dimensions or indicator fields differ from the protocol")
    url = config["source"]["url"]
    if urlsplit(url).scheme not in {"http", "https"}:
        raise ValueError("Expected public HTTP(S) source")
    if args.raw:
        raw = args.raw.read_bytes()
    else:
        with urlopen(Request(url, headers={"User-Agent": "hxst-public-data/1"}), timeout=45) as response:
            raw = response.read()
    observations = convert(raw, config)
    path = directory / "observations.json"
    save(path, observations)
    sys.path.insert(0, str(args.repo.resolve() / "tools"))
    from regional_datasets import compile_dataset
    from data_resources import resource_source

    with gzip.open(resource_source("regions")) as stream:
        regions = {r["id"]: r for r in json.load(stream)["regions"]}
    for row in observations["rows"]:
        if regions[row["code"]]["level"] != dataset["level"]:
            raise ValueError(f"Region level differs for {row['code']}")
    definitions = {}
    archive = compile_dataset(dict(dataset, input=str(path)), regions, {}, definitions)
    destinations = Path(dataset["input"])
    if destinations.is_absolute() or ".." in destinations.parts or destinations.parts[:1] != ("datasets",):
        raise ValueError("Expected dataset input under datasets/")
    save(directory / "registry-entry.json", dataset)
    save(directory / "resource-entry.json", {
        dataset_id: {"file": f"datasets/{dataset_id}.json.gz", "format": "gzip-json",
                     "offline": f"ds_{dataset_id}"}
    })
    save(directory / "recipe.json", config)
    (directory / "source.raw").write_bytes(raw)
    report = {"dataset": dataset["id"], "url": url, "sourceMode": "file" if args.raw else "http",
              "processedAt": datetime.now(timezone.utc).isoformat(), "sha256": hashlib.sha256(raw).hexdigest(),
              "inputRows": len(observations["rows"]), "compiledRows": len(archive["rows"]),
              "layers": list(definitions), "conflicts": archive["conflicts"]}
    save(directory / "report.json", report)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, required=True, help="hxst checkout")
    parser.add_argument("--recipe", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True, help="new staging directory")
    parser.add_argument("--raw", type=Path, help="replay previously downloaded source bytes")
    args = parser.parse_args()
    target = args.out.resolve()
    if target.exists():
        parser.error("Output directory already exists")
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as temp:
        directory = Path(temp) / "stage"
        directory.mkdir()
        report = stage(args, directory)
        directory.rename(target)
    print(json.dumps(dict(report, output=str(target)), ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(1)
