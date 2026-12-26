"""Stage 3: Item Checks.

1. Format checks (script). A candidate is discarded if its answer could not be read, if its
   correct answer is not one of its options, if its number of charts does not fit its
   composition, or if it repeats the question stem of an earlier candidate.
2. LLM check (after VILA's Stage III, with one more outcome). The model works out the correct
   answer itself and decides between three outcomes:
     KEEP     no mistake; the item stays as the composer wrote it
     REPAIR   a mistake that can be corrected without changing what the item asks for; the
              checker writes the repaired item
     REJECT   a mistake that cannot be corrected in this way; the checker names its reasons and
              writes no new item

The items that are kept or repaired form the candidate bank. A rejected item is not composed
again, and no new charts or tasks are drawn for it. If the configuration of the run says so
(shuffle_options), the options of an item are put in a random order when it goes into the
candidate bank, so that the place of the correct option says nothing about it.

    python generation/stage3_check.py [config.yaml]

Writes generation/runs/<run>/stage3_checked.json, with the token usage of every request and the
code that the model ran, and candidate_bank.json. Running it again only sends the candidates that
have no outcome of the checker yet.
"""

import random
from collections import Counter

import llm
import texts
from common import for_each, load_config, load_prompts, print_usage, read_json, run_folder, write_json

ITEM_PARTS = ("question_stem", "options", "correct_answer", "correct_option")


def format_problems(item, call, earlier_stems):
    """The reasons to discard a candidate; an empty list if there are none."""
    problems = []
    if not item["question_stem"] or len(item["options"]) != 4:
        problems.append("the answer of the composer has no question stem or not four options")
    if item["correct_option"] is None:
        problems.append("the correct answer is not one of the options")
    if len(item["charts_and_series"]) != len(call["charts"]):
        problems.append(
            f'the item names {len(item["charts_and_series"])} chart(s), '
            f'its composition needs {len(call["charts"])}'
        )
    if item["question_stem"] and texts.normalized(item["question_stem"]) in earlier_stems:
        problems.append("the question stem repeats an earlier candidate")
    return problems


def status(entry):
    """discarded: a format check failed, or the repaired item of the checker could not be read.
    rejected: the checker rejected the item. kept: the item is in the candidate bank, as composed
    or repaired. open: the LLM check is still to come."""
    if entry["format_problems"] or entry.get("check_problem"):
        return "discarded"
    if entry.get("outcome") == "REJECT":
        return "rejected"
    return "kept" if entry.get("outcome") else "open"


def checker_messages(call, item, prompts):
    """The conversation sent to the checker, in the order of VILA's prompt."""
    prompt = prompts["checker"]
    shared = texts.shared(prompts)      # texts that composer and checker share, e.g. option_rule
    messages = [
        {"role": "system", "text": prompt["system_text"]},
        {"role": "user", "text": prompt["user_text_1"].format(
            item_text=texts.item_text(item),
            composition=texts.composition(call, prompts),
            tasks=texts.tasks(call, prompts),
        )},
        {"role": "assistant", "text": prompt["assistant_text_1"]},
        {"role": "user", "images": texts.pictures(call), "text": prompt["user_text_2"].format(
            dashboard=call["dashboard_name"],
            chart_list=texts.chart_list(call),
            datasets=texts.datasets(call),
            tooltips=texts.tooltips(call),
            **shared,
        )},
        {"role": "assistant", "text": prompt["assistant_text_2"]},
        {"role": "user", "text": prompt["user_text_3"].format(
            reasons=texts.lettered(prompt["reasons"]),
            **shared,
        )},
    ]
    messages[3]["files"] = texts.dataset_files(call)    # attached to the message that names them (user_text_2)
    return messages


def shuffled(item, rng):
    """The item with its options in a random order. The correct answer names the correct option
    with its new letter."""
    letters = "ABCD"
    order = rng.sample(range(4), 4)             # order[i]: the option that moves to place i
    options = [item["options"][i] for i in order]
    place = order.index(letters.index(item["correct_option"]))
    return {**item, "options": options, "correct_option": letters[place],
            "correct_answer": f"({letters[place]}) {options[place]}"}


