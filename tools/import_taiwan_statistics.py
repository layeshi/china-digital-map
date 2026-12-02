"""Import published Taiwan tables into the web and mini-program source assets.

Input filenames and official publication pages are declared alongside the readers.
Uses openpyxl and Poppler's pdftotext, then builds both editions.
"""

import argparse
from collections import defaultdict
import csv
import gzip
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import re
import subprocess
from xml.etree import ElementTree

from openpyxl import load_workbook

from build_region_blocks import write_gzip
from build_registered_data import build_lock, publish
from data_resources import ROOT, definition_source, resource_source


TAIWAN = 710000
DGBAS = "行政院主计总处"
NDC = "国家发展委员会"
SCOPE = "按图志现有区划收录台湾 20 个县市。台湾合计仅在原表范围与这 20 个县市一致时列报，户籍专题另有注明的汇总算法。"


def source(title, url, publisher):
    return dict(title=title, url=url, publisher=publisher)


POP = source("都市及区域发展统计汇编 1-1 · 2024 年土地、户籍人口和年龄",
             "https://data.gov.tw/dataset/6326", NDC)
DISTRICTS = source("各乡镇市区人口密度 · 114 年（2025）",
                   "https://data.gov.tw/dataset/8410", "内政部户政司")
RESIDENT_URL = "https://www.dgbas.gov.tw/News_Content.aspx?n=3602&s=235805"
RESIDENT = source("115 年 1 月 1 日常住人口统计 · 附表 3", RESIDENT_URL, DGBAS)
RESIDENT_AGE = source("115 年 1 月 1 日常住人口统计 · 附表 5", RESIDENT_URL, DGBAS)
LABOR = source("人力资源调查重要指标 · 县市别", "https://data.gov.tw/dataset/33442", DGBAS)
EDUCATION = source("各级学校县市别学生人数", "https://data.gov.tw/dataset/40121", "教育部统计处")
HEALTH = source("114 年医事机构服务量各县市统计表",
                "https://dep.mohw.gov.tw/DOs/cp-5099-87297-113.html", "卫生福利部统计处")
HOUSING = source("都市及区域发展统计汇编 6-1-3 · 住宅支出",
                 "https://data.gov.tw/dataset/6507", NDC)
INDUSTRY = source("110 年工業及服務業普查市縣別統計結果 · 表 1—3",
                  "https://www.stat.gov.tw/News_Content.aspx?n=3703&s=232166", DGBAS)


def load_asset(key):
    return json.loads(gzip.decompress(resource_source(key).read_bytes()))


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def clean(name):
    return re.sub(r"\s+", "", name or "").replace("台", "臺")


def csv_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.reader(stream))


def number(raw):
    if isinstance(raw, str):
        raw = raw.strip().replace(",", "")
    if raw in (None, "", "-", "—", "…"):
        return None
    value = float(raw)
    if not isfinite(value):
        raise ValueError(f"Invalid table value {raw!r}")
    return int(value) if value.is_integer() else value


def column(key, label, unit, decimals=0, section=None, reference=None):
    field = dict(baseKey=key, name=label, unit=unit, decimals=decimals)
    if section:
        field["section"] = section
    if reference:
        field["source"] = reference
    return field


def add_edition(data, mode, year, label, columns, records):
    if any(len(values) != len(columns) for values in records.values()):
        raise ValueError(f"Unexpected field count in {mode} {year}")
    keys = []
    for field in columns:
        key = f"{mode}{field['baseKey']}{year}"
        keys.append(key)
        data["columns"].append({**field, "key": key, "year": year, "periodLabel": label})
    for code, values in records.items():
        data["rows"].setdefault(code, {}).update(zip(keys, (number(value) for value in values)))
    data["years"].append(year)


def dataset(reference, *notes):
    return dict(source=reference, notes=[*notes, SCOPE], columns=[], rows={}, years=[])


def match_rows(rows, names, expected, summary_name=None):
    matched = {}
    for name, values in rows:
        name = clean(name)
        code = str(TAIWAN) if summary_name == name else names.get(name)
        if code is None:
            continue
        if code in matched:
            raise ValueError(f"Duplicate source row for {name}")
        matched[code] = values
    want = expected | ({str(TAIWAN)} if summary_name else set())
    if matched.keys() != want:
        raise ValueError(f"Missing source rows: {want - matched.keys()}")
    return matched


