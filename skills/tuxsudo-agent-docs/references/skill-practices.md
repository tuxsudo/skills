# Skill practices

Use these rules when you write a SKILL.md or a reference file. Items marked (checked) are enforced by `<skill-dir>/scripts/check-agent-docs.ts`. The other items need judgment.

## Frontmatter

- Use only these keys: `name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`. Other keys break uploads to claude.ai and the API. (checked)
- Write each value on one line. The validator cannot read a value that spans lines. (checked)
- Set `name` to 1 to 64 characters: lowercase letters, digits, and single hyphens. Match the folder name. Do not use "claude" or "anthropic". (checked)

## Description

- Say what the skill does, and when to use it. (checked for a trigger phrase)
- Put the main use case first.
- Include the words a user would type.
- State when the skill should not trigger.
- Write in the third person. Do not write "I" or "you".
- Keep it under 1024 characters. (checked)

## Body

- Keep SKILL.md under 500 lines. (checked)
- Include only what the agent would get wrong without the skill. Delete what the agent already does well.
- Write instructions that apply every time the skill runs. Do not write one-time steps.
- Put the most important instructions first.
- Write a sequence as numbered steps. Use one action per step.
- Give one default. Offer an alternative only when a case needs it.
- Use all-caps directives, such as `MUST`, `ALWAYS`, and `NEVER`, only for costly mistakes. Give the reason otherwise. (checked as a warning)

## Scripts

- Put deterministic work in a script. Keep judgment in instructions.
- Make the script handle its own errors. Print a message that says what to do next.
- Explain each constant in a comment.
- Say whether the agent runs the script or reads it.

## References

- Link each reference file from SKILL.md. Do not link a reference to another reference. (checked)
- Add a table of contents to a reference over 100 lines. (checked)
- Give each reference file one topic.
- Make every relative link point to a file that exists. (checked)

## Tests

- Test with real prompts. Include near-miss prompts that should not trigger.
- Write at least three test prompts for a new skill.
- Test with each model you plan to use. Haiku needs more explicit steps than Opus.
