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
| Skill | Version | What it does |
| --- | --- | --- |
| `tuxsudo-adhd` | 1.0.0 | Formats every response in an ADHD-friendly style. |
| `tuxsudo-agent-docs` | 1.0.0 | Guides the writing of agent-facing docs, such as SKILL.md files, AGENTS.md, and skill reference files. |
| `tuxsudo-commit` | 1.0.0 | Writes git commit messages in one format, and makes commits when asked. Requires `tuxsudo-adhd`. |
| `tuxsudo-judge` | 1.0.1 | Builds an LLM judge or code grader for a task, checks it against labeled items, and runs it on the data. |
| `tuxsudo-ste100` | 1.0.1 | Rewrites agent-directed text into ASD-STE100 Simplified Technical English. |
<!-- skills:end -->

## Versions

Each skill has a version in its `SKILL.md` metadata. Each release has a tag named `<skill>@<version>`. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Update

Run `npx skills update` to get the latest versions.

## License

MIT. See [LICENSE](LICENSE).
