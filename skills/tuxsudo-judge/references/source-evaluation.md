# Evaluate the sources

Check two kinds of sources before you choose a judge type.

1. Facts the rubric depends on. Examples: a model name, a feature, or a study result.
2. Data the judge reads. Examples: outputs, reference text, and labels.

Write the results in `judges/<name>/brief.md` under "Sources".

## Facts the rubric depends on

Give each source a tier.

| Tier | Kind of source                                                                   | Use                                                                         |
| ---- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| A    | Vendor documentation, a paper that gives its method and data, or the code itself | Base a decision on it.                                                      |
| B    | Summary, newsletter, podcast, aggregator, or tutorial                            | Use it only when you mark it "secondary". Check it against a tier A source. |
| C    | Search snippet, forum post, or memory                                            | Mark it "unverified". Do not use it to decide.                              |

Check each tier A or B source:

1. Origin: Is this the original page, or a repost or summary?
2. Date: Is the feature still current? Check the deprecation page. Example: as of 2026-11-23, OpenAI's deprecations page lists a shutdown of Nov 30, 2026 for graders.
3. Evidence: What sample, dataset, and domain did the result use? Example: MT-Bench used 80 multi-turn questions. Its results may not hold for your domain.
4. Conflicts: Do two sources disagree? Record both claims. If you pick one, state that you did.
5. Fit: Does the study match your criterion and your task?

Treat a threshold from a secondary source as a default, not a rule. Example: the 90% TPR and TNR gate in calibration.md comes from a secondary skills repository. Say so in brief.md.

## Data the judge reads

Check each items file:

1. Provenance: Record which model wrote each output, and which prompt version.
2. Labels: Record who labeled the items and the rule they used.
3. Balance: Use at least 20 labeled items, with at least 5 for each label.
4. Leakage: List few-shot example ids under `examples` in `judge.json`. The runner keeps those items out of the calibration.
5. Coverage: Include hard cases, such as borderline, empty, very long, and off-topic items.

## Decide whether to continue

- Continue when every fact the decision depends on is tier A, or verified.
- Continue with a note when an unverified fact does not change the judge type. Write "unverified" in brief.md.
- When an unverified fact would change the judge type, choose the type that holds without that fact. Note the choice in brief.md.
- Continue without labels when none exist. Mark the result UNCALIBRATED.

## Source table

Write this table under "Sources" in brief.md:

| Source       | Tier       | Date         | Used for                         | Gap                           |
| ------------ | ---------- | ------------ | -------------------------------- | ----------------------------- |
| Name or path | A, B, or C | Date checked | The fact or the data it supports | What is missing or unverified |
