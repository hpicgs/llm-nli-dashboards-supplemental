"""Extract the raw API bundle (raw/*.json.gz) into the data snapshot that the other parts read.

    python data/snapshot/extract_snapshot.py --date YYYY-MM-DD

Input  raw/snapshot_konjunktur_<date>.json.gz    the bundle that fetch_snapshot.mjs writes
Output konjunktur/csv/<downloadId>.csv           chart data exactly as served to the chart
       konjunktur/dashboards/<slug>.json         dashboard: indicators in display order, with headline,
                                                 KPI widgets, chart config (Highcharts options) and CSV path
       konjunktur/dashboards.json                sidebar order + metadata of all dashboards
       manifest.json                             sha256 + size of every file, fetch metadata

manifest_2026-10-13.json holds the same hashes for the snapshot of the study.
Uses the Python standard library only.
"""
import gzip, hashlib, json, os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
if "--date" not in sys.argv[:-1]:
    raise SystemExit("python data/snapshot/extract_snapshot.py --date YYYY-MM-DD")
DATE = sys.argv[sys.argv.index("--date") + 1]
SITES = {
    "konjunktur": {"base": "https://www.dashboard-konjunktur.de", "path": "/konjunktur"},
}


def jload(s):
    return json.loads(s) if isinstance(s, str) else s


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def attrs(topic):
    try:
        return json.loads(topic.get("additionalAttributes") or "{}")
    except json.JSONDecodeError:
        return {}


def resolve_series(cfg, header):
    """Pair each series with its CSV column the way the original pages do it:
    data.seriesMapping[k] belongs to the k-th series in order of the series' `index` option
    (array position is NOT the key). Also returns the legend/draw order and initial visibility."""
    series = cfg.get("series") or []
    mapping = (cfg.get("data") or {}).get("seriesMapping") or [{"x": 0, "y": i + 1} for i in range(len(series))]
    order = sorted(range(len(series)), key=lambda i: (series[i].get("index", i) if isinstance(series[i].get("index"), int) else i, i))
    rank = {i: k for k, i in enumerate(order)}
    chart_type = (cfg.get("chart") or {}).get("type", "line")
    out = []
    for i, s in enumerate(series):
        m = mapping[rank[i]] if rank[i] < len(mapping) else {"x": 0, "y": rank[i] + 1}
        out.append({
            "name": (s.get("custom") or {}).get("name") or s.get("name"),
            "legendOrder": rank[i] + 1,
            "csvColumn": header[m["y"]] if m["y"] < len(header) else None,
            "csvColumnIndex": m["y"],
            "xColumn": header[m.get("x", 0)] if header else None,
            "type": s.get("type") or chart_type,
            "yAxis": s.get("yAxis", 0),
            "visibleInitially": s.get("visible") is not False,
            "color": s.get("color"),
            "dashStyle": s.get("dashStyle"),
        })
    return out


def indicator_from_components(page, comps):
    ind = {"pageTitle": page.get("title"), "pageName": page.get("name"), "pageType": page.get("pageType"),
           "headline": None, "info": None, "widgets": [], "chart": None, "crossLink": None, "other": []}
    for c in comps:
        content = c.get("content")
        if c["type"] == "headline":
            h = jload(content)
            ind["headline"], ind["info"] = h.get("headline"), h.get("infoButtonText")
        elif c["type"] == "widget":
            for w in jload(content):
                w = dict(w)
                if isinstance(w.get("viewOptions"), str):
                    w["viewOptions"] = jload(w["viewOptions"])
                ind["widgets"].append(w)
        elif c["type"] == "chart":
            cfg = jload(content)
            dl = (cfg.get("data") or {}).get("fileDownloadRequestId")
            ind["chart"] = {"componentId": c.get("componentId") or c.get("id"),
                            "csv": f"csv/{dl}.csv" if dl else None,
                            "csvDownloadButton": c.get("isCSVDownloadable"),
                            "config": cfg}
        elif c["type"] == "crossLinks":
            ind["crossLink"] = {k: v for k, v in jload(content).items() if k in ("label", "slug", "href", "pageId")}
        else:
            ind["other"].append({"type": c["type"], "content": content})
    return ind


