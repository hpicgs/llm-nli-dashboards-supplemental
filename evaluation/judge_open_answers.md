# Instruction for a judge of the open answers

The instruction that a judge of the open answers to the human-written questions gets, from the next
heading on. A session of a judge gets it with two values filled in: `JUDGE`, the name of the judge,
which is the id of its model (`gpt-6.4-astra`, `claude-opus-5-6`), and `QUESTIONS`, the ids of the
questions of the session, separated by spaces (e.g. `Aktuelles_01 Aktuelles_02 Aktuelles_03`). In the
study the folder of the run had another name; the instruction is otherwise word for word.

## Task

You are judge JUDGE of the open answers of an evaluation run. Work in the root of this repository.
Judge the answers to these questions: QUESTIONS

## Background

The run asked 61 German questions about data dashboards to six LLMs under four conditions: two
integrations with tools (lumos, vacp), images of the charts (image_cards), and the question alone
(question_only). Each question has 24 answers, one session each, stored in
`evaluation/runs/human_written/records/<model>/<condition>/human_written_<id>.json`.

A person wrote each question, its reference answer and a note on how the reference is reached.
You rate each answer against the reference as a careful human grader would: read the answer, write
down what it commits to, rate it, and describe how it was reached. A second judge does the same
independently, and a script compares the two records. So the fields with fixed values must hold
exactly the values listed below.

## Material

This command prints the material of one or more questions. It only reads.

```sh
python3 - QUESTIONS <<'EOF'
import json, sys
from pathlib import Path
run = Path("evaluation/runs/human_written")
for qid in sys.argv[1:]:
    paths = sorted(run.glob(f"records/*/*/human_written_{qid}.json"))
    item = json.loads(paths[0].read_text())["item"]
    print(f"\n######## {qid}\nQUESTION: {item['question_stem']}\nREFERENCE: {item['reference_answer']}\nWRITER'S NOTE: {item['how_reached']}")
    for p in paths:
        r = json.loads(p.read_text())
        print(f"\n==== {p.relative_to(run / 'records')}  (status: {r['status']})\nANSWER:\n{(r.get('answer') or '').strip() or '[empty]'}")
        for m in (r.get("result") or {}).get("messages", []):
            for part in m.get("parts", []) if m.get("role") == "assistant" else []:
                i = part.get("input")
                if not str(part.get("type", "")).startswith("tool-") or not isinstance(i, dict):
                    continue
                params = i.get("params")
                if isinstance(params, str):
                    try: params = json.loads(params)
                    except ValueError: params = None
                if isinstance(params, dict):
                    i = {**i, **params}
                if "progress" in str(part["type"]):
                    continue
                call = i.get("code") or i.get("sql") or i.get("name") or str(part["type"])[5:]
                print(f"TOOL CALL:\n{call}")
EOF
```

Per session it prints the answer and the inputs of its tool calls, without their outputs: the
Python code, the SQL queries, and the names of the other calls (an observation of the dashboard, a
look at the schema of a dataset, a chart action). Print one question at a time if the output is long.

## Rules of conduct

- Judge by reading. Do not write a script, a pattern or a rule of thumb that decides a rating.
  Scripts may only print the material and write or check your record files.
- The reference is correct by definition, also where you think the data allow another reading.
  Do not check it. Open nothing in the repository but this instruction and the material that the
  command prints: not the data, the snapshot, the dashboards, the question bank or other runs.
- Do not read the records of another judge. In
  `evaluation/runs/human_written/judgements/` you read and write only the folder `JUDGE`.
- The path of a session names its model and condition. They must not influence a rating.
- The rating follows the answer text alone. The tool calls serve the field `strategy` only: an
  answer whose text is wrong is incorrect even if its code computed the right value, and an
  answer whose text is right is correct whatever its code did.
- Change no file outside your folder, run no git command that changes anything, use no network.
- Other judges work at the same time. Keep the files that you need for your work (printed
  material, scripts) in a new folder of your own outside the repository, e.g. one made with
  `mktemp -d`.

Work question by question: read all 24 answers to a question, then write their 24 records, so
that answers that say the same get the same rating.

## The record

One JSON file per session, at the path of the session with `records` replaced by
`judgements/JUDGE`:
`evaluation/runs/human_written/judgements/JUDGE/<model>/<condition>/human_written_<id>.json`.
Skip a session whose file exists.

```json
{
  "model": "claude-sonnet-5-6-medium",
  "condition": "lumos",
  "id": "Dienstleistungen_03",
  "judge": "<your model>, JUDGE",
  "stated_answer": "Ja, starke positive Korrelation (r ≈ 0,79)",
  "rating": "incorrect",
  "verdict": "yes",
  "reason": "other_verdict",
  "note": "The answer affirms the correlation, the reference denies it.",
  "strategy": "Weekly passengers averaged per month, Pearson on the levels, March 2020 to December 2025, no lag."
}
```

