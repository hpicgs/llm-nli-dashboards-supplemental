"""Cost of the sessions of a run in US dollars, from the token usage in the records.

    python evaluation/cost.py evaluation/config/generated_anthropic.yaml

Prints the cost per model and condition, and the total of the run. The prices are those of the
configuration (`prices:`, US dollars per million tokens, per model id). Output tokens include the
tokens of reasoning, as the providers bill them. A model without a price (Ollama) costs nothing.
The prices are those of the provider's list, without the higher price for a long request
(above 100,000 input tokens at Anthropic, 272,000 at OpenAI), and every input token counts at the full price. The sessions of Anthropic
models use no prompt cache. OpenAI caches long prompts on its own and bills tokens read from
the cache at a tenth of the input price and tokens written to it at a little more. In the sessions
of the trial the reads far outweighed the writes, so the cost of an OpenAI model is in practice an
upper bound.
"""

import json
import sys
from collections import defaultdict
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent


def tokens(result):
    """Input and output tokens of a record's result, whichever condition made it."""
    usage = result.get("usage") or {}
    return (usage.get("inputTokens") or usage.get("input_tokens") or 0,
            usage.get("outputTokens") or usage.get("output_tokens") or 0)


def session_cost(result, price):
    """Dollars of one session; None if the model has no price."""
    if not price:
        return None
    tokens_in, tokens_out = tokens(result)
    return (tokens_in * price["input"] + tokens_out * price["output"]) / 1e6


def main():
    if len(sys.argv) != 2:
        raise SystemExit("python evaluation/cost.py evaluation/config/<run>.yaml")
    config_path = Path(sys.argv[1])
    config = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    prices = config.get("prices") or {}
    run = HERE / "runs" / config_path.stem
    total = defaultdict(lambda: [0, 0, 0.0, 0])     # input, output, dollars, sessions
    for path in sorted((run / "records").glob("*/*/*.json")):
        record = json.loads(path.read_text(encoding="utf-8"))
        cost = session_cost(record["result"], prices.get(record["model"]["model"]))
        tokens_in, tokens_out = tokens(record["result"])
        row = total[(record["model"]["name"], record["condition"])]
        row[0] += tokens_in
        row[1] += tokens_out
        row[2] += cost or 0
        row[3] += 1
    print(f"{'model':32} {'condition':14} {'sessions':>8} {'input tokens':>13} {'output tokens':>13} {'dollars':>9}")
    for (model, condition), (tokens_in, tokens_out, dollars, sessions) in sorted(total.items()):
        print(f"{model:32} {condition:14} {sessions:8} {tokens_in:13,} {tokens_out:13,} {dollars:9.3f}")
    print(f"{'total':32} {'':14} {sum(r[3] for r in total.values()):8} {sum(r[0] for r in total.values()):13,} "
          f"{sum(r[1] for r in total.values()):13,} {sum(r[2] for r in total.values()):9.3f}")


if __name__ == "__main__":
    main()
