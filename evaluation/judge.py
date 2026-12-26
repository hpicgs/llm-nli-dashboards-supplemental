"""Judges the open answers of a run against their reference answers, with one model.

    python evaluation/judge.py evaluation/config/<run>.yaml [model]

For every record whose item has a reference_answer (an item of an external benchmark), asks the
judge one question with the question, the reference answer and the answer of the session, and
appends one line to evaluation/runs/<run>/judgements.jsonl. A record that already has a line is not
judged again, so the script continues a run. Prints the accuracy per bank, model and condition, and
within each by difficulty and question type. Judge: Claude Opus 5.5 with a low level of reasoning, unless another model is named.

The question is a stricter form of the judge question of PolyChartQA (Efat et al. 2026, Figure 42):
numbers within 5 % of the reference, as in ChartQAPro (Masry et al. 2025, §4.3), every part of the
question, one committed answer.
"""

import json
import re
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "generation"))
import llm  # noqa: E402

PROMPT = (
    "You grade an answer to a question about a chart against the ground-truth answer. You do not see the chart: "
    "the ground truth is correct by definition.\n\n"
    "Question: {question}\nGround-truth answer: {ground_truth}\nCandidate answer: {answer}\n\n"
    "The candidate is correct only if all of these hold:\n"
    "1. Its final answer states what the ground truth states. A question with several parts needs every part right.\n"
    "2. A number is right if it is within 5 % of the ground-truth number (relative error). Where the ground truth itself "
    "is approximate or a bound (\"approximately 20\", \"above 30\", \"a little over 0.6\", a range), the number must "
    "fit that wording; \"approximately\" still allows no more than 5 %.\n"
    "3. It commits to one answer. Hedging between answers, refusing, or rejecting the premise of the question while "
    "the ground truth answers it, is wrong.\n"
    "4. Extra details that the ground truth does not mention are ignored, unless they contradict the ground truth.\n"
    "Wording, units written differently and labels written differently (U_NLL and UNLL) do not matter.\n\n"
    "Reply with Yes or No on the first line, then one sentence that gives the reason.")
WORKERS = 4


def verdict(reply):
    """1 for Yes, 0 for No: a bold Yes/No first, else a Yes/No that opens the reply, else the last one."""
    reply = reply or ""
    bold = re.findall(r"\*\*(yes|no)\b", reply, re.I)
    words = re.findall(r"\b(yes|no)\b", reply.replace("*", ""), re.I)
    if bold:
        word = bold[0]
    elif words and reply.replace("*", "").strip().lower().startswith(words[0].lower()):
        word = words[0]
    else:
        word = words[-1] if words else ""
    return {"yes": 1, "no": 0}.get(word.lower())


def key(row):
    return row["model"], row["condition"], row["bank"], row["id"]


def judge(record, settings):
    item = record["item"]
    text = PROMPT.format(question=item["question_stem"], ground_truth=item["reference_answer"],
                         answer=(record.get("answer") or "").strip())
    reply, _, usage, _ = llm.ask([{"role": "user", "text": text}], settings)
    return {"model": record["model"]["name"], "condition": record["condition"], "bank": record["bank"],
            "id": record["id"], "difficulty": item.get("difficulty"), "question_type": item.get("question_type"),
            "judge": settings["model"], "reasoning": settings["effort"], "reply": reply,
            "correct": verdict(reply), "usage": usage}


def main():
    if len(sys.argv) not in (2, 3):
        raise SystemExit("python evaluation/judge.py evaluation/config/<run>.yaml [model]")
    run = HERE / "runs" / Path(sys.argv[1]).stem
    settings = {"provider": "anthropic", "model": sys.argv[2] if len(sys.argv) == 3 else "claude-opus-5-5",
                "effort": "low"}
    path = run / "judgements.jsonl"
    done = [json.loads(line) for line in path.open(encoding="utf-8")] if path.exists() else []
    judged = {key(row) for row in done}
    records = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((run / "records").glob("*/*/*.json"))]
    records = [r for r in records if r["item"].get("reference_answer") and r["status"] == "completed"
               and (r["model"]["name"], r["condition"], r["bank"], r["id"]) not in judged]
    print(f"{len(records)} answers to judge, {len(done)} judged before")
    if records:
        llm.prepare(settings)
        with ThreadPoolExecutor(max_workers=WORKERS) as pool, path.open("a", encoding="utf-8") as file:
            for row in pool.map(lambda r: judge(r, settings), records):
                file.write(json.dumps(row, ensure_ascii=False) + "\n")
                done.append(row)
    summary(done)


def summary(rows):
    """Accuracy per bank, model and condition, and within each by difficulty and question type."""
    runs = defaultdict(list)
    for row in rows:
        runs[row["bank"], row["model"], row["condition"]].append(row)
    for (bank, model, condition), group in sorted(runs.items()):
        print(f"\n{bank} / {model} / {condition}")
        line("all", "", [row["correct"] for row in group])
        for field in ("difficulty", "question_type"):
            groups = defaultdict(list)
            for row in group:
                groups[row[field]].append(row["correct"])
            for name, values in sorted(groups.items()):
                line(field, name, values)


def line(field, name, values):
    scored = [v for v in values if v is not None]
    print(f"  {field:<14} {name:<16} {len(values):>5} answers {sum(scored) / max(len(scored), 1):7.1%}"
          f"  (no verdict: {len(values) - len(scored)})")


if __name__ == "__main__":
    main()
