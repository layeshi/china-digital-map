"""Import the published OSAGE-China province and prefecture attribute tables."""

import argparse
from collections import defaultdict
import gzip
from hashlib import sha256
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SERVICE = "https://services1.arcgis.com/mLNdQKiKsj5Z5YMN/arcgis/rest/services"
ATLAS = "https://globaleast.org/osage/China/map_zh.html"
ARCHIVE = "https://doi.org/10.4231/ZN8M-KY34"
FIELDS = {
    "buddhist": "Buddhism",
    "taoist": "Daoism",
    "muslim": "Islam",
    "catholic": "Catholicis",
    "protestant": "Protestant",
}
TABLES = {
    "Province": (31, "6c5d8975ac215177299460ad78caa29deab6e9fac36343e5aa3b0b1ffaf2b608"),
    "Prefecture": (341, "bc4b088c029f0ce6de0bba25aaef0b102588f330d15ad76e24b65287d743815c"),
}
# These source rows have no independent city polygon in the atlas.
NON_CITY = {
    ("北京市", "北京市"), ("天津市", "天津市"), ("重庆市", "重庆市"),
    ("上海市", "上海市辖区"), ("上海市", "上海市辖县"),
    ("新疆维吾尔自治区", "新疆维吾尔自治区直辖行政单位"),
    ("海南省", "海南省直辖行政单位"), ("湖北省", "湖北省直辖行政单位"),
}


def observations(directory):
    with gzip.open(ROOT / "datasets/resources/regions.bin") as source:
        regions = {row["id"]: row for row in json.load(source)["regions"]}
    provinces = {row["short"]: row["id"] for row in regions.values() if row["level"] == "province"}
    cities = {(regions[row["parent"]]["name"], row["name"]): row["id"]
              for row in regions.values() if row["level"] == "city"}
    sources, rows = {}, []
    for table, (expected_count, expected_hash) in TABLES.items():
        body = (directory / f"{table}-rows.json").read_bytes()
        if sha256(body).hexdigest() != expected_hash:
            raise ValueError(f"Unexpected OSAGE snapshot for {table}")
        payload = json.loads(body)
        features = [feature["attributes"] for feature in payload["features"]]
        distinct_ids = {feature["FID"] for feature in features}
        if payload.get("exceededTransferLimit") or len(features) != expected_count or len(distinct_ids) != expected_count:
            raise ValueError(f"Incomplete or duplicate records in {table}")
        sources[table] = {
            "title": f"中国宗教在线地图 · {'省级' if table == 'Province' else '地市级'}场所汇总",
            "publisher": "普渡大学普世东亚宗教研究中心",
            "url": f"{SERVICE}/{table}/FeatureServer/0",
            "map": ATLAS,
            "archive": ARCHIVE,
            "archiveLicense": "https://creativecommons.org/publicdomain/zero/1.0/",
            "sha256": expected_hash,
            "tableLocator": f"{table} 图层，按地区名称查询。下载含源表 FID",
        }
        grouped = defaultdict(list)
        for feature in features:
            province = feature["Prov_CH"].strip()
            if table == "Province":
                code = provinces[province]
            else:
                city = feature["Pref_CH"].strip()
                if (province, city) in NON_CITY:
                    continue
                # The former Laiwu prefecture was incorporated into Jinan in 2019.
                code = cities[province, "济南市" if (province, city) == ("山东省", "莱芜市") else city]
            grouped[code].append(feature)
        if len(grouped) != (31 if table == "Province" else 332):
            raise ValueError(f"Unexpected matched coverage for {table}")
        for code, group in sorted(grouped.items()):
            for feature in group:
                if any(type(feature[key]) is not int or feature[key] < 0 for key in FIELDS.values()):
                    raise ValueError(f"Invalid site count in {table} FID {feature['FID']}")
            fids = "、".join(str(feature["FID"]) for feature in group)
            values = {field: sum(feature[key] for feature in group) for field, key in FIELDS.items()}
            rows.append({"code": code, "year": 2004, "scope": "sites", "status": "published",
                         "source": table, "locator": f"{table} FID {fids}",
                         "total": sum(values.values()), **values})
    return sources, rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshots", type=Path, help="Folder containing Province-rows.json and Prefecture-rows.json")
    args = parser.parse_args()
    sources, rows = observations(args.snapshots)
    path = ROOT / "datasets/religion.json"
    column_lines = ",\n".join("    " + json.dumps(row, ensure_ascii=False) for row in rows)
    path.write_text(
        '{\n  "sources": ' + json.dumps(sources, ensure_ascii=False) + ',\n  "rows": [\n'
        + column_lines + "\n  ]\n}\n", encoding="utf-8",
    )
    print(f"OSAGE-China: {len(rows)} matched observations")
