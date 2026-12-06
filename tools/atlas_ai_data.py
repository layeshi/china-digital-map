"""Generate portable offline atlas columns for both the map and the isolated WeChat AI runtime."""
import base64
import gzip
import json
import re
import subprocess
from collections import defaultdict
from pathlib import Path


def packed(value):
    raw = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    compressed = subprocess.check_output(["libdeflate-gzip", "-12", "-c"], input=raw)
    return base64.b64encode(compressed).decode()


def polygon(path):
    return [[(float(x), float(y)) for x, y in re.findall(r"[ML]([-.\d]+),([-.\d]+)", part)]
            for part in re.findall(r"M[^M]+", path)]


def inside(x, y, rings):
    hit = False
    for ring in rings:
        for (a,b),(c,d) in zip(ring, ring[1:]+ring[:1]):
            if (b>y) != (d>y) and x < (c-a)*(y-b)/(d-b)+a:
                hit = not hit
    return hit


def generate(source, bundles):
    def load(path):
        return json.loads(gzip.decompress(path.read_bytes()))
    idx = load(source / "regions-index.bin")
    regions = {r["id"]:r.copy() for r in idx["regions"]}
    for p in sorted((source/"region-data").glob("*.bin")):
        for rec in load(p):
            regions[rec["id"]].update(rec)
    # Match RegionStore.setEmploymentMetrics, including its completeness check.
    for r in regions.values():
        pr=r.get("profile") or {}
        counts=pr.get("industry") or []
        total=pr.get("industrySample") or 0
        if total>0 and sum(v or 0 for v in counts)==total:
            for field,ix in {"agricultureJobs":[0],"manufacturing":[2],"knowledgeJobs":[8,12,15]}.items():
                r.setdefault("metrics",{})[field]=100*sum((counts[i] or 0) for i in ix if i<len(counts))/total
    core = bundles["regionalCore"]
    src = {**core["sources"], **idx["economySources"]}
    source_keys = sorted(set(src) | {s for r in regions.values() for s in r.get("localSources",{}).values()})
    sid = {v:i for i,v in enumerate(source_keys)}
    props = sorted({k for r in regions.values() for k in r.get("metrics",{})} |
                   {k for r in regions.values() for k in r.get("localSources",{})})
    propidx = {k:i for i,k in enumerate(props)}
    blocks = defaultdict(list)
    geo = []
    codes = {}
    for r in regions.values():
        group = r.get("block","province")
        blocks[group].append(r)
        h = (r.get("profile") or {}).get("populationHistory") or []
        geo.append([r["id"],r["parent"],r["level"],r["name"],r["short"],group,
                    *(h[:2] if r["level"]=="city" or r["id"] in (110000,120000,310000,500000) else [])])
        codes[r["id"]]=r
    blobs = {}
    for group,rows in blocks.items():
        parts=[]
        for field in ("metrics","localSources"):
            cols=defaultdict(list)
            for i,r in enumerate(rows):
                for k,v in r.get(field,{}).items():
                    cols[propidx[k]].append((i, sid[v] if field=="localSources" else v))
            parts.append({k:[True,*[v for _,v in col]] if len(col)==len(rows) else
                          [a for pair in col for a in pair] for k,col in cols.items()})
        blobs[group]=packed([[r["id"] for r in rows],*parts])
    roster = {topic["listingKey"] for k,items in bundles.items() if k.endswith("Topics")
              for topic in items.values() if topic.get("listingKey")}
    coverage = defaultdict(lambda:defaultdict(int))
    for r in regions.values():
        for k,v in r.get("metrics",{}).items():
            if type(v) in (int,float): coverage[k][r["level"]]+=1
    specs = {}
    for row in [*core["rows"],*(r for k,v in bundles.items() if k.endswith("IndicatorRows") for r in v)]:
        key,group,name,unit,year,*rest=row
        prop=row[6] if len(row)>6 and row[6] else key
        specs[key]=[group,name,unit,year,prop,core.get("sourceRules",{}).get(key),key in roster,coverage[prop]]
    groups={k:v["name"] for k,v in {**core["groups"],**bundles.get("registeredGroups",{})}.items()}
    geo_shapes = defaultdict(list)
    for r in regions.values():
        if r.get("path") and r.get("bounds"):
            geo_shapes[r["level"]].append((r["id"],r["bounds"],polygon(r["path"])))
    def locate(x,y,levels=('county','city','province')):
        for lev in levels:
            matches=[i for i,(l,t,r,b),rings in geo_shapes[lev] if l<=x<=r and t<=y<=b and inside(x,y,rings)]
            if len(matches)==1:return matches[0]
        return None
    civil=json.loads((source/"civil.json").read_bytes())
    air=[[p["id"],p["name"],p.get("code"),locate(*p["position"]),p["lon"],p["lat"]]
         for p in civil["points"] if p["kind"]=="air"]
    quakes=load(source/"earthquakes.bin")
    events=[]
    for row in quakes["events"]:
        e=dict(zip(quakes["fields"],row))
        reg=e["county"] if isinstance(e["county"],int) and e["county"] in codes else locate(e["x"],e["y"],("city","province"))
        events.append([e["id"],e["time"],e["mag"],e["magType"],reg,e["depth"],e["lon"],e["lat"]])
    blobs.update(geo=packed(geo),meta=packed([props,source_keys,specs,groups]),sources=packed({k: [v.get("name") or v.get("title") or k, v.get("url")]
                                for k, v in src.items()}),
                 air=packed([civil["airSources"],air]),quake=packed([quakes["sources"][0]["url"],events]))
    return ("// Generated by tools/atlas_ai_data.py. Each value is a gzip-compressed JSON table.\n"
            "module.exports = "+json.dumps(blobs,separators=(",",":"))+";\n").encode()


if __name__=="__main__":
    from build_miniprogram_data import SOURCE,MINIPROGRAM,read_indicator_bundles
    target=MINIPROGRAM/"ai/atlas/tables.js"
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_bytes(generate(SOURCE,read_indicator_bundles(SOURCE)))
    print(target.stat().st_size)
