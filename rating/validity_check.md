# Validity check of the generated items

The instruction for the models that checked every item of the candidate bank, next to the rating by
people. The result is in `validity_check.json`. Two models checked each item (gpt-6.2-sol
and Claude Opus 5.5), and Claude Fable 5.2 checked the items again on which they differed.

## Purpose

- People give their opinion on an item. The validity check covers what can be worked out from the data, on every item.
- Several models and sessions check the same items, and each check of an item gives one record. The records of an item are compared by script, and the values on which they agree are the result of the validity check.
- A difference between two records has to be settled. So every compared field takes one of a few fixed values, and its value is either worked out from the data or decided by a test that this file states. A recheck then has a definite outcome: the calculation is repeated, or the test is applied. What is a matter of opinion or of degree is no compared field: it goes into a note (The record), or it is left to the raters.
- The check changes no item, and its answer does not take the place of the marked answer.

## What a checker gets

One item at a time, and nothing about other items.

- The question stem and the four options, in the order of the candidate bank (`candidate_bank.json`).
- For each chart of the item, as stage 1 records it (`stage1_calls.json`): its headline, title and series, its picture, its dataset as a CSV file, and what its tooltip shows (decimals, suffix, form of the time point).

The session that runs the checkers gives each checker this material: the texts in its request, the pictures and the datasets as paths of files. A checker opens these files and no other file of the run: not the candidate bank and not the files of the stages, which name the marked answer. Nothing but this instruction keeps it from them.

A checker does not get: the option marked as correct, the composition type and the tasks of the item, whether stage 3 repaired the item, and the records of other checkers. It does not get KPI tiles or info texts of the dashboard either, since no item may need them.

## Rules for every check

- **Values count as the tooltip shows them.** Two values that are equal at the decimals of the tooltip are equal. Where a tooltip sets no decimals, the values of the dataset count.
- **The dashboard's own names count.** A name, unit or time label that the dashboard shows is right, even where it looks odd.
- **These are no faults:** a question that is hard or takes many steps, an answer with many decimals where the data hold them, a series that shows only after a click on the legend, and a question that a reader of the dashboard would hardly ask.
- **`undetermined`** is the value for a check that the checker could not settle. It is never a guess at one of the other values.

## The checks

Each check gives one value from a fixed list. Where the value reports a problem, it also gives one reason from a fixed list and a note of one sentence that says what the problem is in this item. The reason `other` always needs the note.

### 1. Answer

Which of the four options are correct answers to the question? The checker works out the answer from the data and then looks at every option, not only at the first that fits.

| Field | Values |
|---|---|
| `correct_options` | the letters of all correct options, e.g. `["B"]`, `["A", "C"]` or `[]` |
| `answer` | `one`, `several`, `none`, `undetermined` |
| `answer_reason` | for `several`: `tie_at_tooltip_precision` (two values that decide the answer are shown as equal), `two_readings` (the stem can be read in two ways that give different options), `two_results_of_first_step` (the first step of a chain has two results), `rounding_not_stated`, `equal_options` (two options say the same), `other` |
| | for `none`: `not_among_options` (the question has an answer, and no option gives it), `not_in_data` (the answer needs values that the data of the charts do not hold), `stem_unclear` (it cannot be told what is asked), `outside_knowledge` (the answer needs something that the charts do not show), `other` |
| `own_answer` | the answer the checker worked out, as text. Free text, for the recheck |
| `threshold_on_value` | `yes`, `no`: whether a threshold or a bound that the stem names is equal to a value of the data that it is compared with, so that one word of the stem decides the answer ("über" is not "mindestens"). This is no fault. It marks the items on which two checkers most easily get different answers |

Two of the reasons are decided by a test:

- `two_readings` counts only if the checker writes down both readings in the note and they lead to different options of the four. Wording that is awkward and has one reading is no fault here; people rate it (clarity).
- `stem_unclear` counts only if the checker can write down no reading of the stem that the data could answer.

### 2. Both charts needed

