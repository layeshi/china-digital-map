"""Build the web atlas statistics from checked source files."""

import argparse
from collections import defaultdict
import csv
import gzip
import json
from pathlib import Path

from data_resources import ROOT, resource_source
from build_registered_data import build_lock, publish
from regional_table import read_table, save_table, table_path


CITY_SOURCE = {
    "name": "住房城乡建设部《2025年城市建设统计年鉴》表 1-1-1",
    "publisher": "住房和城乡建设部",
    "url": "https://www.mohurd.gov.cn/gongkai/fdzdgknr/sjfb/tjxx/",
}
HOUSING_SOURCE = {
    "name": "70个大中城市商品住宅销售价格变动情况",
    "publisher": "国家统计局",
}
MUNICIPALITIES = {110000, 120000, 310000, 500000}
COUNTY_URL = "https://www.szft.gov.cn/attachment/1/1670/1670136/12520835.pdf"
COUNTY_FIELDS = ("gdp2024", "incomeUrban2024")
MUNICIPAL_COLUMNS = (
    (2, "供水普及率", "%"),
    (3, "燃气普及率", "%"),
    (9, "污水处理率", "%"),
    (11, "人均公园绿地面积", "平方米"),
    (12, "建成区绿化覆盖率", "%"),
    (15, "生活垃圾无害化处理率", "%"),
)


def read_bin(name):
    return json.loads(gzip.decompress(resource_source(name).read_bytes()))


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


def provincial_ancestor(region, regions):
    while region["parent"] is not None:
        region = regions[region["parent"]]
    return region["id"]


def update_counties(regions):
    path = table_path(ROOT, "countyEconomy")
    source_table = read_table(path)
    district = source_table["table"]
    columns = [column["key"] for column in district["columns"]]
    source_path = Path(__file__).parent / "data/county-economy-city-sample-2024.csv"
    with source_path.open(encoding="utf-8", newline="") as source:
        for record in csv.DictReader(source):
            code = int(record["code"])
            region = regions[code]
            if region["name"] != record["name"] or region["level"] != "county":
                raise ValueError(f"County mapping does not match source: {record}")
            table = record["table"]
            source_name = f"《深圳市福田区统计年鉴—2024》表 {table}"
            source_id = "county-futian-yearbook-2024-" + table
            source_table["sources"][source_id] = {
                "name": source_name, "url": COUNTY_URL, "owner": "深圳市福田区统计局"
            }
            province = provincial_ancestor(region, regions)
            district["scopeSources"][str(province)] = {
                "title": source_name, "url": COUNTY_URL, "publisher": "深圳市福田区统计局"
            }
            row = district["rows"].setdefault(str(code), dict.fromkeys(columns))
            for key in COUNTY_FIELDS:
                if not record[key]:
                    continue
                value = float(record[key]) if key == "gdp2024" else int(record[key])
                old = row.get(key)
                if old is not None and old != value:
                    raise ValueError(f"Conflicting county value for {code} {key}")
                row[key] = value
                source_table["sourceRefs"].setdefault(str(code), {})[key] = source_id

    note = "广东首批为深圳九个行政区。四川首批为成都市青羊区。城镇居民收入按原表，空白保留。"
    if note not in district["notes"]:
        district["notes"].append(note)
    scope_count = len(district["scopeSources"])
    district["source"]["title"] = f"2024 年 · {scope_count} 个省级地区县域统计 · 各地原表"
    save_table(path, source_table)


def build_municipal(workbook_path, regions):
    import xlrd

    workbook = xlrd.open_workbook(workbook_path)
    sheet = workbook.sheet_by_name("1-1-1")
    if "2025年全国城市市政公用设施水平" not in sheet.cell_value(0, 0):
        raise ValueError("Expected 2025 city yearbook table 1-1-1")
    provinces = {r["short"]: r["id"] for r in regions.values() if r["level"] == "province"}
    by_city = defaultdict(list)
    for city in regions.values():
        if city["level"] in {"city", "county"}:
            by_city[(provincial_ancestor(city, regions), city["name"])].append(city["id"])
    mapped = {}
    unmatched = []
    province = None
    source_count = 0
    for i in range(5, sheet.nrows):
        raw_name = sheet.cell_value(i, 0)
        name = raw_name.strip()
        if name in provinces or name == "新疆兵团":
            province = provinces.get(name, 650000)
            if province not in MUNICIPALITIES or province == 500000:
                continue
            ids = [province]
        elif name == "重庆市" and province == 500000:
            ids = [province]
        else:
            ids = by_city.get((province, name), [])
        source_count += 1
        if len(ids) != 1:
            unmatched.append([name, province])
            continue
        city, = ids
        if city in mapped:
            raise ValueError(f"Duplicate municipal source row for {name}")
        values = [sheet.cell_value(i, column) for column, _, _ in MUNICIPAL_COLUMNS]
        if any(value != "" and type(value) not in (int, float) for value in values):
            raise ValueError(f"Unexpected municipal values for {name}: {values}")
        mapped[city] = [value if value != "" else None for value in values]
    data = {
        "year": 2025, "source": CITY_SOURCE, "sourceCount": source_count,
        "columns": [[name, unit] for _, name, unit in MUNICIPAL_COLUMNS],
        "rows": mapped, "unmatched": unmatched,
    }
    write_json(resource_source("city-municipal"), data)
    return data


