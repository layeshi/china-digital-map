"""Merge the verified 2024 county income batch and report coverage by province."""

from collections import Counter, defaultdict
import csv
import gzip
from hashlib import sha256
import json
from pathlib import Path

from build_region_blocks import ASSETS, main as build_region_blocks, write_gzip

FIELDS = {"all": "incomeAll2024", "urban": "incomeUrban2024", "rural": "incomeRural2024"}
SOURCES = {
    "tonglu": (
        "《桐庐统计月报》杭州地区交流资料（十五、十六），印刷页 17–18，2024年累计",
        "https://zjjcmspublic.oss-cn-hangzhou-zwynet-d01-a.internet.cloud.zj.gov.cn/jcms_files/jcms1/web3024/site/attach/0/78782988efd54698b58dcf1f8e5bc40d.pdf",
        "桐庐县统计部门",
    ),
    "huzhou": (
        "《湖州城乡居民家庭人均收入》表 2，2024年分县区（元）",
        "https://zjzd.stats.gov.cn/huz/zwgk_441/xxgkml/dcsj_315_1_1/jdsj/202501/P020250123401128828585.pdf#page=1",
        "国家统计局湖州调查队",
    ),
    "shengsi": (
        "《嵊泗统计手册 2024》全年统计公报，印刷页 5",
        "https://zjjcmspublic.oss-cn-hangzhou-zwynet-d01-a.internet.cloud.zj.gov.cn/jcms_files/jcms1/web2518/site/attach/0/45bff06bcf2b4abaad87825b3a4bdc51.pdf",
        "嵊泗县统计局",
    ),
    "huangpi": (
        "《2024年黄陂区国民经济和社会发展统计公报》第十一节，居民生活和社会保障",
        "https://www.huangpi.gov.cn/fbjd_33/xxgkml/tjsj/sjgb/202512/P020251215388907031677.pdf",
        "武汉市黄陂区统计局",
    ),
}


def read_data(name):
    return json.loads(gzip.decompress((ASSETS / name).read_bytes()))


def main():
    regional = read_data("regions.bin")
    economy = read_data("county-economy.bin")
    dataset = economy["county2024"]
    regions = {row["id"]: row for row in regional["regions"]}
    total = Counter()
    scope = defaultdict(Counter)
    missing = []
    changes = []
    data_file = Path(__file__).parent / "data/county-income-2024.csv"
    with data_file.open(encoding="utf-8", newline="") as file:
        records = list(csv.DictReader(file))
    ids = [int(record["code"]) for record in records]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate county code in batch")
    for record, code in zip(records, ids):
        region = regions[code]
        if region["name"] != record["name"] or region["level"] != "county":
            raise ValueError(f"County mismatch in batch: {record['code']} {record['name']}")
        source_key = "county-income-2024-" + record["source"]
        name, url, owner = SOURCES[record["source"]]
        regional["economySources"][source_key] = dict(name=name, url=url, owner=owner)
        row = dataset["rows"].setdefault(str(code), {col["key"]: None for col in dataset["columns"]})
        for field, key in FIELDS.items():
            if not record[field]:
                continue
            value = int(record[field])
            old = region["metrics"].get(key)
            if row[key] != old:
                raise ValueError(f"County assets differ on {code} {key}")
            if old == value:
                continue
            changes.append((code, region["name"], key, old, value, url))
            region["metrics"][key] = row[key] = value
            region.setdefault("localSources", {})[key] = source_key
    dataset["scopeSources"]["330000"] = {
        "title": "浙江 2024 年县级居民收入 · 本批收录杭州、湖州和嵊泗县",
        "publisher": "地方统计部门",
        "url": SOURCES["tonglu"][1],
    }
    for region in regions.values():
        if region["level"] != "county":
            continue
        province = regions[region["parent"]]
        while province["parent"] is not None:
            province = regions[province["parent"]]
        count = scope[province["name"]]
        count["counties"] += 1
        absent = [field for field in FIELDS.values() if region["metrics"].get(field) is None]
        if absent:
            missing.append((province["name"], region["id"], region["name"], " ".join(absent)))
        for field in FIELDS.values():
            count[field] += field not in absent
            total[field] += field not in absent
    if changes:
        write_gzip(ASSETS / "regions.bin", regional)
        write_gzip(ASSETS / "county-economy.bin", economy)
        build_region_blocks()
        catalog_path = ASSETS / "catalog.json"
        catalog = json.loads(catalog_path.read_text())
        for item in catalog["items"]:
            if item["asset"] in {"regions.bin", "county-economy.bin"}:
                content = (ASSETS / item["asset"]).read_bytes()
                item.update(bytes=len(content), sha256=sha256(content).hexdigest())
                if item["asset"] == "county-economy.bin":
                    item["scope"] = item["scope"].replace("23 个", "24 个")
        catalog_path.write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n")

    reports = ASSETS.parent.parent / "outputs"
    reports.mkdir(exist_ok=True)
    exports = {
        "县级收入覆盖率.csv": [("省级地区", "区县数", *FIELDS.values()), *(
            (province, count["counties"], *(count[field] for field in FIELDS.values()))
            for province, count in scope.items()
        )],
        "县级收入缺失清单.csv": [("省级地区", "区划代码", "地区", "缺失字段"), *missing],
        "县级收入本批变更.csv": [("区划代码", "地区", "字段", "原值", "新值", "出处"), *changes],
    }
    for name, rows in exports.items():
        if name == "县级收入本批变更.csv" and not changes and (reports / name).exists():
            continue
        with (reports / name).open("w", encoding="utf-8-sig", newline="") as output:
            csv.writer(output).writerows(rows)
    print(f"新增 {sum(row[3] is None for row in changes)} 个指标值，修订 {sum(row[3] is not None for row in changes)} 个")
    print(dict(total))


if __name__ == "__main__":
    main()