For an item with two charts and a single answer: can it be answered from one chart alone? The check has two parts. The first looks at the question: does its answer depend on both charts? The second looks at the options: the checker takes each chart alone and tests the four options against it. If the data of one chart show every option but one to be wrong, that chart is enough to pick the answer.

| Field | Values |
|---|---|
| `charts_needed` | `both`, `chart_1_only`, `chart_2_only`, `not_applicable` (one chart, or one answer per chart), `undetermined` |
| `charts_reason` | for one chart only: `result_changes_nothing` (every possible result from the other chart leads to the same option), `stem_states_result` (the stem or the options already state the result from the other chart), `chart_not_used` (the question does not use the other chart), `other` |
| `one_chart_excludes_options` | `no`, `chart_1`, `chart_2`, `not_applicable` (one chart, or one answer per chart), `undetermined`: the chart whose data alone show every option but one to be wrong |

An item needs both charts if `charts_needed` is `both` and `one_chart_excludes_options` is `no`.

### 3. Composition

Which composition type does the item have as it is written? The checker names the type without knowing the label of the item. It decides by these questions, in this order, and takes the first that applies:

1. Does the item use one chart? Then `direct`.
2. Does it ask for one answer per chart, which do not depend on each other? Then `parallel`.
3. Does it ask for a result of one chart as well as for the single answer, or state such a result? Then `none_of_these`.
4. Can the result on each chart be worked out without the other chart, and the answer from these two results? Then `comparative`. This holds too for one task that goes over both charts.
5. Does the step on one chart need a result of the other chart as its input (a time point, a name, a set, a threshold)? Then `sequential`.
6. Else `none_of_these`.

| Field | Values |
|---|---|
| `composition` | `direct` (one chart), `parallel` (two questions asked together, one answer per chart), `comparative` (one answer from both charts: one task over both charts, or a result per chart and the two combined, e.g. which is higher, their difference), `sequential` (one answer: the result from one chart is the input of the step on the other chart), `none_of_these`, `undetermined` |
| `composition_reason` | for `none_of_these`: `asks_intermediate_result` (the stem asks for a result of one chart as well as for the single answer), `states_intermediate_result` (the stem or the options state it), `other` |

The tasks of an item are not checked: a step that is not exactly the labelled task is no fault.

### 4. Same kind of quantity

If the item compares two results from its two charts, calculates with them, or uses one as a threshold for the other: are the two of the same kind? Two quantities are of the same kind if a number means the same thing in both. The same unit is not enough.

The checker decides this by the listed differences and by nothing else. It first writes down what each of the two quantities is (the note `quantities_related`): what it measures, its unit and scale or base period, whether it is a level at a date or an amount over a period and of which length, and whether it is a value or a change. The two are of a `different_kind` if at least one of the listed differences holds between them, and of the `same_kind` otherwise. So:

- Two index values with the same base period are of the same kind, also a price index and a volume index.
- A series of a chart is a value, also where the dashboard calculates it as a balance or a rate (a trade balance, a change to the previous year). A difference, a rate or a range that the item itself calculates is a change.
- Two changes of the same kind over periods of the same length are of the same kind.

Whether the calculation says anything about the data is no part of this check. People rate it (relevance).

| Field | Values |
|---|---|
| `quantities` | `same_kind`, `different_kind`, `not_applicable` (the item relates no two numbers from its charts; time points, names, sets, orders and directions of a trend carry no unit), `undetermined` |
| `quantities_reason` | for `different_kind`: `different_units`, `different_scale_or_base` (thousands against millions, index values with different base periods), `level_and_amount_per_period` (a level at a date against an amount over a period), `different_periods` (amounts or changes over periods of different length), `value_and_change` (a value against a difference, a rate of change or a range), `share_and_rate` (two percentages that mean different things), `count_and_other` (a count against a rank or a label). This check has no reason `other` |

### 5. Stem matches the data

Do the series, categories, time points and units that the stem and the options name exist in the data of the item's charts, under names that the dashboard shows?