def registered(path, names, expected):
    note = ("户籍人口按设籍地登记。2025 年人口和土地面积由户政司的 358 个乡镇市区原表汇总，"
            "人口密度用汇总人口除以汇总土地面积，未取各区密度的算术平均。")
    data = dataset(DISTRICTS, note, "2024 年户籍、年龄和面积取县市原表。两年面积分别按各自原表发布精度记录。")
    core = [
        column("Population", "年底户籍人口", "人"),
        column("Land", "统计土地面积", "平方公里", 4),
        column("Density", "户籍人口密度", "人/平方公里", 2),
    ]
    fields_2024 = core + [
        column("Households", "年底户籍户数", "户"),
        column("HouseholdSize", "平均每户人口", "人/户", 2),
        column("Children", "0–14 岁户籍人口", "人", section="年龄结构"),
        column("WorkingAge", "15–64 岁户籍人口", "人", section="年龄结构"),
        column("Senior", "65 岁及以上户籍人口", "人", section="年龄结构"),
        column("SeniorShare", "65 岁及以上户籍人口占比", "%", 2, "年龄结构"),
        column("Dependency", "扶养比", "%", 2, "年龄结构"),
    ]
    table = csv_rows(path / "pop.csv")
    headers = ("年底人口數", "土地面積", "人口密度", "年底戶數", "戶量",
               "年齡0~14歲", "年齡15~64歲", "年齡65歲以上", "年齡65歲以上百分比", "扶養百分比")
    indices = [table[0].index(header) for header in headers]
    rows = ((r[1], [r[index] for index in indices]) for r in table[1:] if r[0] == "2024")
    values_2024 = match_rows(rows, names, expected, "臺灣地區")
    add_edition(data, "taiwanRegistered", 2024, "2024 年底 · 民国 113 年",
                [{**field, "source": POP} for field in fields_2024], values_2024)

    district_rows = csv_rows(path / "district-pop.csv")
    if district_rows[0] != ["statistic_yyy", "site_id", "people_total", "area", "population_density"]:
        raise ValueError("Unexpected household registration table")
    places = defaultdict(list)
    seen = set()
    for year, raw_name, population, area, _ in district_rows[2:]:
        name = clean(raw_name)
        if name[:3] not in names:
            continue
        if year != "114" or name in seen or not name.endswith(("區", "鎮", "鄉", "市")):
            raise ValueError(f"Unexpected district: {raw_name}")
        seen.add(name)
        places[names[name[:3]]].append((int(population), float(area)))
    if len(seen) != 358 or places.keys() != expected:
        raise ValueError("2025 district table does not cover all 358 mapped townships")
    rows = {code: [sum(p for p, _ in items), round(sum(a for _, a in items), 4)]
            for code, items in places.items()}
    rows[str(TAIWAN)] = [sum(row[0] for row in rows.values()), round(sum(row[1] for row in rows.values()), 4)]
    values_2025 = {code: [population, area, round(population / area, 4)]
                   for code, (population, area) in rows.items()}
    if values_2025["TW-65000"][0] != 4044831 or values_2025[str(TAIWAN)][0] != 23146198:
        raise ValueError("2025 registration totals do not match the official release")
    add_edition(data, "taiwanRegistered", 2025, "2025 年底 · 民国 114 年", core, values_2025)
    return data


def resident(path, names, expected):
    data = dataset(RESIDENT,
                   "2024—2026 年为主计总处各年 1 月 1 日常住人口统计，2026 年为原表初步统计。",
                   "人口以原表千人为单位。原表总计包含金门、连江，因此本专题只列出可定位的台湾 20 个县市。")
    totals = load_workbook(path / "resident.xlsx", read_only=True, data_only=True)
    history = list(totals["表3"].values)
    if history[3][8:11] != ("113年", "114年", "115年"):
        raise ValueError("Unexpected resident population years")
    age_book = load_workbook(path / "resident-age.xlsx", read_only=True, data_only=True)
    age_rows = list(age_book["表5"].values)
    counts = match_rows(((r[0], r[1:6]) for r in age_rows[6:34]), names, expected)
    shares = match_rows(((r[0], r[2:5]) for r in age_rows[36:64]), names, expected)
    total = column("Population", "常住人口", "千人")
    for index, year in enumerate(range(2024, 2027), start=8):
        rows = match_rows(((r[0], [r[index]]) for r in history[6:]), names, expected)
        fields = [total]
        if year == 2026:
            if any(rows[code][0] != counts[code][0] for code in expected):
                raise ValueError("Resident population tables disagree")
            fields += [
                column("Children", "未满 15 岁常住人口", "千人", section="年龄结构", reference=RESIDENT_AGE),
                column("WorkingAge", "15–64 岁常住人口", "千人", section="年龄结构", reference=RESIDENT_AGE),
                column("Senior", "65 岁及以上常住人口", "千人", section="年龄结构", reference=RESIDENT_AGE),
                column("ChildShare", "未满 15 岁常住人口占比", "%", 1, "年龄结构", RESIDENT_AGE),
                column("WorkingAgeShare", "15–64 岁常住人口占比", "%", 1, "年龄结构", RESIDENT_AGE),
                column("SeniorShare", "65 岁及以上常住人口占比", "%", 1, "年龄结构", RESIDENT_AGE),
            ]
            rows = {code: values + list(counts[code][1:4]) + list(shares[code]) for code, values in rows.items()}
        add_edition(data, "taiwanResident", year, f"{year} 年 1 月 1 日 · 民国 {year-1911} 年", fields, rows)
    return data


