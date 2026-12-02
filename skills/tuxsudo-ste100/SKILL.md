---
name: tuxsudo-ste100
description: Rewrites agent-directed text into ASD-STE100 Simplified Technical English. Covers the instructions, rules and procedures in SKILL.md, AGENTS.md, CLAUDE.md, GEMINI.md and their supporting docs, or any pasted text the user says is aimed at an agent. Use it when the user asks to apply ASD-STE100, STE or Simplified Technical English to agent instructions, or to make a skill, AGENTS.md, CLAUDE.md, prompt, rules file or runbook clearer, shorter or less ambiguous for an AI agent. Changes directive sentences only. Code, commands, paths, tables, quotes, examples, comments, links and frontmatter stay exactly as written. Not for READMEs, articles or other text written for people.
metadata: {version: "1.0.0"}
---

# STE for agent directives

Rewrite the sentences that tell an agent to do, avoid, check or prefer something, so
that they follow ASD-STE100 writing rules. Leave everything else exactly as it is.

`<skill-dir>` below means the folder that contains this SKILL.md. In this project it is
`.agents/skills/tuxsudo-ste100`. The checker is `<skill-dir>/scripts/ste_check.ts`.

## 1. Decide the scope

Read `references/scope.md` before you change anything. In short:

- **Rewrite:** directive sentences. Test: would the agent behave differently without
  this sentence?
- **Never change** the protected content. It includes:
  - frontmatter
  - code blocks, inline code, tables, block quotes, and quoted text
  - HTML comments, URLs, and link targets
  - examples, sample outputs, file paths, and command names
- Keep a block quote or quoted text unchanged, even when it holds an instruction. Report
  such a sentence under "needs a decision".
- **Leave alone:** descriptive sentences (facts, background). If a sentence is
  ambiguous, leave it. List it under "needs a decision" in the report.
- **Out of scope:** a file written for people (README, design notes, a changelog for
  readers). Say that the file is out of scope. Then stop, unless the user confirms that
  the file is agent-facing.

If the user asks you to format descriptive prose too, do it. The protected blocks stay
unchanged either way.

## 2. Work through the file

1. Read the whole file. Note its frontmatter, code blocks, tables and examples.
2. Save an untouched copy in a fresh temp folder for the compare step:
   `ORIG_DIR=$(mktemp -d) && cp <file> "$ORIG_DIR/original.md"`. Do not use a fixed name
   in a shared folder, because other work may overwrite it.
3. Run the checker for a baseline:

   ```bash
   npx tsx <skill-dir>/scripts/ste_check.ts check <file>
   ```

   Add `--approved`, `--disallowed` and `--phrasal` when the user supplies those files
   (see `references/scope.md`, "Building the dictionary inputs"). Treat the findings as
   hints. `error` findings are usually real. `check` findings are heuristics, so read
   the sentence before you change it.
4. Rewrite each directive sentence. Apply the rules in `references/ste-rules.md`:
   - Use the imperative. "You should run the tests" becomes "Run the tests."
   - Keep one instruction per sentence. Split "X, then Y" into a numbered list.
     Sequence words such as "then", "after that", and "and" before a second verb usually
     mean two instructions. Split them.
   - Keep procedural sentences to 20 words or fewer. Keep descriptive sentences to 25
     or fewer.
   - Use active voice, simple tenses, and no contractions, semicolons, or phrasal verbs
     made of two words.
   - Keep requirement strength. "Must" becomes an imperative with the same force.
     "Never" and "Do not" stay. "Prefer X" stays soft.
   - Keep conditions, numbers, limits and exceptions. Keep the words "always", "never",
     "only", "unless" and "at most" exactly as they are. Keep the reason for a rule as its
     own sentence when the reason helps the agent. Do not drop it.
   - Keep the order of the instructions and the numbering. Other text may refer to them.
     If you cannot make a sentence STE-compliant and keep its meaning, keep the
     original. Report it.
5. Apply the rewrites. For a file the user asked you to optimize, edit it in place with
   Edit. For pasted text, return the full text.
6. Verify protected content. Run this step before you report success:

   ```bash
   npx tsx <skill-dir>/scripts/ste_check.ts compare <original> <file>
   ```

   Exit status 0 with `"result": "pass"` means every protected block and every inline
   code span, quote and link is unchanged. If it fails, restore the named content. Then
   run compare again.
7. Run `check` on the result. Errors should be gone. A rule 5.2 finding on "then" or on
   a second verb is usually correct, so split that sentence. Keep any other remaining
   finding only with a stated reason.
8. Report (see the format below).

## 3. Rewrite quality bar

- Every directive keeps the same action, the same condition, and the same strength.
- Each sentence states one instruction, unless two actions happen at the same moment.
- Do not invent a word. Do not add or drop a rule. If an instruction is unclear,
  leave it unchanged. Ask about it in the report. Do not guess.
- Technical names and file names stay exactly as the project uses them, even when they
  break a word rule.
- Keep the project's existing terms. Where two terms mean the same thing, choose the one
  the file already uses most. Say so in the report.

## 4. Report format

Keep the report short and factual:

- **Scope:** which file or text, which sentences were in scope, and what was left alone.
- **Changed:** for each change, the line number, the rule it applies to (for example
  "3.6 active voice"), and the before and after text. Group changes by section.
- **Needs a decision:** ambiguous or meaning-changing items, with the original text.
  Include any borderline sentence you treated as directive or as descriptive. Say which,
  and why. Do not list a sentence under Changed without a reason that it is
  directive.
- **Dictionary:** "not supplied: word-level checks skipped", or the counts used.
- **Verification:** the compare result, and the number of errors before and after
  `check`.

Do not restate the rules. Do not show the dictionary.

## 5. Files in this skill

- `references/ste-rules.md`: the rules in paraphrase, numbered, with rewrite patterns and
  the meaning-bearing words to keep. Read it before you rewrite.
- `references/scope.md`: the directive test, protected content, notes for each file
  type, and how to build the optional dictionary inputs.
- `scripts/ste_check.ts`: `check` lists likely rule breaks in directive prose.
  `compare` verifies that protected content is unchanged after an edit.
