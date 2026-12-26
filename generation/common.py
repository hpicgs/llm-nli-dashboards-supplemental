"""Shared helpers of the stage scripts: configuration, run folder, files."""

import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

try:
    import yaml
except ImportError:
    raise SystemExit("The package PyYAML is missing. Activate the environment first: source .venv/bin/activate "
                     "(README.md, Setup)")

HERE = Path(__file__).resolve().parent      # generation/
REPO = HERE.parent                          # the repository


def load_config():
    """The run configuration: the file named on the command line."""
    if len(sys.argv) < 2:
        raise SystemExit("Name the configuration of the run, e.g. "
                         f"python {sys.argv[0]} generation/config/final.yaml")
    return yaml.safe_load(Path(sys.argv[1]).read_text(encoding="utf-8"))


def load_prompts(config):
    """Tasks, composition types and prompts of a run.

    They are in the file of config/ that the run configuration names ("prompts: prompts.yaml").
    """
    path = HERE / "config" / config.get("prompts", "prompts.yaml")
    if not path.exists():
        raise SystemExit(f'The configuration names the prompts file "{path.name}", but {path} does not exist')
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def load_units():
    """The unit of each chart, per dashboard (config/units.yaml): {dashboard: [one entry per chart]}."""
    return yaml.safe_load((HERE / "config" / "units.yaml").read_text(encoding="utf-8"))


def run_folder(config):
    """The folder that holds the artifacts of a run: generation/runs/<run>/."""
    return HERE / "runs" / str(config["run"])


def read_json(path, default=None):
    """The content of a JSON file, or the default if the file does not exist."""
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def print_usage(entries):
    """Prints the token usage and the request time of all requests that the entries of a stage record.

    The request time is the sum over the requests; with several workers they overlap, so the
    stage takes less time than this sum (for_each prints the time it took).
    """
    used = [entry["usage"] for entry in entries if "usage" in entry]
    total = {key: sum(usage.get(key) or 0 for usage in used)
             for key in ("input_tokens", "output_tokens", "reasoning_tokens", "seconds")}
    timed = sum(1 for usage in used if usage.get("seconds") is not None)
    print(f'Token usage of {len(used)} requests: {total["input_tokens"]:,} input, {total["output_tokens"]:,} output '
          f'(of which {total["reasoning_tokens"]:,} reasoning)')
    if timed:
        print(f'Request time of {timed} requests: {duration(total["seconds"])} in sum, '
              f'{total["seconds"] / timed:.1f} s per request')


def duration(seconds):
    """A number of seconds as h:mm:ss."""
    seconds = round(seconds)
    return f"{seconds // 3600}:{seconds // 60 % 60:02d}:{seconds % 60:02d}"


def for_each(entries, work, workers, after_each):
    """Runs work(entry) for every entry, several at a time, and calls after_each(result) in order.

    Prints the time this took (the wall-clock time of the requests of this invocation).
    """
    if not entries:
        return
    start = time.monotonic()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for result in pool.map(work, entries):
            after_each(result)
    print(f"{len(entries)} requests with {workers} workers took {duration(time.monotonic() - start)}")
