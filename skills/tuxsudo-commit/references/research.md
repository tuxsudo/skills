# Research: commit message styles and rules

Summary: the skill uses an imperative subject (Chris Beams' rules), a
body in the tuxsudo-adhd format, and git trailers. The skill sets no
type prefix and no attribution line.

Read this file only to explain a rule in `SKILL.md`.

## Styles compared

| Style                              | Strength                                                            | Weakness                                         | Used in skill                                |
| ---------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| Beams' seven rules (plain English) | Easy to follow. Body explains why.                                  | No machine-readable type.                        | Subject and body rules                       |
| Conventional Commits               | Type prefix parses by machine. Drives version bumps and changelogs. | Silent on body rules, length, and case.          | Breaking-change footer only                  |
| Linux kernel patch rules           | Long "why" bodies. One problem per patch. Structured tags.          | Heavy for small changes.                         | Why-first body, one purpose per commit, tags |
| Practitioner rules for AI agents   | Write the message after the diff is final. Keep commits small.      | Mostly blog posts and rule files, not standards. | Final-check list and one-purpose rule        |
| Gitmoji                            | Visual scanning.                                                    | Not researched.                                  | Not used                                     |

## Sources read in full

- Conventional Commits v1.0.0: https://www.conventionalcommits.org/en/v1.0.0/
  - The spec requires a type and `:`. Scope is optional. Body and footers are optional.
  - A breaking change uses `!` before the colon, or a `BREAKING CHANGE:` footer, or both.
  - Footer tokens use `-` in place of spaces. `BREAKING CHANGE` is the only exception.
  - The spec does not set subject length or case after the prefix.
- Chris Beams, "How to Write a Git Commit Message" (31 Aug 2014): https://cbea.ms/git-commit/
  - The seven rules:
    1. Separate subject from body with a blank line.
    2. Limit the subject line to 50 characters.
    3. Capitalize the subject line.
    4. Do not end the subject line with a period.
    5. Use the imperative mood in the subject line.
    6. Wrap the body at 72 characters.
    7. Use the body to explain what and why vs. how.
  - Beams calls 50 characters "a rule of thumb". He says 72 is the hard limit.
  - Beams says a diff shows what changed. Only the message can explain why.
- git interpret-trailers: https://git-scm.com/docs/git-interpret-trailers
  - A trailer is a `key: value` line. The key uses letters, digits, and hyphens.
  - The trailer block must follow a blank line and sit at the end of the message.
  - Git reads the trailer block with this rule. Tools built on git use the same rule.

## Sources read in search results only

The agent read only the search results for these sources. Check them before you quote them.

- Linux kernel, "Submitting patches": https://docs.kernel.org/process/submitting-patches.html
  - Summaries should read as directives: "make X do Y".
  - One problem per patch. A long description means the patch should be split.
  - Tag lines are exempt from the line-wrap rule. This lets scripts read tags correctly.
  - A `Fixes:` tag cites at least 12 characters of the SHA-1 and the subject.
- Practitioner guidance on AI agents (secondary, blog posts and rule files):
  - https://www.rulesync.dev/blog/ai-coding-commit-messages
  - https://dev.to/yureki_lab/how-i-taught-my-ai-coding-agent-to-write-commit-messages-that-dont-suck-16lg
  - https://dev.to/jamilxt/let-the-agent-write-the-code-write-the-commit-message-yourself-1638
  - https://github.com/baneeishaque/ai-agent-rules/blob/master/git-commit-message-rules.md
  - Common points: write the message after the diff is final. Keep one logical change per commit. Enforce the message format with a hook, such as commitlint. Have a human check the staged diff.

## Gaps

- Google's Engineering Practices guide: the search did not find it. Google-run repos, such as Bluetooth and Fuchsia, use similar rules. Those rules include a 72-character wrap. The agent did not read those sources in full.
- The agent did not research Gitmoji or the Angular variant.
- The agent did not verify how `git log --format=%(trailers)` parses trailers.

## Decisions where sources disagree

1. **Case of the subject.** Beams says capitalize. The skill capitalizes the subject. The type prefix is gone, so the old reason for lowercase no longer applies.
2. **Subject length.** Beams gives 50 as the target and 72 as the hard limit. The skill keeps both.
3. **Body wrap.** The kernel allows about 75 characters. Beams says 72. The skill uses 72.
4. **Breaking changes.** The spec allows a `!` or a footer. The skill uses the footer only, because the `!` sits in the type prefix, which the skill no longer uses.
5. **Attribution.** The skill bans all attribution lines. That includes `Co-Authored-By`. The user asked for this rule.
6. **Body format.** The body uses the tuxsudo-adhd format. The skill bans bold in the body, because git shows the asterisks as plain text.
