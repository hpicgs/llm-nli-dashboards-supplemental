"""Stage 2: Textual Component Composer.

One request to the model for every generation call of stage 1. The model gets a picture of each
chart, its dataset as a CSV file that it reads with a code execution tool, and a line on what its
tooltip shows, then the composition and the tasks, and writes the question stem, the options and
the correct answer (after VILA's Stage II).

    python generation/stage2_compose.py [config.yaml]

Writes generation/runs/<run>/stage2_candidates.json, with the token usage of every request and
the code that the model ran.
Running it again only sends the calls that have no answer yet.
"""

import llm
import texts
from common import for_each, load_config, load_prompts, print_usage, read_json, run_folder, write_json


def composer_messages(call, prompts):
    """The conversation sent to the composer, in the order of VILA's prompt."""
    prompt = prompts["composer"]
    shared = texts.shared(prompts)      # texts that composer and checker share, e.g. option_rule
    messages = [
        {"role": "system", "text": prompt["system_text"]},
        {"role": "user", "images": texts.pictures(call), "text": prompt["user_text_1"].format(
            dashboard=call["dashboard_name"],
            chart_list=texts.chart_list(call),
            **shared,
        )},
        {"role": "assistant", "text": prompt["assistant_text_1"]},
        {"role": "user", "text": prompt["user_text_2"].format(
            datasets=texts.datasets(call),
            tooltips=texts.tooltips(call),
            **shared,
        )},
        {"role": "assistant", "text": prompt["assistant_text_2"]},
        {"role": "user", "text": prompt["user_text_3"].format(
            composition=texts.composition(call, prompts),
            composition_options=texts.composition_options(call, prompts),
            tasks=texts.tasks(call, prompts),
            **shared,
        )},
    ]
    messages[3]["files"] = texts.dataset_files(call)    # attached to the message that names them (user_text_2)
    return messages


def main():
    config = load_config()
    prompts = load_prompts(config)
    folder = run_folder(config)
    calls = read_json(folder / "stage1_calls.json")
    if calls is None:
        raise SystemExit(f"No stage1_calls.json in {folder}. Run stage1_select.py first.")

    path = folder / "stage2_candidates.json"
    candidates = {candidate["id"]: candidate for candidate in read_json(path, default=[])}
    open_calls = [call for call in calls if "answer" not in candidates.get(call["id"], {})]
    print(f"{len(open_calls)} of {len(calls)} calls to send")

    def compose(call):
        candidate = {"id": call["id"], "model": config["composer"]["model"], "messages": composer_messages(call, prompts)}
        try:
            answer, reasoning, usage, code = llm.ask(candidate["messages"], config["composer"])
            candidate.update(answer=answer, reasoning=reasoning, usage=usage, code=code)
            candidate["item"] = texts.read_item(candidate["answer"])
        except Exception as error:           # the call stays open and is sent again in the next run
            candidate["error"] = f"{type(error).__name__}: {error}"
        return candidate

    def save(candidate):
        candidates[candidate["id"]] = candidate
        write_json(path, [candidates[call["id"]] for call in calls if call["id"] in candidates])
        print(candidate["id"], candidate.get("error") or candidate["item"]["question_stem"])

    if open_calls:
        # stops here if the package or the key is missing, or if the provider cannot take files
        llm.prepare(config["composer"], files=True)
    for_each(open_calls, compose, config["workers"], save)
    print_usage(candidates.values())


if __name__ == "__main__":
    main()
