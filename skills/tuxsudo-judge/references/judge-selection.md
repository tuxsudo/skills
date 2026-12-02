# Choose the judge type

Use this file at steps 2 and 3 of SKILL.md.

## Contents

- Target questions
- Judge types
- Decision order
- Brief outline
- Sources

## Target questions

Answer each question in one line in brief.md.

1. What does the judge read? One output, a pair of outputs, an agent transcript, or the final state of a system. The unit sets the inputs.
2. What is the criterion, in one sentence? If the sentence joins two separate checks with "and", write two judges.
3. Can a rule decide the criterion? Examples: an exact match, a pattern, a test result, a tool call, or a file that exists.
4. Is there a reference? Name its kind: an exact answer, a source document, or example outputs.
5. What output does the user need? A pass or fail, a score, or a winner between two outputs.
6. How many items, and how often does the judge run? This sets the cost.
7. Which model wrote the outputs? Record it. LLM judges favor their own outputs.
8. Who decides the right answer, and how many items can they label? This sets the calibration plan.

## Judge types

| Type                 | Output                                        | Use when                                                                         | Strengths                                                                | Weaknesses                                                                          |
| -------------------- | --------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| code                 | pass or fail, with a reason                   | A rule decides the result: exact match, pattern, test, tool call, or final state | Fast, cheap, same result on every run, easy to debug                     | Brittle to valid variants; no nuance                                                |
| reference similarity | score against a reference                     | A summary or translation has one reference text                                  | No model call                                                            | Word overlap misses meaning; needs a reference                                      |
| binary LLM           | pass, fail, or unknown                        | One yes-or-no criterion                                                          | Simplest to calibrate with TPR and TNR; `unknown` lets the judge abstain | Loses degree of quality                                                             |
| scale LLM            | integer, with a written anchor for each level | The user needs a gradient                                                        | More detail per item                                                     | Adjacent levels are subjective. A secondary source reports drift toward the middle. |
| pairwise LLM         | A, B, or tie, asked in both orders            | Two outputs compete, as in an A/B test                                           | Relative judgments are easier to make                                    | Position bias; the number of pairs grows fast                                       |
| reference-guided LLM | binary, with a reference in the prompt        | Facts, math, or answers with a known solution                                    | On a 20-judgment MT-Bench math sample, failures fell from 70% to 15%     | Needs a reference; a wrong reference misleads the judge                             |
| multi-criterion LLM  | one binary judge per criterion                | Several independent criteria                                                     | Clear signal for each criterion                                          | More calls; an item passes only when all judges pass it                             |
| human                | a label                                       | Calibration, or a subjective ground truth                                        | Highest quality                                                          | Slow, expensive, hard to scale                                                      |

Reasoning before the answer is the default for every LLM type. It is a prompt choice, not a separate type. In the same MT-Bench math sample, chain-of-thought cut failures from 14 of 20 to 6 of 20.

## Decision order

Apply the first rule that fits. Write its number in brief.md.

1. A rule decides the criterion. Choose `code`.
2. The user compares two outputs. Choose `pairwise`.
3. One yes-or-no question decides the criterion. Choose `binary`. Add a reference when the judge must check facts.
4. The user needs a gradient. Choose `scale`. Write an anchor for each level. Otherwise, do not choose `scale`.
5. The criterion has several independent parts. Write one `binary` judge per part. An item passes only when every judge passes it.
6. None of these fit. The criterion is not defined yet. Ask the user to define it before you write a judge.

A similarity metric, such as ROUGE, goes in a `code` judge. Write the function in `grade.ts`. Do not add a dependency.

## Brief outline

Write `judges/<name>/brief.md` with these sections, in this order:

1. Sources: the table from source-evaluation.md.
2. Target: one line per target question.
3. Type: the chosen type, its rule number, and the runner-up.
4. Transport: the transport and its isolation. Write it at step 5 of SKILL.md.
5. Labels: who labeled the items, the label rule, and the count for each label. Write "none" when no labels exist.
6. Limits: what the judge cannot decide, and each unverified fact.

## Sources

- Anthropic, [Define success criteria and build evaluations](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests). Grader types, output constraints, and reasoning.
- Anthropic, [Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents). Code, model, and human graders. Grade the outcome, not the path. Give the judge an "Unknown" option.
- OpenAI, [Graders](https://developers.openai.com/api/docs/guides/graders). Code and model grader types. Read the deprecation note in source-evaluation.md first.
- Google Cloud, [Define your evaluation metrics](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/models/determine-eval). Computation-based and model-based metrics.
- Zheng et al., [Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena](https://arxiv.org/abs/2306.05685). Pairwise, single-answer, and reference-guided grading. Position bias. Chain-of-thought.
- Liu et al., [G-Eval](https://arxiv.org/abs/2303.16634). Evaluation steps and probability-weighted scores.
- Kim et al., [Prometheus](https://arxiv.org/abs/2310.08491). An open judge that scores against a rubric and a reference answer.
- Böckeler, [Harness engineering for coding agent users](https://www.martinfowler.com/articles/exploring-gen-ai/harness-engineering.html). Computational and inferential sensors.