def labor(path, names, expected):
    data = dataset(LABOR, "人力资源调查按 15 岁及以上民间人口办理。劳动参与率以该人群为分母，失业率以劳动力为分母。")
    fields = [
        ("Participation", "劳动参与率", "Labor_force_participation_rate_Total"),
        ("ParticipationMale", "男性劳动参与率", "Labor_force_participation_rate_Male"),
        ("ParticipationFemale", "女性劳动参与率", "Labor_force_participation_rate_Female"),
        ("Unemployment", "失业率", "Unemployment_rate_Total"),
        ("UnemploymentMale", "男性失业率", "Unemployment_rate_Male"),
        ("UnemploymentFemale", "女性失业率", "Unemployment_rate_Female"),
        ("EmploymentShare", "15 岁及以上民间人口就业比例",
         "就業者_占15歲以上民間人口之比率"),
    ]
    for year in range(2022, 2026):
        root = ElementTree.parse(path / f"work-{year}.xml").getroot()
        records = []
        for row in root:
            cells = {entry.tag.removesuffix("_百分比"): entry.text for entry in row}
            name = row[0].text.strip().split()[0]
            values = [next(value for tag, value in cells.items()
                           if tag.endswith("_" + field) or tag.startswith(field + "_"))
                      for _, _, field in fields]
            records.append((name, values))
        add_edition(data, "taiwanLabor", year, f"{year} 年 · 民国 {year-1911} 年",
                    [column(key, label, "%", 2) for key, label, _ in fields],
                    match_rows(records, names, expected, "臺灣地區"))
    return data


def education(path, names, expected):
    data = dataset(EDUCATION,
                   "按学校所在地统计学生。大专校院跨县市的教学点计入实际所在地，学年按开学年份标注。")
    table = csv_rows(path / "education.csv")
    fields = [
        ("Preschool", "幼儿园学生", "幼兒園[人]"),
        ("Primary", "国民小学学生", "國小[人]"),
        ("Junior", "国民中学学生", "國中[人]"),
        ("SeniorGeneral", "高中普通科学生", "高級中等學校-普通科[人]"),
        ("SeniorVocational", "高中专业群科学生", "高級中等學校-專業群科[人]"),
        ("Tertiary", "大专校院学生（按实际教学地）", "大專校院(跨縣市教學計入所在地縣市)[人]"),
    ]
    indices = [table[0].index(header) for _, _, header in fields]
    for year in range(2021, 2026):
        rows = ((r[1], [r[index] for index in indices]) for r in table[1:] if r[0] == str(year-1911))
        add_edition(data, "taiwanEducation", year, f"{year}–{year+1} 学年 · 民国 {year-1911} 学年",
                    [column(key, label, "人") for key, label, _ in fields],
                    match_rows(rows, names, expected))
    return data


