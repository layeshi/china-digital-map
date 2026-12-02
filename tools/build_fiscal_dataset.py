"""Validate published fiscal observations and report coverage against the atlas."""

import argparse
from collections import defaultdict
import gzip
import json
from math import isfinite
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
SPECIAL_REGIONS = {710000, 810000, 820000}
DOMESTIC_FIELDS = (
    "budgetRevenueWan", "taxRevenueWan", "nonTaxRevenueWan", "taxSharePct",
    "taxGrowthPct", "budgetExpenditureWan",
)
OTHER_FIELDS = (
    "netTaxRevenueNtdThousand", "directTaxNtdThousand", "indirectTaxNtdThousand",
)
MEASURES = DOMESTIC_FIELDS + OTHER_FIELDS
AMOUNT_FIELDS = set(MEASURES) - {"taxSharePct", "taxGrowthPct"}
SOURCE_FIELDS = {"code", "year", "source", "locator", "scope", "status", "note", "roundingWan"}
METHOD_FIELDS = {f"{key.removesuffix('Wan')}Method" for key in AMOUNT_FIELDS}


def normalize(raw, regions):
    row = raw.copy()
    code = row["code"]
    if code not in regions:
        raise ValueError(f"Unknown atlas region: {code}")
    if type(row["year"]) is not int or not 1900 <= row["year"] <= 2100:
        raise ValueError(f"Invalid year: {row}")
    if row["scope"] not in {"jurisdiction", "government_level"}:
        raise ValueError(f"Invalid geographic scope: {row}")
    if row["status"] not in {"published_actual", "execution", "final"} or not row["locator"]:
        raise ValueError(f"Invalid publication status or missing locator: {row}")
    available = set(MEASURES).intersection(row)
    mixed_bases = available.intersection(DOMESTIC_FIELDS) and available.intersection(OTHER_FIELDS)
    if not available or mixed_bases:
        raise ValueError(f"Missing measurements or mixed statistical bases: {row}")
    for key in available:
        value = row[key]
        if type(value) not in (int, float) or not isfinite(value):
            raise ValueError(f"Invalid {key}: {row}")
    unexpected = set(row) - set(MEASURES) - SOURCE_FIELDS - METHOD_FIELDS
    if unexpected:
        raise ValueError(f"Unexpected keys {unexpected}: {row}")
    if "roundingWan" in row and (type(row["roundingWan"]) not in (int, float) or not 0 <= row["roundingWan"] <= 10000):
        raise ValueError(f"Invalid rounding precision: {row}")

    total = row.get("budgetRevenueWan")
    tax = row.get("taxRevenueWan")
    non_tax = row.get("nonTaxRevenueWan")
    if total is not None and tax is not None:
        if non_tax is None:
            row["nonTaxRevenueWan"] = total - tax
            row["nonTaxRevenueMethod"] = "budget_revenue_minus_tax"
        elif abs(total - tax - non_tax) > row.get("roundingWan", 0) + 1e-7:
            raise ValueError(f"Tax and non-tax do not reconcile: {row}")
        if total > 0 and "taxSharePct" not in row:
            share = tax / total * 100
            row["taxSharePct"] = round(share, 2)
            row["taxShareMethod"] = "tax_divided_by_budget_revenue"

    parts = (row.get("directTaxNtdThousand"), row.get("indirectTaxNtdThousand"))
    if all(part is not None for part in parts) and row.get("netTaxRevenueNtdThousand") != sum(parts):
        raise ValueError(f"Direct and indirect tax do not reconcile: {row}")
    row["regionName"] = regions[code]["name"]
    return row