def extract(site):
    meta = SITES[site]
    bundle = json.load(gzip.open(os.path.join(HERE, "raw", f"snapshot_{site}_{DATE}.json.gz"), "rt", encoding="utf-8"))
    files = bundle["files"]
    out = os.path.join(HERE, site)
    shutil.rmtree(out, ignore_errors=True)
    nav = jload(files["nav.json"])
    tops = nav["navigationHome"] + nav["navigationContent"]

    index = {"site": site, "source": meta["base"] + meta["path"], "fetchedAt": bundle["fetchedAt"], "dashboards": []}
    used_csv = set()
    for order, t in enumerate(tops):
        slug, a = t["slug"], attrs(t)
        hier = sorted(jload(files[f"topics/{slug}.json"]), key=lambda h: h["orderIndex"])
        pages = jload(files[f"pages/{slug}.json"])
        # pages come back in request order (= hierarchy order); components separately
        comps = {c["id"]: c for c in jload(files[f"components/{slug}.json"])}
        assert len(pages) == len(hier), slug
        pairs = [(h, p, [comps[cid] for cid in p["componentIDs"] if cid in comps]) for h, p in zip(hier, pages)]
        indicators = []
        for h, p, comps in pairs:
            ind = {"id": h["referenceId"], "orderIndex": h["orderIndex"], "tileView": h.get("tileView")}
            ind.update(indicator_from_components(p, comps))
            if ind["chart"] and ind["chart"]["csv"]:
                used_csv.add(ind["chart"]["csv"])
                header = files[ind["chart"]["csv"]].split("\n", 1)[0].rstrip("\r").split(";")
                cfg = ind["chart"]["config"]
                x_axis = cfg.get("xAxis")
                x_axis = (x_axis[0] if isinstance(x_axis, list) and x_axis else x_axis) or {}
                ind["chart"]["xType"] = x_axis.get("type", "linear")
                ind["chart"]["xColumnFormat"] = "unix ms (UTC midnight), shown in Europe/Berlin time" if x_axis.get("type") == "datetime" else "category label"
                ind["chart"]["series"] = resolve_series(cfg, header)
            indicators.append(ind)
        dash = {"site": site, "slug": slug, "name": t["name"].strip(), "longTitle": a.get("longTitle", t["name"]).strip(),
                "description": a.get("description", ""), "section": t.get("section"),
                "url": meta["base"] + meta["path"] + ("" if t.get("section") == "HOMEPAGE" else "/" + slug),
                "fetchedAt": bundle["fetchedAt"], "indicators": indicators}
        write(os.path.join(out, "dashboards", f"{slug}.json"), json.dumps(dash, ensure_ascii=False, indent=1))
        index["dashboards"].append({"slug": slug, "name": dash["name"], "longTitle": dash["longTitle"],
                                    "section": dash["section"], "order": order, "url": dash["url"],
                                    "indicators": len(indicators),
                                    "charts": sum(1 for i in indicators if i["chart"])})
    for path in sorted(used_csv):
        write(os.path.join(out, path), files[path])
    write(os.path.join(out, "dashboards.json"), json.dumps(index, ensure_ascii=False, indent=1))
    return bundle


def manifest(bundles):
    entries = []
    for root, _, names in os.walk(HERE):
        for n in sorted(names):
            p = os.path.join(root, n)
            rel = os.path.relpath(p, HERE).replace(os.sep, "/")
            if rel.startswith(("screenshots/", "manifest")) or n.endswith((".py", ".md", ".mjs")):
                continue
            b = open(p, "rb").read()
            entries.append({"path": rel, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()})
    m = {"snapshotDate": DATE,
         "sites": {s: {"source": SITES[s]["base"] + SITES[s]["path"], "fetchedAt": b["fetchedAt"],
                       "userAgent": b["userAgent"]} for s, b in bundles.items()},
         "files": sorted(entries, key=lambda e: e["path"])}
    write(os.path.join(HERE, "manifest.json"), json.dumps(m, indent=1))


if __name__ == "__main__":
    bundles = {s: extract(s) for s in SITES}
    manifest(bundles)
    for s in SITES:
        idx = json.load(open(os.path.join(HERE, s, "dashboards.json"), encoding="utf-8"))
        print(s, len(idx["dashboards"]), "dashboards,", sum(d["charts"] for d in idx["dashboards"]), "charts")
