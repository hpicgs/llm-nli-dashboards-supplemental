"""Stage 1: Chart Selection.

Draws the items of the run: for each item its charts, and then its tasks, among the tasks that suit
the kinds of the charts (config/prompts.yaml, suitability). Direct items take each task once, with a
chart that suits it. All items of a dashboard draw their charts from one sampler, without
replacement, so that the charts are used about equally often. Where the composition has a rule for
pairs, two tasks whose results do not fit are replaced by a pair that fits (config/prompts.yaml,
results, takes and pairs). Two tasks that compare two numbers, or hand a number on, get two charts
with the same unit (config/units.yaml; config/prompts.yaml, with_unit). Where the composition asks
for it, two charts that share no time points and no names are replaced (with_overlap), and a pair
whose first task may not come first is replaced as well (not_first). Its output is one generation
call per item: the composition, the tasks, and for each drawn chart a dataset, a screenshot and
what its tooltip shows (snapshot.py, tooltip).

A configuration can allot the items of a composition with two tasks in the place of a number of
items per dashboard (allotted): every pair of tasks that fits is then drawn equally often, each
time on another dashboard where possible, the dashboards get items by their number of pairs of
charts, and a pair of charts is not used again and again (draw_allotted). These calls follow the
calls of items_per_dashboard.

    python generation/stage1_select.py [config.yaml]

Writes generation/runs/<run>/stage1_calls.json and generation/runs/<run>/datasets/.
"""

import random

from common import REPO, load_config, load_prompts, load_units, run_folder, write_json
from snapshot import chart_coverage, dataset_text, load_charts


class Sampler:
    """Random sampling without replacement from a fixed set of values.

    When no value is left to draw, the full set is added again in a new random order.
    The values are therefore drawn about equally often.
    """

    def __init__(self, values, rng):
        self.values = list(values)
        self.rng = rng
        self.remaining = []         # the values not yet drawn, in random order

    def draw(self, allowed=None, exclude=None):
        """Draws the next value. With `allowed`, only a value of this set is drawn, and a value
        given as `exclude` is not drawn. The values passed over stay for later draws."""
        def can_be_drawn(value):
            return value != exclude and (allowed is None or value in allowed)

        if not any(can_be_drawn(value) for value in self.remaining):
            self.remaining += self.rng.sample(self.values, len(self.values))
        value = next(value for value in self.remaining if can_be_drawn(value))
        self.remaining.remove(value)
        return value


def tasks_with_charts(names, number_of_charts):
    """Each task of an item with the chart it is applied to: "chart 1", "chart 2" or "both charts".

    An item has one task per chart, or a single task that is applied to both charts together
    (Comparative items with the task Correlate or Filter).
    """
    if len(names) == number_of_charts:
        return [{"task": name, "on": f"chart {n}"} for n, name in enumerate(names, start=1)]
    return [{"task": names[0], "on": "both charts"}]


MAX_ATTEMPTS = 100      # charts are drawn again when no task suits all of them


def candidate_tasks(prompts, rule, kinds):
    """The tasks a task of an item may take: those of the composition (only_tasks, if given)
    that suit every chart of the item."""
    allowed = set(rule.get("only_tasks", prompts["tasks"]))
    for kind in kinds:
        allowed &= set(prompts["suitability"][kind])
    return [task for task in prompts["tasks"] if task in allowed]


def fitting_kinds(prompts, pairs, first, second):
    """The kinds of result through which two tasks fit under a rule for pairs; none if the tasks
    do not fit (config/prompts.yaml, results and takes)."""
    returned = [kind for kind, tasks in prompts["results"].items() if first in tasks]
    if pairs == "same result":      # the two results are compared or combined
        return [kind for kind in returned if second in prompts["results"][kind]]
    if pairs == "handed on":        # the result of the first task is an input of the second
        return [kind for kind in returned if second in prompts["takes"][kind]]
    raise SystemExit(f'unknown rule for pairs in the prompts file: "{pairs}"')


def needs_unit(prompts, pairs, first, second):
    """Whether two tasks that fit need two charts with the same unit: they fit only through a
    kind of result that carries a unit, e.g. two numbers that are compared
    (config/prompts.yaml, with_unit)."""
    return all(kind in prompts["with_unit"] for kind in fitting_kinds(prompts, pairs, first, second))


