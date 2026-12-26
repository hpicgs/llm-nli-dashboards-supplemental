"""Adapter of PolyChartQA (Efat et al. 2026), read from its clone in repos/PolyChartQA/ when a run starts.

Nothing of the benchmark is copied into the repository: the items are built here on the fly, and
the records of a run hold the paths of the images, not the images.

Settings of a bank in a run configuration:
    adapter: polychartqa
    set:     human (Human-authored QA.xlsx, 519 questions) or generated (MLM-generated QA.csv, 2,175)

Each item: id, question_stem, reference_answer, images (one multi-chart image, a path relative to
the repository), and the labels of the benchmark (image, difficulty, question_type, relevant_charts).
"""

import csv
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
FOLDER = Path("repos/PolyChartQA")
FILES = {"human": "Human-authored QA.xlsx", "generated": "MLM-generated QA.csv"}
COLUMNS = {"Question ID": "id", "Image file name": "image", "Question": "question_stem", "Answer": "reference_answer",
           "Difficulty": "difficulty", "Question Type": "question_type", "Relevant Charts": "relevant_charts"}


def load(settings):
    """(items, source files) for the settings of a bank."""
    name = settings.get("set")
    if name not in FILES:
        raise SystemExit(f"polychartqa: set is one of {', '.join(FILES)}")
    source = FOLDER / FILES[name]
    if not (REPO / source).exists():
        raise SystemExit(f"polychartqa: {source} is missing (clone PolyChartQA into repos/)")
    rows = read_xlsx(REPO / source) if source.suffix == ".xlsx" else read_csv(REPO / source)
    items = []
    for row in rows:
        entry = {COLUMNS[key]: str(value).strip() for key, value in row.items() if key in COLUMNS and value is not None}
        if not entry.get("question_stem"):
            continue
        entry["id"] = re.sub(r"\.0$", "", entry["id"])          # numbers of the spreadsheet come as 12.0
        image = FOLDER / "Multichart Images" / entry["image"]
        if not (REPO / image).exists():
            raise SystemExit(f"polychartqa: item {entry['id']}: no image {image}")
        entry["images"] = [image.as_posix()]
        items.append(entry)
    return items, [source]


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def read_xlsx(path):
    """The rows of the first sheet as dictionaries, with the standard library (no openpyxl)."""
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(path) as book:
        strings = []
        if "xl/sharedStrings.xml" in book.namelist():
            for entry in ET.fromstring(book.read("xl/sharedStrings.xml")).findall("m:si", ns):
                strings.append("".join(text.text or "" for text in entry.iter(f"{{{ns['m']}}}t")))
        sheet = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
    table = []
    for row in sheet.find("m:sheetData", ns).findall("m:row", ns):
        cells = {}
        for cell in row.findall("m:c", ns):
            column = re.match(r"[A-Z]+", cell.get("r")).group()
            kind, value = cell.get("t"), cell.find("m:v", ns)
            if kind == "s":
                cells[column] = strings[int(value.text)]
            elif kind == "inlineStr":
                cells[column] = "".join(text.text or "" for text in cell.iter(f"{{{ns['m']}}}t"))
            elif value is not None:
                cells[column] = value.text
        table.append(cells)
    header, *rows = table
    return [{header[column]: value for column, value in row.items() if column in header} for row in rows if row]
