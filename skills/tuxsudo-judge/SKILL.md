---
name: tuxsudo-judge
description: Builds an LLM judge or code grader for a task, checks it against labeled items, and runs it on the data. Evaluates the sources and the criterion, picks the judge type, writes the judge files, and reports TPR, TNR, and agreement. Use when the user asks to judge, grade, score, rate, compare, or evaluate outputs, answers, summaries, or agent runs, to build an LLM-as-judge, or to check whether a judge is reliable. Not for running this repo's skill evals (npm run evals) or for writing SKILL.md files (tuxsudo-agent-docs).
metadata: {version: "1.0.0"}
---

# Judge

Build a judge that fits the task. Check it against labeled items. Run it on the data.

`<skill-dir>` means `.agents/skills/tuxsudo-judge` in this project. The runner is `<skill-dir>/scripts/run-judge.ts`. Run it with `node`. It needs no build step.

Put each judge in `judges/<name>/` in the project. Name the folder after the criterion, such as `judges/tone-check/`. Use another folder only when the user names one.

## Steps

1. Evaluate the sources.
   1. Read [source-evaluation.md](references/source-evaluation.md).
   2. List each source with its tier, its date, and its gaps.
   3. Write the list under "Sources" in `judges/<name>/brief.md`.
2. Evaluate the target.
   1. Read "Target questions" in [judge-selection.md](references/judge-selection.md).
   2. Answer each question in one line under "Target" in `brief.md`.
3. Choose the judge type.
   1. Apply the decision order in [judge-selection.md](references/judge-selection.md).
   2. Write the type, its rule number, and a runner-up under "Type" in `brief.md`.
4. Write the judge.
   1. Read [judge-templates.md](references/judge-templates.md).
   2. Write `judge.json`.
   3. Write `prompt.md` for an LLM judge, or `grade.ts` for a code judge.
   4. Write `items.json` from the user's data. Put each label in a `label` field. Name each id without a label word. If the prompt shows any items as few-shot examples, list their ids under `examples` in `judge.json`.
5. Choose the transport. A code judge makes no model call, so skip this step for it.
   1. Read [transports.md](references/transports.md).
   2. Run the preflight: `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json --preflight`.
   3. If it exits 0, use the CLI.
   4. If it exits 1 and this session has the Agent tool, use subagents.
   5. Otherwise, use inline. Inline is the last resort.
   6. Write the transport under "Transport" in `brief.md`.
6. Calibrate the judge before the full run.
   1. Read [calibration.md](references/calibration.md).
   2. Run a dry run to count the model calls: `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json --dry-run`.
   3. Run the labeled items only, with the transport from step 5. For the CLI, the command is `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json --labeled-only`. For subagents or inline, follow [transports.md](references/transports.md).
   4. Read the gate. If it fails, read each disagreement. Fix the cause. Run step 6.3 again. After three revisions, stop. Report the disagreements.
   5. When the gate passes, run all items with the same transport. For the CLI, the command is `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json`.
7. Report the result. See "Report" below.

A CLI call starts a Claude Code process and costs money. Run the dry run first so the user sees the call count.

## Rules

- Do not create labels with a model. A model's labels carry its own biases, so calibration would measure the judge against itself. Use labels from a person. Use code labels only for a criterion that a rule defines.
- Do not change a label to match a verdict. Change a label only when it is wrong. Log the change in `brief.md`.
- List few-shot example ids under `examples` in `judge.json`. The judge sees each example in its prompt, so it scores that item too high. The runner leaves those items out of the run and the calibration. Record the ids in `brief.md`.
- Do not use a 1 to 5 scale unless the user needs a gradient. Adjacent levels are subjective, so scores drift.
- Run a pairwise judge in both orders. One order mixes the judge's position bias into the verdict.
- Do not report accuracy alone. A judge that passes everything looks accurate on a mostly-pass set. Report TPR and TNR.
- Use a judge model other than the generator when you can. LLM judges favor their own outputs.
- Do not add a dependency. Write each helper, such as a similarity metric, inside `grade.ts`.
- Do not mix transports. Each transport gives different isolation. A subagent alias does not pin a model version. Use the same transport for calibration and for the full run.
- Keep label words out of item ids, such as `pass` or `fail`. The render manifest lists every id, and subagent and inline runs read it. An id with a label word gives the label away.
- For an inline run, do not open `items.json` or `results.json`. Labels in the agent's context bias its verdicts. If you wrote the labels in this session, say so in the report.
- Keep each subagent prompt to its two file paths. Keep labels, ids, and the items file out of it. A subagent that reads them can use a label when it judges.

## Report

Write the final reply in this order:

1. Gate: PASS, FAIL, or UNCALIBRATED, the judge type, the transport, and its isolation. For inline, write NOT ISOLATED.
2. Calibration: TPR and TNR, or agreement, with the counts behind each.
3. Results: verdict counts, invalid count, consistency share, and cost. Write "not reported" for the cost of a subagent or inline run.
4. Disagreements: up to five, each with the reason it differs from its label.
5. Paths: the judge folder, `brief.md`, `results.json`, and the render folder in the OS temp folder when you used one.
6. Not run: anything skipped. Write UNCALIBRATED when no labels exist.

## Files in this skill

- [source-evaluation.md](references/source-evaluation.md): tiers for facts, checks for data. Read it at step 1.
- [judge-selection.md](references/judge-selection.md): target questions, judge types, and the decision order. Read it at steps 2 and 3.
- [judge-templates.md](references/judge-templates.md): the judge.json fields, prompt templates, and the output contract. Read it at step 4.
- [transports.md](references/transports.md): the CLI, subagent, and inline transports, and how the preflight picks one. Read it at step 5.
- [calibration.md](references/calibration.md): labels, metrics, gates, and bias checks. Read it at step 6.
- `scripts/run-judge.ts`: validates the judge, runs the preflight, renders prompts, calls the model or reads replies, combines votes, computes calibration, and writes `results.json`. The agent runs it. `scripts/run-judge.test.ts` tests it.