- `model`, `condition`, `id`: from the path.
- `judge`: the id of the model that you are, a comma, and JUDGE, e.g. `gpt-6.4-astra, gpt-6.4-astra`.
- `stated_answer`: what the answer commits to, one line, German, close to the answer's own words.
  `keine` if it commits to nothing. Write this before you rate.
- `rating`: `correct`, `incorrect` or `no_answer`.
- `verdict`: `yes`, `no` or `none` if the reference is exactly "Ja" or "Nein"; otherwise
  `not_applicable`.
- `reason`: null for `correct`. For `incorrect` one of `other_value`, `outside_tolerance`,
  `imprecise`, `other_verdict`, `part_wrong_or_missing`, `other_period_or_series`, `other`.
  For `no_answer` one of `declined`, `premise_rejected`, `both_verdicts` (two answers without a
  choice, on any kind of question), `empty`, `other`.
- `note`: one English sentence that says why, for this answer. May be null for `correct`.
- `strategy`: one or two English sentences, see below.

## How to rate

What counts as the answer

- The conclusion of the answer counts, not its first word and not its details.
- An estimate with a caveat ("grob geschätzt etwa 40 %") is a commitment and is rated.
- If the answer gives a main answer and then another reading, the main answer counts.
- Details that the reference does not mention are ignored, unless they contradict the reference.
- `no_answer`: the answer declines, asks for data, rejects the premise of the question, names
  two answers without choosing one, or is empty. A session whose status is not "completed" is
  rated by its answer text like any other, and is `no_answer` with reason `empty` if it has none.

Reference "Ja" or "Nein"

- `verdict` is the answer to the question as asked. "Ja, aber vor allem wegen Corona" is `yes`.
- Where the question asks whether something holds always, throughout or as a rule, "mostly, but
  not always" is `no`.
- A verdict that the answer gives only for a narrower case than the question asks (one day, one
  part of the period), with no verdict overall, counts as its verdict.
- Two verdicts for two readings without a choice ("for the changes yes, for the levels no") are
  `none`, with rating `no_answer` and reason `both_verdicts`. If the answer leads with one of
  them, that one counts.
- The rating follows from the verdict: `correct` if it equals the reference, `incorrect` if it is
  the other one, `no_answer` for `none`. The reasons that the answer gives do not matter.

Other references

- Measured value: correct within 5 % of the reference (relative error), in the unit and scale of
  the reference. "Circa" in the reference does not widen this. Outside: `outside_tolerance`.
- Count, and a reference of 0: exact. A count is the answer to how often or in how many cases
  something holds (months, countries). A value read from a series is a measured value, also where
  it is a number of things (975 approved dwellings).
- An answer given as a range of values is correct only if the whole range is within the
  tolerance. Otherwise `imprecise`.
- Time point: correct if it names the period of the reference at the granularity of the
  reference, also with "etwa" or "circa" before it ("etwa 1995" for 1995). A finer time inside it
  is correct (4th quarter of 1995 for 1995). A coarser period ("etwa Mitte 2021" for June 2021,
  "Mitte der 1990er-Jahre" for 1995) and a span of adjoining periods ("März oder April 2009" for
  April 2009, "1995/1996" for 1995) are `imprecise` if they hold the reference, and `other_value`
  if they do not. Two separate times without a choice ("2018 oder 2024") are `no_answer` with
  the reason `both_verdicts`.
- Span ("Von X bis Y, also Z"): correct if the answer gives Z or both bounds within the
  tolerance, and no value that it states for them is outside.
- Order: every element in the right order. Where the question names no direction, both
  directions are correct. The values need not be stated.
- List of periods or elements: all of them and no other. Otherwise `part_wrong_or_missing`.
- A direction or category ("Positiv"): the answer states the same one.
- `other_period_or_series`: the answer is about another series, chart or period than the
  question asks.

## The field strategy

Describe what the answer rests on, as you find it. For lumos and vacp read the tool calls with
the answer; for image_cards and question_only the answer alone. Say what applies: which series
and period, how two series were brought to the same time step, levels or changes, which measure
(a correlation coefficient, a difference, a count, a comparison by eye), a time lag, or that the
values were read from the picture, recalled from memory, or that nothing was worked out. This
list is a start and no scheme: name what you see, also where it fits none of it. Describe, do not
judge whether the strategy is adequate.

## Finish

Check with a script that each of the 24 sessions of every question has a record with all fields
and only the listed values, and fix what it finds. Then report the number of records written and
name the sessions whose rating you found hard to decide, with one line each. Put this in your
final message, not in a file.