def build_housing(source_path, regions):
    source = json.loads(source_path.read_bytes())["months"]
    periods = [f"{year}-{month:02}" for year, first, last in
               [(2024, 11, 12), (2025, 1, 12), (2026, 1, 10)] for month in range(first, last + 1)]
    if [month["period"] for month in source] != periods:
        raise ValueError("Expected 24 consecutive months of NBS housing data")
    city_ids = defaultdict(list)
    for city in regions.values():
        if city["level"] == "city" or city["id"] in MUNICIPALITIES or city["id"] == 532901:
            city_ids[city["name"].removesuffix("市")].append(city["id"])
    names = set(source[0]["newHomes"])
    if len(names) != 70 or any(len(city_ids[name]) != 1 for name in names):
        raise ValueError("Housing source must map one-to-one to 70 cities")
    months = []
    rows = {city_ids[name][0]: [] for name in sorted(names)}
    for month in source:
        new, resale = month["newHomes"], month["resale"]
        if set(new) != names or set(resale) != names:
            raise ValueError(f"Housing coverage changed for {month['period']}")
        if not month["sourceUrl"].startswith("https://www.stats.gov.cn/"):
            raise ValueError("Expected NBS source")
        months.append([month["period"], month["released"], month["sourceUrl"]])
        for name in names:
            cells = new[name] + resale[name]
            if len(cells) != 4 or any(type(value) not in (int, float) or value <= 0 for value in cells):
                raise ValueError(f"Invalid housing row for {name} in {month['period']}")
            rows[city_ids[name][0]].append(cells)
    data = {"months": months, "rows": rows}
    write_json(resource_source("city-housing"), data)
    return data


def put_catalog_item(catalog, key, item):
    if existing := next((row for row in catalog["items"] if row["id"] == key), None):
        existing.update(item)
    else:
        catalog["items"].append({"id": key, "asset": key + ".json", **item})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("municipal_workbook", type=Path)
    parser.add_argument("housing_monthly_tables", type=Path)
    args = parser.parse_args()
    regional = read_bin("regions")
    regions = {row["id"]: row for row in regional["regions"]}
    catalog = json.loads(resource_source("catalog").read_bytes())
    municipal = build_municipal(args.municipal_workbook, regions)
    housing = build_housing(args.housing_monthly_tables, regions)
    update_counties(regions)
    put_catalog_item(catalog, "city-municipal", {
        "title": "城市市政公用设施水平",
        "scope": f"2025 年 · 原表 {municipal['sourceCount']} 个市级和功能区条目，图志匹配 {len(municipal['rows'])} 个，6 项指标。",
        "notes": "城市建设统计口径。保留原表空项，未能匹配图志区划的城市单列于派生数据。",
        "source": CITY_SOURCE,
    })
    put_catalog_item(catalog, "city-housing", {
        "title": "70 城住宅销售价格指数",
        "scope": "2024 年 11 月—2026 年 10 月 · 连续 24 期，70 城。",
        "notes": "新建商品住宅和二手住宅的环比、同比指数。保留逐月原表及发布日期。调查范围为市辖区。",
        "source": {**HOUSING_SOURCE, "url": housing["months"][-1][2]},
    })
    disaster = json.loads(resource_source("disaster-cases-2025").read_bytes())
    source = disaster["sources"][0]
    put_catalog_item(catalog, "disaster-cases-2025", {
        "title": "2025 年典型自然灾害",
        "scope": f"应急管理部公布的 {len(disaster['cases'])} 起典型灾害",
        "notes": "保留原通报的范围、合计和数值精度，地图标示通报明确列出的省级地区。",
        "source": {"name": source["title"], "publisher": source["creator"], "url": source["url"]},
    })
    catalog["release"] = "第三十九版"
    write_json(resource_source("catalog"), catalog)
    publish()
    print(f"Municipal rows mapped: {len(municipal['rows'])}/{municipal['sourceCount']}")


if __name__ == "__main__":
    with build_lock():
        main()
