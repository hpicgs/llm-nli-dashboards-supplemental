"""Reads dashboards, charts and datasets from the snapshot (data/snapshot)."""

import json
from datetime import datetime, timedelta

from common import REPO

SNAPSHOT = REPO / "data" / "snapshot"

# A bar chart counts as a chart over time from this number of time points.
MIN_TIME_POINTS = 20


def load_charts(dashboard):
    """The name and the charts of a dashboard, e.g. of "konjunktur/Dienstleistungen".

    Every chart gets: its number on the dashboard, headline, title, the path of its CSV and of
    its screenshot (relative to the repository), the pairing of series and CSV columns, and what
    its tooltip shows.
    """
    site, slug = dashboard.split("/")
    page = json.loads((SNAPSHOT / site / "dashboards" / f"{slug}.json").read_text(encoding="utf-8"))
    shots_folder = SNAPSHOT / "screenshots" / site / slug
    shots = json.loads((shots_folder / "index.json").read_text(encoding="utf-8"))

    charts = []
    # The page and the screenshot index list the indicators in the same order.
    for indicator, shot in zip(page["indicators"], shots["indicators"]):
        assert indicator["id"] == shot["indicatorId"], "page and screenshot index differ"
        chart = indicator["chart"]
        csv_lines = (SNAPSHOT / site / chart["csv"]).read_text(encoding="utf-8").strip().splitlines()
        charts.append({
            "number": shot["n"],
            "headline": shot["headline"].strip(),
            "title": (shot["chartTitle"] or "").strip(),      # some charts have no title
            "csv": (SNAPSHOT / site / chart["csv"]).relative_to(REPO).as_posix(),
            "screenshot": (shots_folder / shot["chart"]).relative_to(REPO).as_posix(),
            "x_is_time": chart["xType"] == "datetime",
            "kind": chart_kind(chart, points=len(csv_lines) - 1),    # the first line is the header
            # Column k of the CSV belongs to the series with csvColumnIndex k.
            "series": [{"name": s["name"].strip(), "column": s["csvColumnIndex"]} for s in chart["series"]],
            "tooltip": tooltip(chart),
        })
    return page["name"], charts


def tooltip(chart):
    """What the tooltip of a chart shows for a data case, from its settings in the snapshot
    (chart.config.tooltip). The dataset of a chart holds the values and the dates as the CSV does;
    the tooltip is where a viewer of the dashboard reads them.

      scale       how the value of the dataset is scaled, e.g. "divided by 1,000,000"; None if it is not
      decimals    the number of decimals the value is rounded to; None if the chart sets none: the
                  value is then shown with the decimals of the dataset, at most three
      suffix      the text after the value, e.g. "Mrd. Euro"; None if there is none
      time_point  how a time point is named, as the snapshot describes it, e.g.
                  "Quartale (z.B. 4. Quartal 2023)"; None for a chart with categories
    """
    settings = chart["config"]["tooltip"]
    operation = {"MATH_DIVIDER": "divided by", "MATH_MULTIPLIER": "multiplied by"}[settings["mathOperation"]]
    factor = int(settings["mathPow"])
    return {
        "scale": f"{operation} {factor:,}" if factor != 1 else None,
        "decimals": settings.get("valueDecimals"),
        "suffix": (settings.get("valueSuffix") or "").strip() or None,
        "time_point": settings["dateFormat"]["label"] if chart["xType"] == "datetime" else None,
    }


def chart_kind(chart, points):
    """The kind of a chart, which decides the tasks that suit it (config/prompts.yaml, suitability).

    Stacked series make a stacked area chart, or a 100 % stacked bar chart
    if the bars are stacked to 100 %. A chart with series of several types is classified by its
    majority type, so a combined chart with lines and columns is a line chart, as in the paper. A bar
    chart that shows values over time is of the kind "bar with time axis": its x-axis is a time
    axis and it has at least MIN_TIME_POINTS time points (points: the number of rows of its CSV).
    """
    series_types = [s["type"] for s in chart["series"]]
    plot_options = chart["config"].get("plotOptions", {})
    stacked = any(isinstance(v, dict) and v.get("stacking")
                  for k, v in plot_options.items() if k in series_types or k == "series")
    percent = any(isinstance(v, dict) and v.get("stacking") == "percent" for v in plot_options.values())

    if len(set(series_types)) > 1 and stacked:
        kind = "stacked area"
    else:
        main = max(sorted(set(series_types)), key=series_types.count)
        if main == "area":
            kind = "stacked area" if stacked else "area"
        elif main in ("column", "bar"):
            kind = ("100% stacked bar" if percent else "stacked bar") if stacked else "bar"
        else:
            kind = "line"
    if kind == "bar" and chart["xType"] == "datetime" and points >= MIN_TIME_POINTS:
        kind = "bar with time axis"
    return kind


def chart_coverage(chart):
    """What a chart covers, and so what a result of another chart can refer to on it: its time
    points, and the names of its categories and series.

      time   the first and the last time point of the chart, as the Unix time of the snapshot;
             None for a chart with categories
      names  the names of its series, and of its categories if it has no time axis
    """
    lines = (REPO / chart["csv"]).read_text(encoding="utf-8").strip().splitlines()
    first_column = [line.split(";")[0].strip() for line in lines[1:]]     # the first line is the header
    names = {s["name"] for s in chart["series"]}
    if not chart["x_is_time"]:
        return {"time": None, "names": names | set(first_column)}
    times = [int(value) for value in first_column]
    return {"time": (min(times), max(times)), "names": names}


def dataset_text(chart):
    """The full dataset of a chart as text, in the form the composer gets it.

    Two things differ from the CSV of the snapshot, nothing else: the Unix time of the first
    column is written as a date (YYYY-MM-DD), and the columns carry the legend labels of the
    series. Nothing is sliced, aggregated or left out.
    """
    lines = (REPO / chart["csv"]).read_text(encoding="utf-8").strip().splitlines()
    rows = [line.split(";") for line in lines]
    series = sorted(chart["series"], key=lambda s: s["column"])

    first_column = "Datum" if chart["x_is_time"] else "Kategorie"
    out = [";".join([first_column] + [s["name"] for s in series])]
    for row in rows[1:]:
        x = unix_ms_to_date(row[0]) if chart["x_is_time"] else row[0].strip()
        values = [row[s["column"]] if s["column"] < len(row) else "" for s in series]
        out.append(";".join([x] + values))
    return "\n".join(out) + "\n"


def unix_ms_to_date(milliseconds):
    """1577923200000 -> "2020-01-02". The snapshot stores dates as Unix time at 00:00 UTC."""
    return (datetime(1970, 1, 1) + timedelta(milliseconds=int(milliseconds))).strftime("%Y-%m-%d")