def chart_units(dashboard, charts, table):
    """The unit of each chart of a dashboard, as the table of units gives it (config/units.yaml):
    {chart number: unit}. A unit is a text, or one text per series where the series of a chart
    have different units. Returns None for a dashboard that the table does not hold.

    The table is kept by hand, so its entries are checked against the charts of the snapshot.
    """
    if dashboard not in table:
        print(f"no units for {dashboard} in config/units.yaml: its items are drawn without the rule for units")
        return None
    entries = {entry["chart"]: entry for entry in table[dashboard]}
    for chart in charts:
        entry = entries.get(chart["number"])
        if entry is None or entry["headline"] != chart["headline"]:
            raise SystemExit(f'config/units.yaml: chart {chart["number"]} of {dashboard} '
                             f'is "{chart["headline"]}" in the snapshot')
        if isinstance(entry["unit"], dict) and set(entry["unit"]) != {s["name"] for s in chart["series"]}:
            raise SystemExit(f'config/units.yaml: chart {chart["number"]} of {dashboard} '
                             f'does not give a unit for exactly the series of the snapshot')
    return {number: entry["unit"] for number, entry in entries.items()}


def units(chart):
    """The units of a chart as a set: one unit, or the units of its series."""
    unit = chart["unit"]
    return set(unit.values()) if isinstance(unit, dict) else {unit}


def draw_task(task_samplers, rng, slot, options):
    """Draws the task of one slot of an item, or a pair of tasks (slot "pair").
    Each slot and each set of options has its own sampler, so that every task and every pair
    is drawn about equally often."""
    key = (slot, tuple(options))
    if key not in task_samplers:
        task_samplers[key] = Sampler(options, rng)
    return task_samplers[key].draw()


def one_unit(drawn, tasks, pairs, rule, usable, prompts, task_samplers, unit_rng):
    """Applies the rule for units to a drawn item with two tasks.
    Returns (charts, tasks), or None if the item cannot be drawn on these charts.

    Nothing changes if the tasks need no unit, or if the two charts have a unit in common. If they
    have none, chart 1 stays: chart 2 is replaced by a chart that has a unit of chart 1 and suits
    both tasks, or, if the dashboard has no such chart, the tasks are replaced by a pair that
    needs no unit.
    """
    first, second = (usable[i] for i in drawn)
    if first["unit"] is None or not needs_unit(prompts, rule["pairs"], *tasks) or units(first) & units(second):
        return drawn, tasks
    partners = [i for i, chart in enumerate(usable)
                if i != drawn[0] and units(first) & units(chart)
                and all(task in prompts["suitability"][chart["kind"]] for task in tasks)]
    if partners:
        partner = unit_rng.choice(partners)
        print(f'unit rule: {" + ".join(tasks)} on "{first["headline"]}": chart 2 is '
              f'"{usable[partner]["headline"]}" instead of "{second["headline"]}"')
        return [drawn[0], partner], tasks
    without_unit = [pair for pair in pairs if not needs_unit(prompts, rule["pairs"], *pair)]
    if not without_unit:
        return None
    replaced = list(draw_task(task_samplers, unit_rng, "pair without unit", without_unit))
    print(f'unit rule: no chart has a unit of "{first["headline"]}": '
          f'{" + ".join(replaced)} instead of {" + ".join(tasks)}')
    return drawn, replaced


def charts_overlap(first, second):
    """Whether two charts overlap, so that a result of one chart can refer to something on the
    other: both have a time axis and cover a common period, or a name of a category or a series is
    on both (snapshot.py, chart_coverage)."""
    if first["time"] and second["time"]:
        return first["time"][0] <= second["time"][1] and second["time"][0] <= first["time"][1]
    return bool(first["names"] & second["names"])