def load_observations(directory, regions):
    sources = {}
    observations = {}
    for path in sorted(directory.glob("fiscal-source-*.json")):
        raw = json.loads(path.read_text())
        for key, source in raw["sources"].items():
            url = urlsplit(source.get("url", ""))
            if not source.get("title") or not source.get("publisher") or url.scheme not in {"http", "https"} or not url.netloc:
                raise ValueError(f"Incomplete source metadata: {path.name} {key}")
            if key in sources and sources[key] != source:
                raise ValueError(f"Conflicting source metadata: {key}")
            sources[key] = source

        for record in raw["rows"]:
            if record["source"] not in raw["sources"]:
                raise ValueError(f"Unregistered source in {path.name}: {record}")
            row = normalize(record, regions)
            key = row["code"], row["year"], row["scope"], row["source"]
            if key in observations:
                raise ValueError(f"Duplicate source observation: {key}")
            observations[key] = row

    for (code, year, scope, source), row in observations.items():
        previous = observations.get((code, year - 1, scope, source))
        tax = row.get("taxRevenueWan")
        if previous and tax is not None and "taxGrowthPct" not in row:
            previous_tax = previous.get("taxRevenueWan")
            if previous_tax is not None and previous_tax > 0:
                row["taxGrowthPct"] = round((tax / previous_tax - 1) * 100, 2)
                row["taxGrowthMethod"] = "same_source_previous_year"
    return sources, sorted(observations.values(), key=lambda r: (str(r["code"]), r["year"], r["scope"], r["source"]))


def build_coverage(regions, rows):
    def province_id(region):
        while region["parent"] is not None:
            region = regions[region["parent"]]
        return region["id"]

    observations = defaultdict(set)
    for row in rows:
        observations[row["code"], row["year"]].update(k for k in MEASURES if k in row)

    years = sorted({row["year"] for row in rows})
    codes_by_province = defaultdict(list)
    for row in regions.values():
        if row["level"] == "county":
            codes_by_province[province_id(row)].append(row["id"])

    def count(codes, year, fields):
        return {key: sum(key in observations.get((code, year), ()) for code in codes) for key in fields}

    mainland_by_level = {
        level: [row["id"] for row in regions.values()
                if row["level"] == level and province_id(row) not in SPECIAL_REGIONS]
        for level in ("province", "city", "county")
    }
    coverage = {}
    for year in years:
        coverage[year] = {
            "mainland": {level: {"regions": len(codes), **count(codes, year, DOMESTIC_FIELDS)}
                         for level, codes in mainland_by_level.items()},
            "mainlandCountyCoverageByProvince": [
                {"code": code, "name": regions[code]["name"], "regions": len(codes),
                 **count(codes, year, DOMESTIC_FIELDS),
                 "missingTaxAmountCodes": sorted((region for region in codes if "taxRevenueWan" not in observations.get((region, year), ())), key=str)}
                for code, codes in sorted(codes_by_province.items()) if code not in SPECIAL_REGIONS
            ],
            "taiwanCountyNetTax": {"regions": len(codes_by_province[710000]),
                                   **count(codes_by_province[710000], year, OTHER_FIELDS)},
        }
    return coverage


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "outputs/fiscal-dataset.json")
    parser.add_argument("--coverage", type=Path, default=ROOT / "outputs/fiscal-coverage.json")
    args = parser.parse_args()
    from data_resources import resource_source

    with gzip.open(resource_source("regions"), "rt") as stream:
        regions = {row["id"]: row for row in json.load(stream)["regions"]}
    sources, rows = load_observations(ROOT / "tools/data", regions)
    coverage = build_coverage(regions, rows)
    for path, data in ((args.output, {"sources": sources, "rows": rows}), (args.coverage, coverage)):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    print(f"{len(rows)} observations · {len(sources)} source tables")
    for year, counts in coverage.items():
        counties = counts["mainland"]["county"]
        taiwan = counts["taiwanCountyNetTax"]
        print(f"{year}: mainland counties {counties['taxRevenueWan']}/{counties['regions']} with tax amount, "
              f"{counties['taxSharePct']} with tax share; Taiwan counties and cities "
              f"{taiwan['netTaxRevenueNtdThousand']}/{taiwan['regions']} with net tax amount")


if __name__ == "__main__":
    main()
