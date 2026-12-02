---
name: tuxsudo-agent-docs
description: Guides the writing of agent-facing docs, such as SKILL.md files, AGENTS.md, and skill reference files. Use when the user asks to create, edit, review, or improve one of these files, and before an agent adds one. Applies the skill and AGENTS.md best practices, runs the bundled docs checker, and runs the project's tests. Not for README files, articles, or application code.
metadata: {version: "1.0.0"}
---

# Agent docs

Use this skill for every new or changed SKILL.md, AGENTS.md, or skill reference file.

## Steps

1. Read the practices for the file type.
   - For SKILL.md and skill reference files, read [skill practices](references/skill-practices.md).
   - For AGENTS.md, read [AGENTS.md practices](references/agents-md-practices.md).
2. Write or edit the file. Apply the practices you read.
3. Run the docs checker from the project root: `node <skill-dir>/scripts/check-agent-docs.ts`. Here `<skill-dir>` is the folder that contains this SKILL.md. Fix every error. Read each warning. Fix it, or keep it with a reason.
4. Run the project's test command. If a test fails in a file you did not change, stop. Report the test name.
5. Check the judgment items below. The docs checker cannot check them.
6. Report the files you changed, the docs checker result, and the test result.

Do not change the docs checker, a test, or a rule to make a file pass. Change the file.

## Judgment items

Read the file. Check each item:

- The description names the trigger. Which prompts should load the skill? Which near-miss prompts should not?
- The skill does one job. Write the job in one sentence. If the sentence needs "and" for two jobs, split the skill.
- Each rule gives its reason. Keep all-caps directives for costly mistakes only.
- AGENTS.md holds commands, do-not rules, and conventions the linter does not enforce. It does not repeat the README.
- A new skill has at least three test prompts. Run each prompt with the skill and without it. If the skill-creator skill is installed, use it. Otherwise, run the prompts by hand.