def with_overlap(drawn, tasks, rule, usable, coverage, prompts, overlap_rng):
    """Applies the rule for the overlap to a drawn item with two charts. Returns the charts, or None if the item cannot be drawn
    on them.

    Nothing changes if the two charts overlap (charts_overlap). If they do not, chart 2 is
    replaced by a chart that overlaps with chart 1, or, if the dashboard has no such chart,
    chart 1 by a chart that overlaps with chart 2. The new chart suits the tasks, and it has
    a unit of the chart that stays if the tasks need one unit. It is picked at random among these
    charts and not taken from the pool, as a chart that is replaced for its unit (one_unit).
    """
    if charts_overlap(coverage[drawn[0]], coverage[drawn[1]]):
        return drawn
    one_unit_needed = "pairs" in rule and needs_unit(prompts, rule["pairs"], *tasks)

    def partners(stays):
        return [i for i, chart in enumerate(usable)
                if i not in drawn and charts_overlap(coverage[i], coverage[stays])
                and all(task in prompts["suitability"][chart["kind"]] for task in tasks)
                and (not one_unit_needed or usable[stays]["unit"] is None or units(chart) & units(usable[stays]))]

    for position, stays in ((1, drawn[0]), (0, drawn[1])):      # replace chart 2 if possible, else chart 1
        choices = partners(stays)
        if choices:
            partner = overlap_rng.choice(choices)
            print(f'overlap: "{usable[stays]["headline"]}" gets "{usable[partner]["headline"]}" as chart '
                  f'{position + 1} instead of "{usable[drawn[position]]["headline"]}"')
            replaced = list(drawn)
            replaced[position] = partner
            return replaced
    return None


def allowed_first(drawn, tasks, rule, usable, prompts, task_samplers, first_rng):
    """Applies the rule for the first task to a drawn pair of tasks. Returns the tasks, or None if
    no pair can be drawn on these charts.

    Nothing changes if the first task may come first in the composition. If it may not
    (config/prompts.yaml, not_first), the pair is replaced by a pair that fits, has another
    first task and suits the two charts: it needs no unit, or the charts have one in common.
    """
    if tasks[0] not in rule["not_first"]:
        return tasks
    first, second = (usable[i] for i in drawn)
    same_unit = first["unit"] is None or bool(units(first) & units(second))
    options = candidate_tasks(prompts, rule, [first["kind"], second["kind"]])
    pairs = [(a, b) for a in options for b in options
             if a not in rule["not_first"] and fitting_kinds(prompts, rule["pairs"], a, b)
             and (same_unit or not needs_unit(prompts, rule["pairs"], a, b))]
    if not pairs:
        return None
    replaced = list(draw_task(task_samplers, first_rng, "pair with another first task", pairs))
    print(f'first task: {" + ".join(replaced)} instead of {" + ".join(tasks)} on "{first["headline"]}"')
    return replaced


def draw_item(chart_sampler, rule, usable, coverage, prompts, task_samplers, rngs):
    """Draws the charts of an item, then its tasks. Returns (charts, tasks), or None if no
    drawn set of charts has a suitable task for each slot, or a pair of tasks that fits.

    Each task is drawn on its own. Where the composition has a rule for pairs, two tasks whose
    results do not fit are replaced by a pair that fits, and two tasks that need one unit get two
    charts with the same unit (one_unit). Where the composition asks for it, two charts that do
    not overlap are replaced (with_overlap), and so is a pair whose first task may not come first
    (allowed_first). Every replacement is drawn with a random generator of its own (rngs: "pairs",
    "units", "overlap", "first"), so that the rules change no other draw of the run.
    """
    rng = rngs["draw"]
    for _ in range(MAX_ATTEMPTS):
        first = chart_sampler.draw()
        drawn = [first] if rule["charts"] == 1 else [first, chart_sampler.draw(exclude=first)]
        kinds = [usable[i]["kind"] for i in drawn]
        options = [candidate_tasks(prompts, rule, kinds) for _ in range(rule["tasks"])]
        if not all(options):
            continue
        if "pairs" in rule:
            pairs = [(a, b) for a in options[0] for b in options[1] if fitting_kinds(prompts, rule["pairs"], a, b)]
            if not pairs:
                continue
        tasks = [draw_task(task_samplers, rng, slot, choices) for slot, choices in enumerate(options)]
        if "pairs" in rule and tuple(tasks) not in pairs:
            tasks = list(draw_task(task_samplers, rngs["pairs"], "pair", pairs))
        if "pairs" in rule:
            item = one_unit(drawn, tasks, pairs, rule, usable, prompts, task_samplers, rngs["units"])
            if item is None:
                continue
            drawn, tasks = item
        if rule.get("overlap"):
            drawn = with_overlap(drawn, tasks, rule, usable, coverage, prompts, rngs["overlap"])
            if drawn is None:
                continue
        if rule.get("not_first"):
            tasks = allowed_first(drawn, tasks, rule, usable, prompts, task_samplers, rngs["first"])
            if tasks is None:
                continue
        return drawn, tasks
    return None


