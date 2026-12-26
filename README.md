# An evaluation of large language models for natural language interfaces in data dashboards

Supplemental material: the question sets, the ratings, the results of every session, and the code of the dashboards, the two integrations, the item generation and the evaluation.

**The data of the dashboards is not included.** The dashboards are those of [Dashboard Konjunktur](https://www.dashboard-konjunktur.de) (Dashboard Deutschland, Statistisches Bundesamt). Some of their charts show data of third parties, whose rights are not cleared for redistribution. The question sets, the results and the notebooks work without the data. Everything that shows or reads a dashboard needs it, and you can fetch it yourself (see [Data](#data)).

| Folder | Content |
|---|---|
| `items/` | `generated.json`: the 426 multiple-choice items of the final bank. `human_written.json`: the 61 open questions with their reference answers. `manual_human_written_set.pdf`: the instructions for writing them (German) |
| `rating/` | The candidate bank of 435 items, the ratings of the two raters with their rulebook (German), the validity check by LLMs with its instruction, and the recheck that led to the final bank |
| `evaluation/` | The scripts and configurations of the runs, the instruction for the judges of the open answers, and in `results/` one line per session |
| `analysis/` | The notebooks with all numbers and figures of the paper |
| `generation/` | The item generation pipeline, with the full prompts in `config/prompts.yaml` |
| `dashboards/` | The replica of the ten dashboards (React and d3) |
| `integrations/` | The two natural language interfaces: `Lumos/` (*Specification* in the paper: chart specifications and a code interpreter) and `VACP/` (Visual Analytics Context Protocol) |
| `data/` | The scripts that fetch the data, and the hashes of the snapshot of the study |

The questions and the dashboards are in German.

## Setup

Python for the notebooks, the generation and the evaluation (the study used 3.15):

```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Node.js 22 or newer for the dashboards and the integrations (`npm ci` in the folder of each).

## Results

```sh
jupyter lab analysis/results.ipynb    # accuracy, PolyChartQA, human-written questions, steps, tokens, cost
jupyter lab analysis/ratings.ipynb    # ratings, agreement, recheck
```

| File in `evaluation/results/` | Sessions |
|---|---|
| `generated.jsonl` | 9,372 on the generated items. Claude Opus 5.6 ran on them without the two integrations |
| `human_written.jsonl` | 1,464 on the human-written questions |
| `human_written_judgements.jsonl` | The final rating of each of these 1,464 answers, with the ratings of the single judges |
| `polychartqa.jsonl` | 10,776 on PolyChartQA with the image baseline, with the judgement of each answer |

`evaluation/compact.py` describes the fields. The conditions are `lumos` (*Specification*), `vacp`, `image_cards` (*Image*) and `question_only`. The files hold the final answers and not the full traces of the sessions. The answers to PolyChartQA were judged by Claude Opus 5.5 with the prompt in `evaluation/judge.py`, sent through agents of Claude Code and not through the API.

## Data

```sh
node data/snapshot/fetch_snapshot.mjs
python data/snapshot/extract_snapshot.py --date YYYY-MM-DD    # the date in the name of the fetched file
cd dashboards && npm ci && npx playwright install chromium && npm run screenshots
```

The first two commands write the data to `data/snapshot/`, the last one the screenshots of the replica, which the item generation and the image baseline need.

The study used a snapshot of 13 October 2026, and the dashboards are updated continuously. **On newer data, the correct answers of the question sets may no longer hold**, and charts may have been added, changed or removed. `data/snapshot/manifest_2026-10-13.json` holds the SHA-256 hashes of the files of the snapshot, so that a copy can be checked against it.

## Dashboards and integrations

```sh
cd dashboards && npm ci && npm run dev           # the replica
cd integrations/Lumos && npm ci && npm run dev   # the replica with a chat
cd integrations/VACP && npm ci && npm run dev
```

- Both integrations use the source of the replica in `dashboards/src` and need the data.
- `models.yaml` of an integration lists the models of its chat. Ollama models run locally. Models of OpenAI and Anthropic need `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` in the environment, and the content of the dashboard is then sent to the provider.
- VACP needs a checkout of the [official repository](https://github.com/ETH-IVIA-Lab/VACP/tree/371f0bd47166c1ca6accd3e54aa0cf77c3bce6f8) (commit `371f0bd`) next to this repository, or at the path in `VACP_ROOT`.
- **Instruction prompts.** `Lumos/src/prompt.js` builds the prompt of a dashboard from its data, so the text of a full prompt is not included. `VACP/src/chat/agent.js` holds what we add to the default instructions of VACP, and the adapter that decodes action parameters that a model sends as a string.
- `node cli.js item.json` answers one item in a fresh session of a headless browser (`npx playwright install chromium` once). `npm test` runs the tests, most of which need the data.

## Item generation

```sh
cp generation/.env.example generation/.env       # then fill in the API key
python generation/stage1_select.py  generation/config/final.yaml    # chart selection
python generation/stage2_compose.py generation/config/final.yaml    # textual component composer
python generation/stage3_check.py   generation/config/final.yaml    # item checks
```

Stages 2 and 3 send requests to a paid API. `final.yaml` is the configuration of the 447 generation calls of the paper. On the snapshot of the study, stage 1 draws the same calls again. `config/units.yaml` holds the unit of each chart. It is kept by hand for the snapshot of the study: **on newer data, stage 1 stops with an error if a chart was added, renamed or moved**, until its entry (number, headline and unit) is updated. The prompts are adapted from those of VILA ([Cui et al.](https://osf.io/ysrhq/)), and comments in the file name the parts that are ours.

An item combines two tasks only if their results fit. ✓ marks the pairs that are drawn (RV Retrieve Value, DV Compute Derived Value, DR Determine Range, FE Find Extremum, Fi Filter, So Sort, Co Correlate; row: first task, column: second task).

**Comparative with two tasks** (25 of 49 pairs)

| | RV | DV | DR | FE | Fi | So | Co |
|---|---|---|---|---|---|---|---|
| **RV** | ✓ | ✓ | ✓ | ✓ | – | – | – |
| **DV** | ✓ | ✓ | ✓ | ✓ | – | – | – |
| **DR** | ✓ | ✓ | ✓ | ✓ | – | – | – |
| **FE** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| **Fi** | – | – | – | ✓ | ✓ | ✓ | – |
| **So** | – | – | – | ✓ | ✓ | ✓ | – |
| **Co** | – | – | – | – | – | – | ✓ |

**Sequential** (17 of 49 pairs)

| | RV | DV | DR | FE | Fi | So | Co |
|---|---|---|---|---|---|---|---|
| **RV** | – | – | – | – | ✓ | – | – |
| **DV** | – | – | – | – | ✓ | – | – |
| **DR** | – | – | – | – | ✓ | – | – |
| **FE** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Fi** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **So** | – | – | – | – | – | – | – |
| **Co** | – | – | – | – | – | – | – |

## Running the evaluation

```sh
python evaluation/run.py   evaluation/config/generated_anthropic.yaml --limit 2    # a trial with two items
python evaluation/score.py evaluation/config/generated_anthropic.yaml              # accuracy per model and condition
python evaluation/cost.py  evaluation/config/generated_anthropic.yaml              # tokens and dollars
```

The API keys are those of `generation/.env`. A run writes one record per session to `evaluation/runs/<configuration>/` and continues where it stopped when it is started again. `evaluation/compact.py` turns the records into the files of `evaluation/results/`. The answers to the human-written questions are rated by judges after `evaluation/judge_open_answers.md`, and `evaluation/merge_judgements.py` merges their records. For PolyChartQA, clone its repository to `repos/PolyChartQA/` and judge the answers with `evaluation/judge.py`.

## Licences

- **Code and prompts:** [MIT](LICENSE).
- **Question sets, ratings and results** (`items/`, `rating/`, `evaluation/results/`): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Answers of the models:** they are published to evaluate the systems and to reproduce the results. The terms of OpenAI and Anthropic restrict the use of outputs of their models to develop competing models.

These licences do not cover material of others:

- the design, texts and data of Dashboard Deutschland, which the replica rebuilds and the scripts fetch. Questions and answers quote names and single values of its charts;
- the font Statis Sans in `dashboards/src/assets/fonts/` (SIL Open Font License 1.1, `OFL.txt`);
- PolyChartQA (Efat et al. 2026), whose questions are published under CC BY 4.0. Its answers may be quoted in `polychartqa.jsonl`;
- VACP (Apache License 2.0) and VILA (Cui et al.).
