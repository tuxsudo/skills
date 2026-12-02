# Scope: what to rewrite and what to leave alone

This skill changes directive sentences only. A directive sentence tells the agent to
do, avoid, check, or prefer something. It can also state a rule the agent must apply.

## Contents

- Directive test
- Always protected
- Headings
- Lists
- Per-file notes
- Building the dictionary inputs

## Directive test

Ask: would the agent behave differently if this sentence were removed or changed?

- Yes → directive. Rewrite it.
  - "Run the tests before you commit."
  - "Never edit generated files."
  - "When a migration fails, stop and report the error."
- No → descriptive. Leave it exactly as written.
  - "The API is versioned in the URL path."
  - "This repository started as a fork of the billing service."

A fact that the agent must act on is directive. "Migrations are generated, not
hand-written" changes what the agent does, so it is directive: "Generate migrations.
Do not write them by hand."

If you cannot decide, leave the sentence alone. List it in the report under
"Left unchanged: needs a decision."

## Always protected

Never change these, in any file type:

| Content                                                                          | Why                                                     |
| -------------------------------------------------------------------------------- | ------------------------------------------------------- |
| YAML frontmatter                                                                 | Routing metadata. `name` must match the directory.      |
| Fenced code (``` or ~~~) and indented code                                       | Code, commands, config, sample output                   |
| Inline code (`like this`)                                                        | Commands, flags, identifiers, file names                |
| Tables                                                                           | Structured data, often examples or reference values     |
| Block quotes (lines starting with >)                                             | Quoted text from a person or source                     |
| Text in double quotes                                                            | Quoted strings and literal messages the agent must emit |
| HTML comments                                                                    | Maintainer notes                                        |
| URLs and link targets                                                            | A link must still work                                  |
| Example inputs and outputs, including "Example:" blocks and sample conversations | Examples are illustrations, not instructions            |
| Exact templates the agent must fill in                                           | Changing them changes the output format                 |
| File paths, command names, and environment variables in prose                    | Identifiers                                             |

`scripts/ste_check.ts compare` checks that all of these survive an edit.

## Headings

Headings are usually descriptive labels, so leave them alone. Rewrite a heading only
when it is itself a directive ("Do not skip the review") and the user asked for that.

## Lists

Each bullet or numbered item is one unit. Rewrite an item in place, or split one
item into several items when it has several instructions (rule 4.3 and rule 5.2).
Keep the order and the numbering. Keep a number that other text refers to.

## Per-file notes

### SKILL.md

- Leave the frontmatter unchanged. If the user asks you to change `description`, keep
  every trigger phrase and boundary term. The description is the routing signal.
- The body holds the workflow and rules. Rewrite its directive sentences.
- Links to `references/` and `scripts/` are protected.

### AGENTS.md, CLAUDE.md, GEMINI.md

- Rewrite the rules, the do-not list, and the workflow instructions.
- Keep the build, test, and lint commands in code spans or code blocks.
- Keep `@import` lines unchanged. They are paths.
- A line that says "Keep it short" or "Prefer X" is directive. Rewrite it with its
  strength unchanged.
- Facts about the project (stack, layout) are descriptive. Leave them unless they
  contain an instruction.

### Supporting docs

- A supporting doc is in scope only when an agent loads it and follows it. Examples are
  a rules file, a workflow reference, or a checklist. Those are directive.
- A doc written for people (README, design notes, changelog, guides for readers) is out
  of scope. Say that it is out of scope. Stop, unless the user confirms that it is
  agent-facing.

### Pasted text (general mode)

- Treat the pasted text as the input. Rewrite its directive sentences. Return the full
  text, with the protected parts unchanged.
- If the user says the text is for an agent, it is in scope. Examples are a system
  prompt, a bot prompt, or a runbook for an assistant. If it is unclear, ask in one line
  before rewriting.

## Building the dictionary inputs

The checker's word-level checks need two files the user builds from their own
licensed copy of ASD-STE100:

- `approved.txt`: one lowercase base form per line. Include:
  - the function words the official dictionary approves
  - the approved technical names and verbs for the project
  - common forms of approved words

  Lines starting with `#` are ignored.

- `disallowed.txt`: one entry per line, `word -> approved alternative`. Multi-word
  entries are allowed. A tab works in place of `->`.

Do not copy the dictionary's entries into the skill, the outputs, or the report. Refer
to entries by the word only, and only when a finding needs it. Without these files the
checker still runs the sentence, punctuation, contraction, length, voice and -ing checks,
and reports that word-level checks were skipped.