def draw_each_task_once(chart_sampler, usable, prompts, rng):
    """One item per task, in random order. Each item takes the next chart of the sampler that
    suits its task, so that these items draw their charts without replacement as the other items
    do. Returns a list of (charts, tasks) like draw_item; a task with no suitable chart is skipped."""
    items = []
    for task in rng.sample(list(prompts["tasks"]), len(prompts["tasks"])):
        fits = {i for i, chart in enumerate(usable) if task in prompts["suitability"][chart["kind"]]}
        if not fits:
            print(f"skipped: no chart suits {task}")
            continue
        items.append(([chart_sampler.draw(allowed=fits)], [task]))
    return items


def task_pairs(prompts, rule):
    """Every pair of tasks that a composition with a rule for pairs can hold: the two tasks fit,
    and the first one may come first (config/prompts.yaml, results, takes and not_first)."""
    tasks = rule.get("only_tasks", prompts["tasks"])
    return [(a, b) for a in tasks for b in tasks
            if a not in rule.get("not_first", []) and fitting_kinds(prompts, rule["pairs"], a, b)]


def draw_allotted(settings, boards, prompts, pair_uses, rng):
    """Draws the items of the allotted compositions for all dashboards together. Returns a list
    of (dashboard, composition, charts, tasks).

    Every pair of tasks of a composition gets the same number of items
    (dashboards_per_task_pair), each on another dashboard as long as one is left. A dashboard
    aims at a share of the items of a composition that follows its number of pairs of charts
    that can form an item, and the next item goes to the dashboard that is furthest below its
    share. On a dashboard, an item takes the two charts that are used least so far.

    The charts of an item keep the rules of the other draws: each task suits its chart, the two
    charts overlap where the composition asks for it, and they have a unit in common if the
    tasks need one. Three limits hold on top: a pair of charts never gets the same tasks twice,
    it gets at most items_per_chart_pair items of all compositions with two charts
    (pair_uses, which holds the items drawn before), and at most unit_items_per_chart_pair items
    whose tasks need one unit. The items are drawn in rounds, one item per pair of tasks in each
    round, and the pairs of tasks that need one unit come first in a round, since few pairs of
    charts can hold them. An item that fits nowhere is not drawn, and this is printed.
    """
    chart_uses = {}     # (dashboard, chart): items of this draw on the chart
    unit_uses = {}      # (dashboard, pair of charts): items whose tasks need one unit
    taken = set()       # (dashboard, composition, tasks with their charts)
    assigned = {}       # (composition, dashboard): items drawn
    share = {}          # (composition, dashboard): the number of items the dashboard aims at

    def can_pair(rule, dashboard, i, j):
        coverage = boards[dashboard]["coverage"]
        return not rule.get("overlap") or charts_overlap(coverage[i], coverage[j])

    def same(rule, tasks, i, j):
        """The tasks with their charts, without their order where the order has no meaning."""
        with_charts = ((tasks[0], i), (tasks[1], j))
        return frozenset(with_charts) if rule["pairs"] == "same result" else with_charts

    def choices(composition, rule, tasks, dashboard):
        """The pairs of charts of a dashboard that can hold the tasks, the least used ones first."""
        usable = boards[dashboard]["usable"]
        one_unit_needed = needs_unit(prompts, rule["pairs"], *tasks)
        found = []
        for i, first in enumerate(usable):
            for j, second in enumerate(usable):
                pair = (dashboard, frozenset((i, j)))
                if (i == j or tasks[0] not in prompts["suitability"][first["kind"]]
                        or tasks[1] not in prompts["suitability"][second["kind"]]
                        or not can_pair(rule, dashboard, i, j)
                        or pair_uses.get(pair, 0) >= settings["items_per_chart_pair"]
                        or (dashboard, composition, same(rule, tasks, i, j)) in taken):
                    continue
                if one_unit_needed and first["unit"] is not None and (
                        not units(first) & units(second)
                        or unit_uses.get(pair, 0) >= settings["unit_items_per_chart_pair"]):
                    continue
                uses = chart_uses.get((dashboard, i), 0) + chart_uses.get((dashboard, j), 0)
                found.append((pair_uses.get(pair, 0), uses, rng.random(), i, j))
        return sorted(found)

    jobs = []
    for composition, per_pair in settings["dashboards_per_task_pair"].items():
        rule = prompts["compositions"][composition]
        pairs = task_pairs(prompts, rule)
        chart_pairs = {dashboard: sum(can_pair(rule, dashboard, i, j)
                                      for i in range(len(board["usable"])) for j in range(i))
                       for dashboard, board in boards.items()}
        for dashboard, number in chart_pairs.items():
            share[composition, dashboard] = len(pairs) * per_pair * number / sum(chart_pairs.values())
        jobs += [(composition, rule, tasks, per_pair) for tasks in pairs]
    rng.shuffle(jobs)
    jobs.sort(key=lambda job: not needs_unit(prompts, job[1]["pairs"], *job[2]))    # one unit first

    items = []
    holds = {}          # (composition, tasks): the dashboards that hold this pair of tasks
    rounds = max(settings["dashboards_per_task_pair"].values())
    for composition, rule, tasks, per_pair in [job for n in range(rounds) for job in jobs if n < job[3]]:
        options = {dashboard: choices(composition, rule, tasks, dashboard) for dashboard in boards}
        options = {dashboard: found for dashboard, found in options.items() if found}
        held = holds.setdefault((composition, tasks), set())
        new = [dashboard for dashboard in options if dashboard not in held]
        if not options:
            print(f'allotted: {composition}, {" + ".join(tasks)}: no pair of charts is left, one item less')
            continue
        if not new:
            print(f'allotted: {composition}, {" + ".join(tasks)}: a second item on a dashboard')
        dashboard = max(new or options, key=lambda d: (
            share[composition, d] - assigned.get((composition, d), 0), rng.random()))
        *_, i, j = options[dashboard][0]
        pair = (dashboard, frozenset((i, j)))
        pair_uses[pair] = pair_uses.get(pair, 0) + 1
        if needs_unit(prompts, rule["pairs"], *tasks):
            unit_uses[pair] = unit_uses.get(pair, 0) + 1
        for chart in (i, j):
            chart_uses[dashboard, chart] = chart_uses.get((dashboard, chart), 0) + 1
        taken.add((dashboard, composition, same(rule, tasks, i, j)))
        assigned[composition, dashboard] = assigned.get((composition, dashboard), 0) + 1
        held.add(dashboard)
        items.append((dashboard, composition, [i, j], list(tasks)))

    for (composition, dashboard), aim in share.items():
        print(f'allotted: {composition}, {dashboard}: {assigned.get((composition, dashboard), 0)} items '
              f'(share by its pairs of charts: {aim:.1f})')
    order = list(boards)
    return sorted(items, key=lambda item: (order.index(item[0]), list(settings["dashboards_per_task_pair"]).index(item[1])))


