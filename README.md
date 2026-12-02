# Skills

Agent skills by tuxsudo. Each skill is a folder under `skills/` with a `SKILL.md` file.

## Install

Install every skill:

```sh
npx skills add tuxsudo/skills
```

Install one skill:

```sh
npx skills add tuxsudo/skills --skill tuxsudo-judge
```

## Skills

<!-- skills:start -->
- `tuxsudo-adhd`: Formats responses in an answer-first, skimmable style.
- `tuxsudo-agent-docs`: Guides writing SKILL.md, AGENTS.md, and skill reference files. Includes a docs checker.
- `tuxsudo-commit`: Writes git commit messages in one format. Uses `tuxsudo-adhd` for the body. Install both.
- `tuxsudo-judge`: Builds an LLM judge or code grader, checks it against labeled items, and reports agreement.
- `tuxsudo-ste100`: Rewrites agent-directed text into ASD-STE100 Simplified Technical English.
<!-- skills:end -->

## Versions

Each skill has a version in its `SKILL.md` metadata. Each release has a tag named `<skill>@<version>`. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Update

Run `npx skills update` to get the latest versions.

## License

MIT. See [LICENSE](LICENSE).
