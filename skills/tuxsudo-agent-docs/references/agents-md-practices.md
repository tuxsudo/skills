# AGENTS.md practices

Use these rules when you write or edit the root AGENTS.md. Items marked (checked) are enforced by `<skill-dir>/scripts/check-agent-docs.ts`. The other items need judgment.

## Purpose

- Keep AGENTS.md short. Include only what an agent would get wrong without it.
- Include only instructions that the README does not already say.
- Write the file by hand. Do not ship generated output. A study of coding agents (ETH Zurich, arXiv:2602.11988) found that LLM-generated context files slightly lowered success and added about 20% to cost.
- Keep the file under 200 lines and under 32 KiB. (checked)

## Order

1. Put commands first, with their flags. Include the command that verifies the work.
2. Put do-not rules next. They carry the most value.
3. Describe the stack and the repo layout.
4. List conventions that the linter does not enforce.
5. Say what done means and how to verify it.

## Rules

- Give each rule its reason in one line.
- Add a rule after a repeated mistake.
- Delete a rule when its mistake no longer occurs.
- Move a multi-step procedure into a skill.
- State each rule in one place. Two rules that disagree leave the agent to pick one at random.
- Use only script names from package.json in each `npm run` command. (checked)

## Loading

- Claude Code reads AGENTS.md when the repo has no CLAUDE.md. If you add a CLAUDE.md, put `@AGENTS.md` in it so Claude Code still reads these rules.
- Codex reads AGENTS.md files from the repo root down to the working directory. The closer file wins a conflict.