def main():
    config = load_config()
    prompts = load_prompts(config)
    folder = run_folder(config)
    if (folder / "stage2_candidates.json").exists():
        raise SystemExit(f"{folder} already holds items of stage 2. Use a new run name in the configuration.")

    (folder / "datasets").mkdir(parents=True, exist_ok=True)

    rng = random.Random(config["seed"])
    rngs = {
        "draw": rng,
        "pairs": random.Random(f'pairs {config["seed"]}'),      # replaces pairs of tasks that do not fit (draw_item)
        "units": random.Random(f'units {config["seed"]}'),      # replaces charts or tasks for the rule for units (one_unit)
        # replaces charts that do not overlap (with_overlap)
        "overlap": random.Random(f'fields {config["seed"]}'),
        "first": random.Random(f'first {config["seed"]}'),      # replaces pairs whose first task may not come first (allowed_first)
    }
    table_of_units = load_units()
    calls = []
    allotted = config.get("allotted")   # compositions whose items are drawn for all dashboards together (draw_allotted)
    boards = {}         # for each dashboard its name and its usable charts
    pair_uses = {}      # (dashboard, pair of charts): items with these two charts

    def add_call(dashboard, composition, drawn, names):
        board = boards[dashboard]
        if len(drawn) == 2:
            pair = (dashboard, frozenset(drawn))
            pair_uses[pair] = pair_uses.get(pair, 0) + 1
        calls.append({
            "id": f"{len(calls) + 1:04d}",
            "dashboard": dashboard,
            "dashboard_name": board["name"],
            "composition": composition,
            "tasks": tasks_with_charts(names, len(drawn)),
            "charts": [board["usable"][i] for i in drawn],
        })

    for dashboard in config["dashboards"]:
        dashboard_name, charts = load_charts(dashboard)
        unit_of = chart_units(dashboard, charts, table_of_units)

        # Datasets: the full data of each chart.
        usable = []
        coverage = []    # for each usable chart, what another chart can refer to on it (charts_overlap)
        for chart in charts:
            if chart["kind"] not in prompts["suitability"]:
                print(f'left out (kind of chart not in the design space): {dashboard}, chart {chart["number"]}, {chart["kind"]}')
                continue
            text = dataset_text(chart)
            if len(text) > config["max_dataset_characters"]:
                print(f'left out (large dataset): {dashboard}, chart {chart["number"]}, {chart["headline"]}')
                continue
            name = f'{dashboard.replace("/", "__")}__{chart["number"]:02d}.csv'
            (folder / "datasets" / name).write_text(text, encoding="utf-8")
            coverage.append(chart_coverage(chart))
            usable.append({
                "number": chart["number"],
                "headline": chart["headline"],
                "title": chart["title"],
                "series": [s["name"] for s in chart["series"]],
                "unit": unit_of[chart["number"]] if unit_of else None,
                "kind": chart["kind"],
                "tooltip": chart["tooltip"],
                "dataset": (folder / "datasets" / name).relative_to(REPO).as_posix(),
                "visualization": chart["screenshot"],
            })

        boards[dashboard] = {"name": dashboard_name, "usable": usable, "coverage": coverage}
        chart_sampler = Sampler(range(len(usable)), rng)     # one for all items of the dashboard
        for composition, count in config["items_per_dashboard"].items():
            rule = prompts["compositions"][composition]
            if allotted and composition in allotted["dashboards_per_task_pair"]:
                raise SystemExit(f"{composition} is in items_per_dashboard and in allotted: give it one of the two")
            if rule["charts"] > len(usable):
                print(f"skipped: {dashboard} has too few usable charts for {composition}")
                continue
            if rule.get("each_task_once"):
                if count % len(prompts["tasks"]):
                    raise SystemExit(f"{composition}: items_per_dashboard must be {len(prompts['tasks'])} "
                                     f"or a multiple of it, so that each task is drawn equally often")
                drawn_items = []
                for _ in range(count // len(prompts["tasks"])):     # each round takes every task once
                    drawn_items += draw_each_task_once(chart_sampler, usable, prompts, rng)
            else:
                task_samplers = {}
                drawn_items = []
                for _ in range(count):
                    item = draw_item(chart_sampler, rule, usable, coverage, prompts, task_samplers, rngs)
                    if item is None:
                        print(f"skipped: {dashboard}, {composition}: no charts with a suitable task")
                        continue
                    drawn_items.append(item)
            for drawn, names in drawn_items:
                add_call(dashboard, composition, drawn, names)

    if allotted:        # after the other calls, with a random generator of its own
        allotted_rng = random.Random(f'allotted {config["seed"]}')
        for dashboard, composition, drawn, names in draw_allotted(allotted, boards, prompts, pair_uses, allotted_rng):
            add_call(dashboard, composition, drawn, names)

    write_json(folder / "stage1_calls.json", calls)
    print(f"{len(calls)} generation calls written to {folder / 'stage1_calls.json'}")


if __name__ == "__main__":
    main()
