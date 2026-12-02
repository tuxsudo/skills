---
name: tuxsudo-commit
description: Writes git commit messages in one format, and makes commits when asked. Uses an imperative subject line, a body formatted with the tuxsudo-adhd skill, and git trailers at the end. Accepts the options --commit, --single, and --split. With --split, it makes one commit per purpose when a change has more than one. Never adds a Co-Authored-By line or any other attribution line. Use when the user asks to write, reword, amend, or review a commit message, or to commit changes, and before the agent runs any git commit. Not for pull request descriptions or changelog entries.
metadata: {version: "1.0.0"}
---

# Commit messages

Use this format for every commit message in this repository.

Read `references/research.md` only when the user asks why a rule exists.

## Options

Read the options from the skill arguments. Use any combination.

- `--commit`: make the commit after you write the message.
- `--single`: when the change has one purpose, make one commit.
- `--split`: when the change has more than one purpose, make one commit per purpose.

With no options:

- A change with one purpose gets a message. The skill does not commit it.
- A change with more than one purpose stops. The skill tells the user to split the change.

`--commit` and `--single` both commit a change with one purpose. Neither one splits a change with more than one purpose. Add `--split` for that.

## The format

```
<subject>

<body: formatted with the tuxsudo-adhd skill, wrapped at 72 characters>

<trailers: one per line, no blank lines between them>
```

- The body is optional. Omit it when the reason is obvious from the subject.
- The trailers are optional. Add a trailer only when it applies.

## Step 1: Check the change

1. Run `git diff --staged`. If you have no staged changes, run `git diff` to read the change. If the user asked for a commit and nothing is staged, stop. Tell the user to stage the change.
2. Check that the change has one purpose.
3. If the change has more than one purpose:
   - With `--split`, follow "Split into one commit per purpose" below.
   - Otherwise, stop. Tell the user to split the change into separate commits. Do not write one message for two purposes.

## Step 2: Write the subject

1. Use the imperative mood. Write "Add", not "Added" or "Adds".
2. Capitalize the first letter.
3. Do not end the subject with a period.
4. Prefer a subject of 50 characters or fewer.
5. Never exceed 72 characters.
6. Name what the code does now. Do not name the file.

Good:

- `Reject expired invite tokens`
- `Move tax rules into one module`

Bad:

- `Update` (no information)
- `Fixed bug` (past tense, no detail)
- `Updated auth.ts.` (past tense, period, names a file)
- `Misc changes` (no information)
- `WIP` (not a finished message)

## Step 3: Write the body

Add a body when the reason is not obvious from the diff.

1. Invoke the `tuxsudo-adhd` skill before you write the body.
2. Write the body in that format.
3. Put one blank line between the subject and the body.
4. Start the body with the reason for the change.
5. Say what was wrong before the change.
6. Say why you chose this fix, if the choice is not obvious.
7. Do not restate the diff. Do not list the changed files.
8. Do not explain code details that the code already shows. Put hard-to-read logic in a code comment instead.
9. Wrap every line at 72 characters. Git does not wrap text for you.
10. Do not use bold. Git shows the asterisks as plain text.

Use `-` bullets for separate facts. Use numbered steps for a sequence.

## Step 4: Add trailers

Trailers go at the end of the message.

1. Put one blank line before the trailer block.
2. Put no blank lines inside the trailer block.
3. Write each trailer as `Token: value`.
4. Use `-` in place of a space in a token.
5. Do not wrap trailer lines.

Trailers used in this repository:

- `Closes: #<number>` when the change closes an issue.
- `Refs: #<number>` when the change relates to an issue.
- `Fixes: <first 12 characters of a SHA> ("<original subject>")` when the change fixes a bug that an earlier commit introduced.

Never add an attribution line. Never write a `Co-Authored-By:` line, even when an agent writes the commit. Do not add "Generated with" lines or similar lines.

## Breaking changes

1. Add a footer that starts with `BREAKING CHANGE:`. Say what breaks and how to adapt to it.

Example footer:

```
BREAKING CHANGE: requests without an API key now return 401. Send a
key with every request.
```

## Step 5: Write and commit

Use this step to make a commit. Make the commit in these cases:

- The user asks for one.
- `--commit` or `--single` applies to a change with one purpose.
- `--split` applies. Make one commit for each purpose.

1. Write the full message to a temporary file outside the repository.
2. Run `git commit -F <that file>`. Do not use `-m` for a message with a body. This option breaks on line breaks and quotes.
3. Run `git log -1 --format=%B`. Check the stored message.
4. Delete the temporary file.

If the user asks only for the message, show it in a code block. Do not commit.

## Split into one commit per purpose

Use this section only with `--split`, and only when the change has more than one purpose.

1. Run `git diff --staged --name-only`. Add --no-renames to that command, so that a renamed file lists its old path and its new path. Keep the list. Use only these paths. Do not add any other file. If the list is empty, stop. Tell the user to stage the change.
2. Sort each path under one purpose. A path belongs to one purpose only.
3. If one file holds changes for two purposes, stop. Tell the user which file it is. Do not commit. Git cannot split one file by its path alone.
4. Order the purposes so each commit builds on the commit before it. Put a change that another change needs first.
5. Run `git restore --staged -- <every path in the list>`.
6. For each purpose, in order:
   1. Run `git add -- <paths of this purpose>`. Deleted paths work the same way.
   2. Write the subject and body for this purpose with Steps 2 to 4.
   3. Check the message with the final check below.
   4. Make the commit with Step 5.
7. Run `git status --porcelain`. Check that no path from the list remains.
8. Report each commit with its short SHA and its subject.

## Final check

Before you finish, confirm every item:

- The subject is one line, in the imperative mood, capitalized, with no period, at most 72 characters.
- A blank line separates the subject from the body.
- The body uses the `tuxsudo-adhd` format, and its first sentence gives the reason.
- Every body line is 72 characters or fewer.
- The body does not restate the diff.
- The trailers are last, with no blank lines inside the block.
- The message has no `Co-Authored-By` line and no other attribution line.
- The message matches the staged diff.
- The commit contains only the staged paths for its purpose.
- The message does not start with "This commit".

## Examples

Small fix:

```
Reject expired invite tokens

Expired invite tokens still worked. The check compared dates as
strings, so "9" sorted after "10".

- 🔑 Compare tokens as timestamps.
- Reject a token once its expiry time passes.

Closes: #482
```

Small change with no body:

```
Fix typo in setup guide
```

Refactor:

```
Move tax rules into one module

Tax rules lived in three files, and the copies drifted apart.

- 🔑 One module now holds the rules.
- A rate change needs one edit.
```

Breaking change:

```
Require API keys on all routes

Anonymous requests could reach write endpoints. Every route now checks
for a key first.

BREAKING CHANGE: requests without an API key now return 401. Send a
key with every request.
```
