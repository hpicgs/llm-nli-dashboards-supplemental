"""Writes one line per session of one or more runs, without the full records.

    python evaluation/compact.py evaluation/results/generated.jsonl evaluation/config/generated_*.yaml

The files in evaluation/results/ hold the sessions of the paper in this form, and the notebooks in
analysis/ read them. Each line holds:

  model, condition, bank, id    the session
  status                        completed, or how the session ended without a complete answer
                                (incomplete, max_steps, timeout)
  answer                        the final answer of the model
  letter, correct               items with options: the option that the answer chose and whether it is
                                the correct one (score.py, with the letters of reviews.csv)
  judge, judge_reply, correct   questions of an external benchmark: the judgement of judge.py
  difficulty, question_type     questions of PolyChartQA: the labels of the benchmark
  steps                         integrations: the number of requests to the model
  step_input_tokens             integrations: the input tokens of the first two steps
  input_tokens, output_tokens   summed over the steps of the session
  dollars                       the cost at the prices of the configuration, if the model has one
"""

import json
import sys
from pathlib import Path

import yaml

from cost import session_cost, tokens
from score import read_reviews, score

HERE = Path(__file__).resolve().parent
INTEGRATIONS = ("lumos", "vacp")


def read_judgements(path):
    """(model, condition, bank, id) -> judgement of judge.py; empty for a run without judgements."""
    if not path.exists():
        return {}
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
    return {(row["model"], row["condition"], row["bank"], row["id"]): row for row in rows}


def compact(run, prices):
    """One dictionary per record of a run, sorted by session."""
    reviews, judgements = read_reviews(run / "reviews.csv"), read_judgements(run / "judgements.jsonl")
    lines = []
    for path in sorted((run / "records").glob("*/*/*.json")):
        record = json.loads(path.read_text(encoding="utf-8"))
        item, result = record["item"], record["result"]
        key = (record["model"]["name"], record["condition"], record["bank"], record["id"])
        line = dict(zip(("model", "condition", "bank", "id"), key), status=record["status"], answer=record["answer"])
        if item.get("options"):
            letter, _, _, reviewed, correct = score(record, reviews.get(key))
            line.update(letter=letter or reviewed or None, correct=correct)
        if item.get("question_type"):
            judged = judgements.get(key, {})
            line.update(difficulty=item.get("difficulty"), question_type=item["question_type"],
                        judge=judged.get("judge"), judge_reply=judged.get("reply"), correct=judged.get("correct"))
        if record["condition"] in INTEGRATIONS:
            messages = result.get("messages") or []
            steps = [step for message in messages for step in (message.get("metadata") or {}).get("steps", [])]
            line.update(steps=sum(part.get("type") == "step-start" for message in messages for part in message["parts"]),
                        step_input_tokens=[step["inputTokens"] for step in steps[:2]])
        line["input_tokens"], line["output_tokens"] = tokens(result)
        dollars = session_cost(result, prices.get(record["model"]["model"]))
        if dollars is not None:
            line["dollars"] = round(dollars, 8)
        lines.append(line)
    return lines


def write(path, lines):
    path.write_text("".join(json.dumps(line, ensure_ascii=False) + "\n" for line in lines), encoding="utf-8")
    print(f"{path}: {len(lines)} sessions")


def main():
    if len(sys.argv) < 3:
        raise SystemExit("python evaluation/compact.py <output.jsonl> evaluation/config/<run>.yaml ...")
    lines = []
    for config in map(Path, sys.argv[2:]):
        prices = yaml.safe_load(config.read_text(encoding="utf-8")).get("prices") or {}
        lines += compact(HERE / "runs" / config.stem, prices)
    write(Path(sys.argv[1]), lines)


if __name__ == "__main__":
    main()
