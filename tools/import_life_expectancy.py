"""Extract the CHDI 2.0 life expectancy columns into the regional registry input."""

import argparse
import gzip
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
SOURCE_URL = "https://doi.org/10.5281/zenodo.14747744"
SOURCE_SHA256 = "07bac884aaa0e6a39be2b5adf6479f2f17104b9fffcfda4c4e545a949cc21604"
TABLES = (
    ("province", "province-level HDI", "province_Chinese", 31),
    ("city", "prefecture-level HDI", "prefecture_Chinese", 331),
)


def read_observations(path):
    if sha256(path.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("Expected the CHDI 2.0 workbook published on Zenodo (record 14747744)")
    with gzip.open(ROOT / "datasets/resources/regions.bin") as source:
        regions = {region["id"]: region for region in json.load(source)["regions"]}
    workbook = load_workbook(path, read_only=True, data_only=True)
    sources, rows = {}, []
    try:
        for level, sheet, name_column, expected_count in TABLES:
            sources[level] = {
                "title": "中国省级和地市级人类发展指数数据集（CHDI 2.0）",
                "publisher": "Gong、Zhu、Jiang、Zhu、Yang（2025）",
                "url": SOURCE_URL,
                "license": "https://creativecommons.org/licenses/by/4.0/",
                "sha256": SOURCE_SHA256,
                "tableLocator": f"{sheet} 表 lexp 列（按地区代码和年份定位）",
            }
            cells = workbook[sheet].iter_rows()
            columns = {cell.value: i for i, cell in enumerate(next(cells))}
            seen = set()
            for row in cells:
                code = row[columns["code"]].value
                year = row[columns["year"]].value
                name = row[columns[name_column]].value
                value = row[columns["lexp"]]
                region = regions.get(code, {})
                if region.get("level") != level or region.get("name") != name:
                    raise ValueError(f"Unmatched {level} region: {code} {name}")
                if (type(year) is not int or not 2010 <= year <= 2020 or (code, year) in seen
                        or not isinstance(value.value, (int, float)) or not isfinite(value.value)
                        or not 0 < value.value <= 120):
                    raise ValueError(f"Invalid observation: {sheet}!{value.coordinate}")
                seen.add((code, year))
                rows.append({"code": code, "year": year, "scope": "birth", "status": "research",
                             "source": level, "locator": f"{sheet}!{value.coordinate}",
                             "lifeExpectancy": value.value})
            if len(seen) != expected_count * 11 or len({code for code, _ in seen}) != expected_count:
                raise ValueError(f"Incomplete coverage in {sheet}: {len(seen)} observations")
    finally:
        workbook.close()
    rows.sort(key=lambda row: (-row["year"], row["code"]))
    return sources, rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    args = parser.parse_args()
    sources, rows = read_observations(args.workbook)
    with (ROOT / "datasets/life-expectancy.json").open("w", encoding="utf-8") as output:
        output.write('{\n  "sources": ')
        output.write(json.dumps(sources, ensure_ascii=False))
        output.write(',\n  "rows": [\n')
        output.write(",\n".join("    " + json.dumps(row, ensure_ascii=False) for row in rows))
        output.write("\n  ]\n}\n")
    print(f"CHDI: {len(rows)} life expectancy observations")
