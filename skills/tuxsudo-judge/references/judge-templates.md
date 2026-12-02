# Judge templates

Use this file at step 4 of SKILL.md.

## Contents

- Spec file (judge.json)
- Items file (items.json)
- Placeholders
- Output contract
- Binary template
- Binary template with a reference
- Scale template
- Pairwise template
- Few-shot examples
- Code judge (grade.ts)
- Checks before a run

## Spec file (judge.json)

Write one spec in each judge folder:

```json
{
  "name": "tone-check",
  "kind": "llm",
  "type": "binary",
  "prompt": "prompt.md",
  "model": "claude-sonnet-5-5",
  "generator_model": "claude-haiku-5-5",
  "votes": 3,
  "gate": { "min_tpr": 0.9, "min_tnr": 0.9 }
}
```

- `kind`: `llm` or `code`.
- `type`: `binary`, `scale`, or `pairwise`. Use it only with `llm`.
- `prompt`: the template file. Use it only with `llm`.
- `code`: the grader file, such as `grade.ts`. Use it only with `code`.
- `model`: the judge model. The default is `claude-sonnet-5-5`. A subagent run uses the model's alias, such as sonnet.
- `generator_model`: the model that wrote the outputs. Optional. The runner warns when it equals `model`.
- `votes`: calls per binary or scale item. The default is 3. A pairwise judge always makes two calls.
- `scale`: `{ "min": 1, "max": 5, "pass_at": 4 }`. Use it only with `scale`.
- `gate`: thresholds. Defaults: `min_tpr` 0.9, `min_tnr` 0.9, `min_agreement` 0.8.
- `examples`: ids of items that the prompt shows as few-shot examples. Optional, and only with `llm`. The runner does not run or calibrate these items.

## Items file (items.json)

The file holds a JSON array. Each item is an object:

- `id`: optional. Make each id unique.
- `label`: optional. Use `pass` or `fail` for binary, scale, and code judges. Use `a`, `b`, or `tie` for pairwise judges.
- Other fields hold the content. The template names the fields it uses.

A pairwise item needs fields `a` and `b`, which hold the two outputs. It also needs `input` when the template uses it.

## Placeholders

`{{name}}` inserts the item field `name`.

A pairwise prompt also gets `{{first}}` and `{{second}}`. The runner sets them. It shows `a` first in one call and `b` first in the other.

The runner stops before any model call when a template uses a field that an item lacks. The runner does not expand placeholders inside inserted text.

## Output contract

The judge writes its reasoning in `<reasoning>` tags. Then it writes one answer in `<result>` tags. The runner reads the last `<result>` tag. An answer with another value is invalid.

| Type     | Allowed values in `<result>` |
| -------- | ---------------------------- |
| binary   | `pass`, `fail`, `unknown`    |
| scale    | An integer from min to max   |
| pairwise | `A`, `B`, `tie`              |

State this contract in every prompt. The templates below do.

## Binary template

```markdown
Grade the response against the criterion.

<criterion>
Replies use a polite tone. They do not insult the customer, mock the customer, or use capital letters to shout.
</criterion>

<response>
{{output}}
</response>

Write your reasoning in <reasoning> tags. Quote the sentence that decides the case. If the response does not contain what you need to decide, answer unknown.

Then give exactly one answer in <result> tags: pass, fail, or unknown.
```

Write the criterion into the template. Do not put it in items.json, because every item uses the same criterion.

## Binary template with a reference

Add this block before the response:

```markdown
<reference>
{{reference}}
</reference>

Use the reference only to check facts. Do not fail a response for wording that differs from the reference when the meaning matches.
```

## Scale template

```markdown
Rate the response on the criterion from 1 to 5.

<criterion>
...
</criterion>

<response>
{{output}}
</response>

Anchors:
1 = what a 1 looks like
3 = what a 3 looks like
5 = what a 5 looks like

Write your reasoning in <reasoning> tags. Then give one integer from 1 to 5 in <result> tags.
```

Write an anchor for every level in the scale. Anthropic's example scale uses anchors at both ends.

## Pairwise template

```markdown
Two responses answer the same request. Decide which response better meets the criterion.

<criterion>
...
</criterion>

<request>
{{input}}
</request>

<response_1>
{{first}}
</response_1>

<response_2>
{{second}}
</response_2>

Write your reasoning in <reasoning> tags. Quote the difference that decides the case. Do not prefer a response because of its position or its length.

Then give one answer in <result> tags: A if response_1 is better, B if response_2 is better, or tie if neither is better.
```

## Few-shot examples

Add two to four examples before the task. Use one pass, one fail, and one near the boundary. Give each example its reasoning and its result.

Take the examples from labeled items. Keep each item in `items.json`. List its id under `examples` in `judge.json`. The runner leaves those items out of the run and the calibration. The judge sees each example in its prompt, so a calibration on that item would score it too high. In MT-Bench, few-shot examples raised GPT-4's consistency from 65% to 77.5%.

## Code judge (grade.ts)

The grader exports one function named `grade`. It receives the item fields and returns a verdict and a reason:

```ts
export function grade(fields: Record<string, unknown>): {
  verdict: "pass" | "fail";
  reason: string;
} {
  const firstLine = String(fields.output ?? "").split("\n")[0] ?? "";
  const ok = /v\d+\.\d+\.\d+/.test(firstLine);
  return {
    verdict: ok ? "pass" : "fail",
    reason: ok
      ? "the first line names a version"
      : "the first line names no version such as v1.4.2",
  };
}
```

The runner counts any other return value as invalid. It also counts a throw as invalid. Do not call the network from the grader.

## Checks before a run

- Each placeholder in the template is a field that the items provide.
- The prompt states the output contract.
- The criterion fits in one sentence.
- The judge model differs from the generator, or brief.md says why it does not.
- The dry run passes: `node <skill-dir>/scripts/run-judge.ts <judge-dir> <items> --dry-run`.
