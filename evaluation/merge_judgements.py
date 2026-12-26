"""Merge the records of the judges of open answers into one final record per answer.

    python evaluation/merge_judgements.py <run> <first judge> <second judge> <third judge>

Reads runs/<run>/judgements/<judge>/<model>/<condition>/<bank>_<id>.json (the records that
judge_open_answers.md describes) and writes runs/<run>/final_judgements.jsonl, one line per answer.

- The two first judges agree on an answer if their records hold the same rating, verdict and
  reason. Its final record is then the record of the first judge.
- Every other answer needs a record of the third judge, which is its final record. The script stops
  if one is missing, and lists the answers on which the third judge contradicts a rating that the
  two first judges share.

Each line also holds who decided it (`decided_by`: `both` or the third judge) and the rating,
verdict and reason of every judge (`judges`), so that the agreement of the judges can be computed
from the final file alone.
"""

import json
import sys
from collections import Counter
from pathlib import Path

COMPARED = ("rating", "verdict", "reason")
TEXT = ("stated_answer", "rating", "verdict", "reason", "note", "strategy")


def read_records(folder):
    records = {}
    for path in sorted(folder.glob("*/*/*.json")):
        record = json.loads(path.read_text())
        records[record["model"], record["condition"], record["id"]] = record
    return records


def main(run, first, second, third):
    folder = Path(__file__).parent / "runs" / run
    a = read_records(folder / "judgements" / first)
    b = read_records(folder / "judgements" / second)
    c = read_records(folder / "judgements" / third)
    if a.keys() != b.keys():
        sys.exit(f"{first} and {second} do not hold records for the same answers")

    lines, missing, contradicted = [], [], []
    for key in sorted(a):
        agree = all(a[key][f] == b[key][f] for f in COMPARED)
        if not agree and key not in c:
            missing.append(key)
            continue
        final = a[key] if agree else c[key]
        if not agree and a[key]["rating"] == b[key]["rating"] != final["rating"]:
            contradicted.append(key)
        judges = {name: {f: records[key][f] for f in COMPARED}
                  for name, records in ((first, a), (second, b), (third, c)) if key in records}
        lines.append({"model": key[0], "condition": key[1], "id": key[2],
                      **{f: final[f] for f in TEXT},
                      "decided_by": "both" if agree else third, "judges": judges})
    if missing:
        sys.exit(f"{len(missing)} answers need a record of {third}:\n"
                 + "\n".join("/".join(key) for key in missing))

    out = folder / "final_judgements.jsonl"
    out.write_text("".join(json.dumps(line, ensure_ascii=False) + "\n" for line in lines))
    print(f"{out}: {len(lines)} answers, {dict(Counter(l['rating'] for l in lines))}")
    print(f"decided by: {dict(Counter(l['decided_by'] for l in lines))}")
    same = sum(a[key]["rating"] == b[key]["rating"] for key in a)
    print(f"{first} and {second} give the same rating on {same} of {len(a)} answers")
    if contradicted:
        print(f"{third} contradicts a rating that both judges share on {len(contradicted)} answers:")
        print("\n".join("/".join(key) for key in contradicted))


if __name__ == "__main__":
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    main(*sys.argv[1:])
