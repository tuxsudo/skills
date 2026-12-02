# Calibrate and check the judge

Use this file at step 5 of SKILL.md. Calibration shows whether the judge agrees with people before you trust it on the full data.

## Contents

- Labels
- Metrics
- Gates
- Disagreement review
- Bias and reliability checks
- Report contents

## Labels

1. Write the label rule before you label. Example: "fail when the reply uses an insult."
2. Use labels from a person who knows the domain. Use code labels only for a criterion that a rule defines.
3. Use at least 20 labeled items, with at least 5 for each label. A secondary source suggests about 100 labeled items for each failure mode. Balance the labels when the real rate is skewed.
4. List few-shot example ids under `examples` in `judge.json`. The runner leaves those items out of the run and the calibration, because a judge scores an item in its own prompt too high. Record the ids in `brief.md`.

## Metrics

The positive class is `pass`.

- TPR (true positive rate): labeled `pass` items that the judge passed, divided by labeled `pass` items with a `pass` or `fail` verdict.
- TNR (true negative rate): labeled `fail` items that the judge failed, divided by labeled `fail` items with a `pass` or `fail` verdict.
- `unknown` verdicts are left out of both rates. The runner counts them separately.
- Invalid items fail the gate.

For a pairwise judge, agreement is the share of labeled items where the verdict equals the label.

Do not report accuracy alone. A judge that passes everything scores well on a set that is mostly `pass`.

## Gates

The default gates are TPR at least 0.9, TNR at least 0.9, and pairwise agreement at least 0.8. Set other values in judge.json.

- The 0.9 values come from a secondary source. Treat them as defaults.
- MT-Bench reports 81% agreement between human experts when ties are excluded. The 0.8 pairwise default sits near that level.

## Disagreement review

Review every labeled item where the verdict differs from the label. For each one, decide which part is wrong:

- The label is wrong. Fix the label. Log the change in brief.md.
- The prompt is ambiguous. Add a rule or an example to the prompt.
- The criterion covers two checks. Split it into two judges.

## Bias and reliability checks

| Check                  | How                                                  | Why                                                                                                                                    |
| ---------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Position, for pairwise | Read the consistency share in the summary            | Position bias. In MT-Bench, GPT-4 favored the first position in 30% of cases with the default prompt.                                  |
| Length                 | Compare scores and lengths by hand on about 10 items | Verbosity bias. In MT-Bench's padding test, Claude-v1 and GPT-3.5 preferred the padded answer in 91.3% of cases. GPT-4 did so in 8.7%. |
| Self-preference        | Compare `model` with `generator_model`               | LLM judges prefer their own outputs.                                                                                                   |
| Reliability            | Read the unanimity share in the summary              | LLM judges vary between runs. Anthropic says to test reliability before you scale.                                                     |

Isolation is a check too. The runner cannot verify subagent isolation. It holds only by instruction. Say so in the report. For inline runs, the labels may already be in the agent's context.

## Report contents

Report these items for each run:

- The gate result: PASS, FAIL, or UNCALIBRATED.
- TPR and TNR, or agreement, with the counts behind them.
- The counts for `unknown` and invalid verdicts.
- The unanimity share.
- The cost in USD from the runner. Write "not reported" for a subagent or inline run.
- The transport and its isolation.
- Up to five disagreements, each with its reason.
- The paths to brief.md and results.json.

Write UNCALIBRATED when no labels exist. Say that the run has no accuracy evidence.
