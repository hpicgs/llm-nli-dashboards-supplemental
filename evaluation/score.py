"""Reads the answer letter of every record of a run and compares it with the correct option.

    python evaluation/score.py evaluation/config/generated_anthropic.yaml

Writes evaluation/runs/<run>/scores.csv, one line per record, and prints the accuracy per model
and condition. The letter is the one of the last "Antwort: (X)" in the answer (the answer format
of the configuration); an answer without it has no letter and counts as wrong. Items without
options (open questions) get no letter and no score; their answers are judged elsewhere.

An answer without the letter can still choose an option ("Die richtige Option ist (B) ..."). The
script does not score such an answer itself. It marks every answer without the letter for a review
(`to_review`), unless the answer is empty or clearly declines: it holds one of the phrases in
DECLINES and names no single option. `named` is a hint for the review: the option, if the answer
names exactly one, by its letter in parentheses or, with no such letter, by its text. A person or a
model then reads these answers and writes the option that each one chose into
evaluation/runs/<run>/reviews.csv (columns model, condition, bank, id, letter; the letter stays
empty if the answer chose no option). At the next start the script takes the letter of a review
for an answer without a letter, in the column `reviewed`, and scores with it.
"""

import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
LETTER = re.compile(r"Antwort:\s*\(?\s*([A-Z])\s*\)", re.IGNORECASE)
IN_PARENTHESES = re.compile(r"\(([A-Z])\)")
# Phrases of an answer that declines to choose an option (the answers are German).
DECLINES = re.compile("|".join([
    r"keine[rs]? der (\w+ )?Optionen",                # "Keine der Optionen ist korrekt"
    r"keine (\w+ )?Option\b",                         # "möchte keine Option raten", "keine eindeutige Option"
    r"nicht (\w+ )?(bestimm|beantwort|ermittel|sagen|prüfen)",   # "nicht verlässlich bestimmen", "nicht bestimmbar"
    r"wenn (Sie|du) mir",                             # "Wenn Sie mir die Werte nennen, ..."
    r"bitte fügen? (Sie )?",                          # "Bitte fügen Sie die Daten ein"
    r"lieg(t|en) (\w+ ){0,6}nicht (\w+ )?vor",         # "liegen mir nicht vor"
]), re.IGNORECASE)
COLUMNS = ["model", "condition", "bank", "id", "status", "letter", "named", "to_review", "reviewed",
           "correct_option", "correct"]


def named_option(answer, options):
    """The one option that an answer names outside the answer format, or None."""
    valid = [chr(ord("A") + i) for i in range(len(options))]
    named = {letter for letter in IN_PARENTHESES.findall(answer) if letter in valid}
    if not named:
        named = {letter for letter, option in zip(valid, options) if str(option) in answer}
    return named.pop() if len(named) == 1 else None


def score(record, review=None):
    """Letter of the answer format; for an answer without it the option that it names, whether it
    needs a review and the letter of its review; and the score."""
    item = record["item"]
    if not item.get("options"):
        return None, None, None, None, None
    answer = record.get("answer") or ""
    letters = LETTER.findall(answer)
    if letters:
        letter = letters[-1].upper()
        return letter, None, None, None, int(letter == item["correct_option"])
    named = named_option(answer, item["options"])
    declines = not answer.strip() or (DECLINES.search(answer) and not named)
    return None, named, int(not declines), review, int(review == item["correct_option"])


def read_reviews(path):
    """(model, condition, bank, id) -> letter, from reviews.csv; an empty letter is "no option"."""
    if not path.exists():
        return {}
    with path.open(newline="", encoding="utf-8") as file:
        return {(row["model"], row["condition"], row["bank"], row["id"]): row["letter"].strip().upper()
                for row in csv.DictReader(file)}


def main():
    if len(sys.argv) != 2:
        raise SystemExit("python evaluation/score.py evaluation/config/<run>.yaml")
    run = HERE / "runs" / Path(sys.argv[1]).stem
    reviews = read_reviews(run / "reviews.csv")
    rows = []
    for path in sorted((run / "records").glob("*/*/*.json")):
        record = json.loads(path.read_text(encoding="utf-8"))
        key = (record["model"]["name"], record["condition"], record["bank"], record["id"])
        letter, named, to_review, reviewed, correct = score(record, reviews.get(key))
        rows.append({"model": key[0], "condition": key[1], "bank": key[2], "id": key[3],
                     "status": record["status"], "letter": letter, "named": named, "to_review": to_review,
                     "reviewed": reviewed, "correct_option": record["item"].get("correct_option"),
                     "correct": correct, "open": bool(to_review) and key not in reviews})
    with (run / "scores.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=COLUMNS, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)

    groups = defaultdict(list)
    for row in rows:
        if row["correct"] is not None:
            groups[row["model"], row["condition"]].append(row)
    print(f"{'model':<32} {'condition':<14} {'items':>6} {'no letter':>10} {'to review':>10} {'accuracy':>9}")
    for (model, condition), group in sorted(groups.items()):
        accuracy = sum(row["correct"] for row in group) / len(group)
        missing = sum(row["letter"] is None for row in group)
        to_review = sum(row["open"] for row in group)
        print(f"{model:<32} {condition:<14} {len(group):>6} {missing:>10} {to_review:>10} {accuracy:>9.1%}")
    for row in rows:
        if row["open"]:
            hint = f" names ({row['named']})" if row["named"] else ""
            print(f"To review: {row['model']} {row['condition']} {row['bank']}_{row['id']}{hint}")
    print(f"Wrote {run / 'scores.csv'}")


if __name__ == "__main__":
    main()