def health(path, names, expected):
    data = dataset(HEALTH, "按机构所在县市统计。家数及病床取第 5 组表，机构执业人员取第 3 组表，医院服务量取第 1 组表。")
    book = load_workbook(path / "health.xlsx", read_only=True, data_only=True)
    groups = {
        5: [(1, "Facilities", "医疗院所数", "家", "机构与病床"),
            (2, "Hospitals", "医院数", "家", "机构与病床"),
            (3, "Clinics", "诊所数", "家", "机构与病床"),
            (4, "Beds", "医疗院所病床数", "床", "机构与病床"),
            (5, "GeneralBeds", "医院一般病床数", "床", "机构与病床"),
            (13, "IcuBeds", "医院加护病床数", "床", "机构与病床")],
        3: [(1, "Staff", "机构执业医事人员数", "人", "医事人力"),
            (2, "Doctors", "机构执业西医师数", "人", "医事人力"),
            (3, "ChineseMedicine", "机构执业中医师数", "人", "医事人力"),
            (4, "Dentists", "机构执业牙医师数", "人", "医事人力"),
            (11, "Nurses", "机构执业护理师数", "人", "医事人力")],
        1: [(6, "Discharges", "医院出院人次", "人次", "医院服务量"),
            (11, "Outpatient", "医院门诊人次", "人次", "医院服务量")],
    }
    rows = defaultdict(list)
    columns = []
    for group, fields in groups.items():
        group_rows = []
        for name in book.sheetnames:
            if not name.startswith(f"{group}."):
                continue
            sheet = book[name]
            lines = list(sheet.iter_rows(max_row=12, values_only=True))
            county = next((r for r in lines if clean(r[0]) in names), None)
            if county is not None:
                group_rows.append((county[0], [county[index] for index, *_ in fields]))
        for code, values in match_rows(group_rows, names, expected).items():
            rows[code].extend(values)
        columns.extend(column(key, label, unit, section=section) for _, key, label, unit, section in fields)
    if rows["TW-63000"][:6] != [4028, 36, 3992, 26121, 14432, 1196]:
        raise ValueError("Taipei facility and bed figures do not match table 5.01")
    add_edition(data, "taiwanHealth", 2025, "2025 年 · 民国 114 年", columns, rows)
    return data


def housing(path, names, expected):
    data = dataset(HOUSING, "采用《都市及区域发展统计汇编》2024 年住宅支出原表。住宅支出按每户全年新台币列报，房价所得比保留原表年度值。")
    table = csv_rows(path / "housing.csv")
    if table[0][2:] != ["平均每戶全年住宅支出", "住宅支出占家庭支出", "房價所得比"]:
        raise ValueError("Unexpected housing indicators")
    rows = ((r[1], r[2:]) for r in table[1:] if r[0] == "2024")
    add_edition(data, "taiwanHousing", 2024, "2024 年 · 民国 113 年", [
        column("Expenses", "平均每户全年住宅支出", "新台币"),
        column("ExpenseShare", "住宅支出占家庭支出", "%", 2),
        column("PriceIncome", "房价所得比", "倍", 4),
    ], match_rows(rows, names, expected, "臺灣地區"))
    return data


def industry(path, names, expected):
    data = dataset(INDUSTRY, "工厂、门店、分公司等营业处所各计一个场所单位。生产总额为工商普查产出，金额为当年价格、百万新台币。",
                   "五年变动率以原表 2016 年为比较基期。多场所企业的产出按普查方法分摊到各地场所。")
    pages = subprocess.check_output(["pdftotext", "-layout", str(path / "industry.pdf"), "-"], text=True).split("\f")
    rows = defaultdict(list)
    columns = []
    fields = [("Places", "年底场所单位数", "家"), ("Staff", "年底从业员工数", "人"),
              ("Production", "全年生产总额", "百万新台币")]
    for index, (key, label, unit) in enumerate(fields, start=1):
        heading = rf"表\s*{index}\s+工業及服務業場所單位"
        page, = (page for page in pages if re.match(heading, page.lstrip()))
        records = []
        for line in page.splitlines():
            parts = re.split(r"\s{2,}", line.strip())
            if len(parts) == 5:
                records.append((parts[0], [parts[1].replace(" ", ""), parts[3]]))
        for code, values in match_rows(records, names, expected, "臺灣地區").items():
            rows[code].extend(values)
        columns.extend([column(key, label, unit), column(key + "Change", label + "五年变动率", "%", 1)])
    add_edition(data, "taiwanIndustry", 2021, "2021 年普查 · 民国 110 年", columns, rows)
    return data


TOPICS = (
    ("taiwanRegistered", "台湾县市户籍人口", "2024—2025 年末", "Population", registered),
    ("taiwanResident", "台湾县市常住人口", "2024—2026 年初", "Population", resident),
    ("taiwanLabor", "台湾县市劳动就业", "2022—2025 年", "Unemployment", labor),
    ("taiwanEducation", "台湾县市教育", "2021—2025 学年", "Primary", education),
    ("taiwanHealth", "台湾县市医疗资源", "2025 年", "Beds", health),
    ("taiwanHousing", "台湾县市住房负担", "2024 年", "PriceIncome", housing),
    ("taiwanIndustry", "台湾县市工商业普查", "2021 年", "Production", industry),
)


