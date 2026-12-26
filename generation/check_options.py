"""Check of the options of a candidate bank: items whose options give the correct answer away.

Works on the texts of the options alone, without a model, the charts or the data.
It looks for two patterns:

- overlap: the options are sets (of time points or names), and the correct answer is the only
  option that is the overlap of two other options.
- shared parts: the options have parts at fixed places (the two bounds of a range, or the two
  results of an item separated by a semicolon), one value is the most frequent at every place,
  and the correct answer is the only option that holds all of these values.

    python generation/check_options.py [config.yaml]

Reads generation/runs/<run>/candidate_bank.json, prints the items it finds and writes them to
generation/runs/<run>/options_check.json. It changes no item: what happens to an item that it
finds is decided by the author.
"""

import re
from collections import Counter
from itertools import combinations

from common import load_config, read_json, run_folder, write_json

RANGE = re.compile(r"^\[(.+?)[;,] (.+?)\](.*)$")      # "[98,3; 104,1] Indexpunkte": a range with two bounds
ORDER = re.compile(r" → | > | – | < ")                # an order of names or time points is not a set


def parts(option):
    """The parts of an option at fixed places, or None: the bounds of a range, or the results
    that a semicolon separates."""
    option = option.strip()
    found = RANGE.match(option)
    if found:
        return [found.group(1).strip(), found.group(2).strip()]
    if "; " in option:
        return [part.strip() for part in option.split("; ")]
    return None


def elements(option):
    """The elements of an option that is a set, or None: names or time points joined by commas
    and "und". An order, a range and an option with a semicolon are no sets."""
    option = option.strip()
    if RANGE.match(option) or ORDER.search(option) or "; " in option:
        return None
    found = [element.strip() for element in re.split(r", | und ", option) if element.strip()]
    if any(re.fullmatch(r"[\d.,%\s]+", element) for element in found):      # "1,5" is a number, not a set
        return None
    return frozenset(found)


def overlap(options, key):
    """Whether the correct answer is the only option that is the overlap of two other options."""
    sets = [elements(option) for option in options]
    if any(one is None for one in sets) or max(len(one) for one in sets) < 2:
        return None
    is_overlap = [any(a != i and b != i and sets[a] & sets[b] == sets[i]
                      and sets[a] != sets[i] and sets[b] != sets[i]
                      for a, b in combinations(range(len(sets)), 2))
                  for i in range(len(sets))]
    if is_overlap[key] and sum(is_overlap) == 1:
        return "the correct answer is the only option that is the overlap of two other options"
    return None


def shared_parts(options, key):
    """Whether the correct answer is the only option that holds the most frequent value at every
    place of the options."""
    split = [parts(option) for option in options]
    if any(one is None for one in split) or len({len(one) for one in split}) != 1:
        return None
    most = []
    for place in zip(*split):
        (value, count), *rest = Counter(place).most_common()
        if rest and rest[0][1] == count:        # no value is the most frequent one at this place
            return None
        most.append(value)
    holds_all = [one == most for one in split]
    if holds_all[key] and sum(holds_all) == 1:
        return "the correct answer is the only option that holds the most frequent value of every part"
    return None


def main():
    folder = run_folder(load_config())
    bank = read_json(folder / "candidate_bank.json")
    if bank is None:
        raise SystemExit(f"{folder} holds no candidate bank")
    found = []
    for item in bank:
        key = "ABCD".index(item["correct_option"])
        for pattern, check in (("overlap", overlap), ("shared parts", shared_parts)):
            cue = check(item["options"], key)
            if cue:
                found.append({"id": item["id"], "composition": item["composition"], "pattern": pattern,
                              "cue": cue, "options": item["options"], "correct_option": item["correct_option"]})
                print(f'{item["id"]} ({item["composition"]}): {pattern}')
    write_json(folder / "options_check.json", found)
    with_sets = sum(all(elements(option) is not None for option in item["options"])
                    and max(len(elements(option)) for option in item["options"]) > 1 for item in bank)
    with_parts = sum(all(parts(option) is not None for option in item["options"]) for item in bank)
    print(f"{len(found)} of {len(bank)} items found ({with_sets} items have sets as options, "
          f"{with_parts} have options with parts); written to {folder / 'options_check.json'}")


if __name__ == "__main__":
    main()