def main():
    config = load_config()
    prompts = load_prompts(config)
    folder = run_folder(config)
    calls = {call["id"]: call for call in read_json(folder / "stage1_calls.json", default=[])}
    candidates = [c for c in read_json(folder / "stage2_candidates.json", default=[]) if "item" in c]
    if not candidates:
        raise SystemExit(f"No candidates in {folder}. Run stage2_compose.py first.")

    path = folder / "stage3_checked.json"
    checked = {entry["id"]: entry for entry in read_json(path, default=[])}

    # 1. Format checks, in the order of the candidates
    earlier_stems = set()
    for candidate in candidates:
        entry = checked.setdefault(candidate["id"], {"id": candidate["id"]})
        entry["format_problems"] = format_problems(candidate["item"], calls[candidate["id"]], earlier_stems)
        earlier_stems.add(texts.normalized(candidate["item"]["question_stem"]))

    def save(entry=None):
        if entry:
            checked[entry["id"]] = entry
        for each in checked.values():
            each["status"] = status(each)
        write_json(path, [checked[c["id"]] for c in candidates])
        if entry:
            print(entry["id"], entry.get("error") or entry.get("check_problem") or entry["outcome"],
                  "".join(entry.get("reasons", [])))

    save()

    # 2. LLM check of the candidates that passed the format checks
    open_candidates = [c for c in candidates if checked[c["id"]]["status"] == "open"]
    print(f"{len(candidates) - len(open_candidates)} candidates done or discarded, {len(open_candidates)} to check")

    def check(candidate):
        entry = {
            "id": candidate["id"],
            "format_problems": [],
            "model": config["checker"]["model"],
            "messages": checker_messages(calls[candidate["id"]], candidate["item"], prompts),
        }
        try:
            answer, reasoning, usage, code = llm.ask(entry["messages"], config["checker"])
            entry.update(answer=answer, reasoning=reasoning, usage=usage, code=code, **texts.read_outcome(answer, prompts["checker"]))
        except Exception as error:           # the candidate stays open and is sent again in the next run
            entry["error"] = f"{type(error).__name__}: {error}"
            return entry
        if entry["outcome"] is None:         # stays open and is sent again in the next run
            entry["error"] = "the answer of the checker holds neither KEEP nor REPAIR nor REJECT"
        elif entry["outcome"] == "KEEP":     # the item of the composer, unchanged
            entry["item"] = {key: candidate["item"][key] for key in ITEM_PARTS}
        elif entry["outcome"] == "REPAIR":   # the item that the checker wrote
            item = texts.read_item(answer)
            entry["item"] = {key: item[key] for key in ITEM_PARTS}
            complete = item["question_stem"] and len(item["options"]) == 4 and item["correct_option"]
            entry["check_problem"] = None if complete else "the answer of the checker holds no complete repaired item"
        return entry

    if open_candidates:
        # stops here if the package or the key is missing, or if the provider cannot take files
        llm.prepare(config["checker"], files=True)
    for_each(open_candidates, check, config["workers"], save)
    save()
    print_usage(checked.values())

    # The candidate bank: the items that were kept, as composed or repaired. With shuffle_options,
    # the options of each item are in a random order, which depends only on the seed of the run
    # and on the id of the item, so that it is the same every time the bank is written.
    bank = []
    for candidate in candidates:
        entry = checked[candidate["id"]]
        if entry["status"] == "kept":
            call = calls[candidate["id"]]
            item = entry["item"]
            if config.get("shuffle_options"):
                item = shuffled(item, random.Random(f'options {config["seed"]} {call["id"]}'))
            bank.append({
                "id": call["id"],
                "dashboard": call["dashboard"],
                "composition": call["composition"],
                "tasks": call["tasks"],
                "charts": [chart["headline"] for chart in call["charts"]],
                **item,
                "repaired_by_checker": entry["outcome"] == "REPAIR",
            })
    write_json(folder / "candidate_bank.json", bank)

    counts = Counter(entry["status"] for entry in checked.values())
    repaired = sum(1 for item in bank if item["repaired_by_checker"])
    print(f'{counts["kept"]} kept ({repaired} of them repaired), {counts["rejected"]} rejected, '
          f'{counts["discarded"]} discarded, {counts["open"]} without an outcome')
    for candidate in candidates:             # the rejected items with their draws
        entry = checked[candidate["id"]]
        if entry["status"] == "rejected":
            call = calls[candidate["id"]]
            tasks = ", ".join(f'{task["task"]} ({task["on"]})' for task in call["tasks"])
            print(f'  rejected {call["id"]}: {call["dashboard"]}, {call["composition"]}, {tasks}, '
                  f'reasons {", ".join(entry["reasons"]) or "not named"}')
    print(f"{len(bank)} of {len(candidates)} candidates are in the candidate bank")


if __name__ == "__main__":
    main()