| Field | Values |
|---|---|
| `stem_matches_data` | `yes`, `no`, `undetermined` |
| `stem_reason` | for `no`: `series_not_in_chart`, `time_not_in_data` (a time point or period that the data do not hold), `wrong_unit_or_scale` (against the unit and scale that the dashboard shows), `not_identifiable` (a name of the stem fits more than one series of the item's charts, and the stem does not say which), `other` |

## The series needed

Next to the five checks, a checker names the series that the answer needs. This reports no fault. It lets a script mark the items whose answer needs a series that is hidden at page load (What a script derives), which a picture of the dashboard does not show.

| Field | Values |
|---|---|
| `series_needed` | per chart of the item, the names of the series that the answer needs, as the chart lists them and as the columns of its dataset are named, e.g. `{"chart_1": ["Bonitätschecks"], "chart_2": ["Dienstleistungsproduktion"]}`. `undetermined` if the checker could work out no answer |

A series is needed if the checker read its values to work out `own_answer`. So:

- A question about all series of a chart, or about those that meet a condition, needs every series of the chart.
- A series that only an incorrect option names is not needed.
- A series that the checker looked at and did not use is not needed.
- The time axis and the categories of a chart are no series.

Whether a series is shown is not the checker's matter: it does not judge this from the picture.

## The record

One record per item and checker.

```json
{
  "item": "0306",
  "checker": "<model>, <name for the session>",
  "round": 1,
  "correct_options": ["B"],
  "answer": "one",
  "answer_reason": null,
  "own_answer": "[116,8; 120,2]",
  "threshold_on_value": "no",
  "charts_needed": "both",
  "charts_reason": null,
  "one_chart_excludes_options": "no",
  "composition": "sequential",
  "composition_reason": null,
  "quantities": "not_applicable",
  "quantities_reason": null,
  "stem_matches_data": "yes",
  "stem_reason": null,
  "series_needed": {"chart_1": ["Bonitätschecks"], "chart_2": ["Dienstleistungsproduktion"]},
  "notes": {}
}
```

`checker` starts with the model, before a comma. `round` is 1 for the first check of an item and 2 for a recheck. `notes` holds the sentence for a check that reports a problem, under the name of its field, e.g. `{"charts_needed": "…"}`. A reason is `null` where the value needs none. A record uses only the values listed above.

Two more notes are free text and are never compared:

- `quantities_related`: for an item to which check 4 applies, what the two quantities are, one phrase each, e.g. "debt level at a date, Euro" and "tax revenue of one month, Euro". It lets a person settle a difference in check 4 by reading two lines.
- `label_doubt`: where the size of the values does not fit the unit or the scale that the dashboard names, e.g. values of a chart titled in gigawatt-hours that can only be megawatt-hours. The dashboard's own names still count for every check, so such an item passes them. The note brings the item to the author, who decides.

## What a script derives

Not part of a checker's record, and never done by a checker. An item whose records differ in a compared value, or hold `undetermined`, is checked again once by a model that has not checked it before. The derived values are in `validity_check.json`.

- **The value of a field:** the value that more than half of the records of the item hold, counted over the records of the first round and the recheck. With two checkers that differ, the recheck by a third model so decides between them, and the field is open if it gives a third value. A field without such a value after the recheck, or with the value `undetermined`, is open.

- **Against the marked answer:** `correct` (the marked option is the only correct one), `one_of_several`, `wrong` (another option is correct, or none), `undetermined`. This gives the model's answer to VILA's questions Answerable and Correctness.
- **Against the label:** whether `composition` is the composition type of the item. The two forms of a Comparative item in the bank (`comparative_one_task`, `comparative_operator`) both count as `comparative`.
- **Series shown:** `all_shown` (every series in `series_needed` is shown at page load), `some_hidden`, `undetermined`. The script reads this for each series from the snapshot (`visibleInitially`).
- **Between checkers:** the fields in which the records of an item differ. `series_needed` is compared per chart as a set, without the order of the names. An item is checked again if its checkers differ in a value, or if one of them reports `undetermined`. A difference in the reason alone, with the same value, is listed and needs no recheck. `own_answer` and the notes are listed and never compared.
