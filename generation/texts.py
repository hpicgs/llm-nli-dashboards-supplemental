"""Texts shared by the composer and the checker.

First half: the pieces of a prompt that describe a generation call (charts, pictures, datasets,
tooltips, composition, tasks). Second half: reading and writing items, and reading the outcome of
the checker, in VILA's "part" format.
"""

import re

# ----- Pieces of a prompt -----------------------------------------------------------------


def chart_list(call):
    """One line per chart: its number, its headline and, if it has one, its title."""
    lines = []
    for n, chart in enumerate(call["charts"], start=1):
        title = f' ({chart["title"]})' if chart["title"] else ""
        lines.append(f'chart {n}: "{chart["headline"]}"{title}')
    return "\n".join(lines)


def lettered(entries):
    """The entries of a list of the prompts file ({letter: text}), one line each: "  (A) text"."""
    return "\n".join(f"  ({letter}) {text.strip()}" for letter, text in entries.items())


def pictures(call):
    """The paths of the chart pictures, in the order of the charts."""
    return [chart["visualization"] for chart in call["charts"]]


def dataset_files(call):
    """The files of the datasets that are attached to a request, in the order of the charts: the
    name that the model sees (chart_1.csv) and the path of the dataset in the repository."""
    return [{"name": f"chart_{n}.csv", "path": chart["dataset"]} for n, chart in enumerate(call["charts"], start=1)]


def datasets(call):
    """One line per chart with the name of the file that holds its dataset."""
    return "\n".join(f'dataset of chart {n} ("{chart["headline"]}"): {file["name"]}'
                     for n, (chart, file) in enumerate(zip(call["charts"], dataset_files(call)), start=1))


def tooltips(call):
    """One line per chart: how its tooltip shows a value and a time point of the dataset
    (snapshot.py, tooltip)."""
    lines = []
    for n, chart in enumerate(call["charts"], start=1):
        shown = chart["tooltip"]
        value = "the value" + (f' {shown["scale"]}' if shown["scale"] else "")
        if shown["decimals"] is None:
            value += ", with the decimals of the dataset (at most 3)"
        else:
            value += f', rounded to {shown["decimals"]} decimal{"" if shown["decimals"] == 1 else "s"}'
        if shown["suffix"]:
            value += f', followed by "{shown["suffix"]}"'
        if shown["time_point"]:
            where = f'the time point in the format "{shown["time_point"]}"'
        else:
            where = "the category by its name"
        lines.append(f'tooltip of chart {n} ("{chart["headline"]}"): {value}; {where}')
    return "\n".join(lines)


def shared(prompts):
    """The texts of the prompts file that the composer and the checker share, by the name of their
    placeholder."""
    names = ("dataset_format", "tooltip_format", "option_rule", "tooltip_rule", "number_format", "language")
    return {name: prompts[name].strip() for name in names}


def composition(call, prompts):
    """The description of the composition type of the item, for the composer and the checker."""
    return for_item(call, prompts, "text")


def composition_options(call, prompts):
    """How the options of an item of this composition type are built, for the composer only. It
    follows the rule for incorrect options in the same paragraph, so it starts with a space.
    Empty if the composition type has no such text."""
    text = for_item(call, prompts, "options")
    return f" {text}" if text else ""


def for_item(call, prompts, name):
    """A text of the composition type of the item ("text" or "options"), followed by what the
    type adds for the task of the item ("text_for_task", "options_for_task"), if it adds anything."""
    entry = prompts["compositions"][call["composition"]]
    parts = [entry.get(name, ""), entry.get(f"{name}_for_task", {}).get(call["tasks"][0]["task"], "")]
    return "\n".join(part.strip() for part in parts if part.strip())


def tasks(call, prompts):
    """The task or the two tasks of the item, each with the chart it is applied to and its task-specific text."""
    texts = prompts["tasks"]
    if len(call["tasks"]) == 1:
        only = call["tasks"][0]
        where = ", applied once to both charts together," if only["on"] == "both charts" else ""
        return f'the task the viewer does{where} is "{only["task"]}"; {texts[only["task"]].strip()}'
    first, second = call["tasks"]
    return (
        f'the first task, on {first["on"]}, is "{first["task"]}"; {texts[first["task"]].strip()}\n'
        f'the second task, on {second["on"]}, is "{second["task"]}"; {texts[second["task"]].strip()}\n'
        f'{prompts["two_tasks_note"].strip()}'
    )


# ----- The "part" format ------------------------------------------------------------------
#
# As in VILA, the model answers in numbered parts, each starting on a new line:
#   part 1: the question stem
#   part 2: (A) ... (B) ... (C) ... (D) ...
#   part 3: the correct answer
# Text before the first part (reasoning of the model) is ignored. So are notes that a model
# adds after the correct answer: the correct answer is the first paragraph of part 3.
# The checker starts its answer with one more part:
#   part 0: KEEP, REPAIR or REJECT, with the reasons of a reject and an explanation

