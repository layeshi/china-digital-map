"""Cache public county-level decision tables from the Jiangsu disclosure portal."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from urllib.parse import urlencode, urljoin, urlsplit
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
PORTAL = "https://yjsgk.jsczt.cn/"
PORTAL_HOST = urlsplit(PORTAL).netloc
DOCUMENT_TYPES = {".pdf", ".xls", ".xlsx", ".doc", ".docx", ".zip"}


def request_bytes(path, data=None):
    url = urljoin(PORTAL, path)
    if (urlsplit(url).scheme, urlsplit(url).netloc) != ("https", PORTAL_HOST):
        raise ValueError("Attachment is outside the public disclosure portal")
    headers = {"User-Agent": "Mozilla/5.0", "Referer": PORTAL}
    if data:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    request = Request(url, data=urlencode(data).encode() if data else None, headers=headers)
    with urlopen(request, timeout=24) as response:
        return response.read()


def response_data(path, data=None):
    response = json.loads(request_bytes(path, data))
    if response["code"] != 200:
        raise ValueError(f"Portal response code {response['code']}")
    return response["data"]


def cache_region(district, year, output):
    name, portal_code = district["chnldesc"], district["areacode"]
    code = int(portal_code[:6])
    cache = output / str(year) / str(code)
    cache.mkdir(parents=True, exist_ok=True)
    result = {"code": code, "name": name, "year": year, "attachments": []}
    for category in ("19", "18"):
        publications = response_data("api/yjsgk/findDataByFileType", {
            "fileType": category, "areaCode": portal_code, "year": year,
        })
        for publication in publications:
            identifier = publication["metaDataId"]
            locator = f"{PORTAL}#/detailsPage?id={identifier}&classinfoid={category}&year={year}"
            if str(publication["yearstr"]) != str(year) or publication["areacode"] != portal_code:
                raise ValueError("Publication year or region differs from the request")
            for item in publication["fileList"]:
                extension = Path(item["appdesc"]).suffix.lower()
                if extension not in DOCUMENT_TYPES:
                    continue
                destination = cache / f"{identifier}-{item['fileid']}{extension}"
                entry = {"title": publication["title"], "attachment": item["appdesc"], "url": locator,
                         "path": str(destination.relative_to(output))}
                try:
                    if not destination.exists():
                        content = request_bytes(item["appfile"])
                        if extension == ".pdf" and not content.startswith(b"%PDF"):
                            raise ValueError("Attachment response is not a PDF")
                        destination.write_bytes(content)
                except (OSError, ValueError) as error:
                    entry["error"] = f"{type(error).__name__}: {getattr(error, 'code', str(error))}"
                result["attachments"].append(entry)
        if any("error" not in entry for entry in result["attachments"]):
            break
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("year", type=int)
    parser.add_argument("--output", type=Path, default=ROOT / "work/fiscal/jiangsu-disclosure")
    parser.add_argument("--coverage", type=Path, help="Retrieve only counties with a missing tax amount")
    parser.add_argument("--workers", type=int, choices=range(1, 5), default=3)
    args = parser.parse_args()
    tree = response_data(f"api/wcmchannel/findxzqh?year={args.year}&openType=js")
    districts = [district for city in tree["child"] for district in city.get("child", [])]
    if args.coverage:
        coverage = json.loads(args.coverage.read_text())
        region = next(r for r in coverage[str(args.year)]["mainlandCountyCoverageByProvince"] if r["code"] == 320000)
        missing = set(region["missingTaxAmountCodes"])
        districts = [district for district in districts if int(district["areacode"][:6]) in missing]

    def retrieve(district):
        try:
            return cache_region(district, args.year, args.output)
        except (OSError, ValueError) as error:
            return {"code": int(district["areacode"][:6]), "name": district["chnldesc"],
                    "year": args.year, "attachments": [], "error": f"{type(error).__name__}: {error}"}

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(retrieve, districts))
    args.output.mkdir(parents=True, exist_ok=True)
    manifest = args.output / f"{args.year}-manifest.json"
    manifest.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n")
    downloaded = sum(any("error" not in entry for entry in row["attachments"]) for row in results)
    print(f"{args.year}: {downloaded}/{len(results)} districts with downloadable decision documents · {manifest}")


if __name__ == "__main__":
    main()