def build(path):
    regions = load_asset("regions")
    by_id = {str(region["id"]): region for region in regions["regions"]}
    names = {
        clean(region["name"].translate(str.maketrans("东县园义云兰莲", "東縣園義雲蘭蓮"))): str(region["id"])
        for region in regions["regions"] if region["parent"] == TAIWAN
    }
    expected = set(names.values())
    if len(expected) != 20:
        raise ValueError("The atlas must map one-to-one to the 20 Taiwan counties and cities")

    topic_path = definition_source("local-service-indicators")
    declarations = json.loads(topic_path.read_bytes())
    registry = json.loads((ROOT / "datasets/registry.json").read_bytes())
    dataset = next(d for d in registry["datasets"] if d["id"] == "topicIndicators")
    provenance_path = ROOT / dataset["provenance"]
    provenance = json.loads(provenance_path.read_bytes())
    topics = declarations["localServiceTopics"]
    old_keys = {key for mode, *_ in TOPICS for key in topics.get(mode, {}).get("keys", ())}
    indicator_rows = declarations["localServiceIndicatorRows"]
    indicator_rows[:] = [row for row in indicator_rows if row[0] not in old_keys]
    notes = declarations["localServiceMetricNotes"]
    for key in old_keys:
        notes.pop(key, None)
        provenance["rules"].pop(key, None)
    tables = load_asset("local-services")
    total_fields = 0
    total_values = 0
    for mode, title, period, default, read in TOPICS:
        data = read(path, names, expected)
        reference = data["source"]
        tables[mode] = data
        edition = data["years"][-1]
        keys = [field["key"] for field in data["columns"]]
        total_fields += len({field["baseKey"] for field in data["columns"]})
        total_values += sum(sum(value is not None for value in data["rows"][code].values()) for code in expected)
        topics[mode] = dict(
            scope=TAIWAN, allLevels=True, recordSources=True, family="local-services",
            label=title, heading=title, period=period, levels=["county", "province"],
            summaryId=TAIWAN if str(TAIWAN) in data["rows"] else None,
            defaultKey=f"{mode}{default}{edition}", keys=keys, exportLabel=title,
            levelLabels={"county": "县市", "province": "台湾合计"},
        )
        for field in data["columns"]:
            key = field["key"]
            raw = field.get("source", reference)
            source_id = f"taiwan-statistics-{sha256(compact(raw).encode()).hexdigest()[:12]}"
            provenance["sources"][source_id] = dict(name=raw["title"], url=raw["url"], owner=raw["publisher"])
            provenance["rules"][key] = {"source": source_id}
            values = []
            for code, row in data["rows"].items():
                value = row.get(key)
                if value is None:
                    continue
                if code in expected:
                    values.append(value)
            if len(values) != len(expected):
                raise ValueError(f"Incomplete county coverage for {key}: {len(values)}/{len(expected)}")
            values.sort()
            breaks = sorted({values[len(values) * i // 5] for i in range(1, 5)})
            indicator_rows.append([key, "taiwanStatistics", field["name"], field["unit"], field["periodLabel"],
                                   {"province": breaks, "county": breaks}])
            notes[key] = " ".join(data["notes"])
        print(f"{title}: {len(keys)} 列，{len(expected)} 个县市")
    topic_path.write_text(compact(declarations) + "\n")
    provenance_path.write_text(compact(provenance) + "\n")
    write_gzip(resource_source("local-services"), tables)
    catalog_path = resource_source("catalog")
    catalog = json.loads(catalog_path.read_bytes())
    atlas = next(item for item in catalog["items"] if item["id"] == "local-services")
    atlas["title"] = "市县公共服务与地方统计"
    extension = f" 台湾专题覆盖图志内 20 个县市，新增 {len(TOPICS)} 专题、{total_fields} 类指标，含多期数据。"
    atlas["scope"] = re.sub(r" 台湾专题覆盖图志内.*?含多期数据。", "", atlas["scope"]) + extension
    atlas["notes"] = atlas["notes"].replace(
        "台湾家庭收支调查覆盖原表20个县市。",
        "台湾数据按当地原表收录家庭收支、户籍人口、常住人口、劳动就业、教育、医疗、住房负担和工商业普查。"
    )
    catalog_path.write_text(compact(catalog) + "\n")
    publish()
    print(f"共 {total_fields} 类指标，{total_values:,} 个县市指标数值")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_folder", type=Path)
    with build_lock():
        build(parser.parse_args().source_folder)