PART = re.compile(r"^\W*part\s*(\d)\s*:", re.IGNORECASE | re.MULTILINE)
OUTCOMES = ("KEEP", "REPAIR", "REJECT")
OUTCOME_START = re.compile(rf"^[\s*]*(?:KEEP, REPAIR or REJECT\W*)?(?:{'|'.join(OUTCOMES)})[\s*]*(?:\[[^\]]*\])?[\s*.:–-]*")
BLANK_LINE = re.compile(r"\n\s*\n")
OPTION = re.compile(r"\(([A-D])\)\s*(.*?)\s*(?=\([A-D]\)|\Z)", re.DOTALL)
CHART_LINE = re.compile(r"^\W*chart\s*(\d)\b[^:\n]*:\s*(.+)$", re.IGNORECASE | re.MULTILINE)


def split_parts(answer):
    """{part number: text} of an answer. If a part occurs twice, the last one counts."""
    parts = {}
    matches = list(PART.finditer(answer))
    for match, following in zip(matches, matches[1:] + [None]):
        end = following.start() if following else len(answer)
        parts[int(match.group(1))] = answer[match.end():end].strip().strip("*").strip()
    return parts


def read_item(answer):
    """The item in an answer of the model. Parts that are missing stay empty."""
    parts = split_parts(answer)
    item = {
        "question_stem": parts.get(1, ""),
        "options": [text.strip() for _, text in OPTION.findall(parts.get(2, ""))],
        "correct_answer": BLANK_LINE.split(parts.get(3, ""))[0].strip(),   # without notes after a blank line
        # {chart number: [series]}, from lines such as "chart 1: series; series"
        "charts_and_series": {
            number: [name.strip() for name in names.split(";") if name.strip()]
            for number, names in CHART_LINE.findall(parts.get(4, ""))
        },
        "steps": parts.get(5, ""),
    }
    item["correct_option"] = correct_option(item)       # "A" to "D", or None
    return item


def item_text(item):
    """Question stem, options and correct answer in the "part" format, for the checker."""
    letters = "ABCD"
    options = "\n".join(f"  ({letters[i]}) {option}" for i, option in enumerate(item["options"]))
    return f'part 1: {item["question_stem"]}\npart 2:\n{options}\npart 3: {item["correct_answer"]}'


def correct_option(item):
    """The letter of the option that the correct answer names ("A" to "D"), or None.

    The correct answer may name the option by its letter, "(B) ...", or repeat its text.
    """
    options = item["options"]
    answer = item["correct_answer"].strip()
    # "(B) text" or just the letter "B"
    with_letter = re.match(r"^\W*\(([A-D])\)\s*(.*)$", answer, re.DOTALL) or re.match(r"^\W*([A-D])\W*()$", answer)
    if with_letter:
        position = "ABCD".index(with_letter.group(1))
        text = with_letter.group(2)
        fits = position < len(options) and (not text or normalized(text) == normalized(options[position]))
        return "ABCD"[position] if fits else None
    for position, option in enumerate(options[:4]):
        if normalized(option) == normalized(answer):
            return "ABCD"[position]
    return None


def read_outcome(answer, prompt):
    """The outcome of the checker in its answer (part 0).

    prompt: the block "checker" of the prompts file, whose reasons name the letters.
    The outcome is KEEP, REPAIR, REJECT or None if part 0 holds none of these words; the first
    one counts, after the list "KEEP, REPAIR or REJECT" that a model may repeat.
    The reasons are the letters in square brackets after REJECT, e.g. ["B", "C"] for "REJECT [B, C]".
    The explanation is the text that follows.
    """
    part = split_parts(answer).get(0, "")
    words = re.findall("|".join(OUTCOMES), part.replace("KEEP, REPAIR or REJECT", ""))
    outcome = words[0] if words else None
    brackets = re.search(r"REJECT\W*\[([^\]]*)\]", part)
    named = brackets.group(1) if brackets and outcome == "REJECT" else ""
    return {
        "outcome": outcome,
        "reasons": sorted(set(re.findall(rf"\b[{''.join(prompt['reasons'])}]\b", named))),
        # without the outcome and the reasons at its start: "REJECT [B, C]. The item ..."
        "explanation": OUTCOME_START.sub("", part),
    }


def normalized(text):
    """A text without case, extra spaces and a final full stop, for comparisons."""
    return re.sub(r"\s+", " ", text.replace("*", "")).strip().rstrip(".").casefold()
