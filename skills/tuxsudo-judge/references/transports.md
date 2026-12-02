# Transports

Use this file at step 5 of SKILL.md. A transport is how each judge call gets its reply: the CLI, subagents, or inline. Pick one before calibration. Use the same one for calibration and for the full run.

## Contents

- Choose the transport
- CLI
- Subagents
- Inline (last resort)
- Isolation and records

## Choose the transport

1. Run the preflight: `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json --preflight`. It checks the CLI and makes one small model call, which costs about one cent.
2. If it exits 0, use the CLI.
3. If it exits 1 and this session has the Agent tool, use subagents.
4. If it exits 1 and there is no Agent tool, use inline. Say so in the report.

The preflight prints one line per check. A line that starts with FAIL names the problem.

## CLI

1. Calibrate: `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json --labeled-only`.
2. Run all items: the same command without `--labeled-only`.

Each call runs in an empty folder, with no tools, no project MCP servers, and no skills. The results include the cost.

## Subagents

Use this when the preflight fails and the session has the Agent tool. The runner makes the render folder and lists the missing replies. So these steps need no shell command, and they work the same on Windows, macOS, and Linux.

1. Render the prompts. Leave out the folder. The runner makes a new folder in the OS temp folder and prints its path. Use that path as `<folder>` in the steps below:
   `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json --labeled-only --render --transport subagent`
   Leave out `--labeled-only` for the full run.
2. Read the `alias` field in `<folder>/manifest.json`. The runner takes it from the judge's model. Do not pass `--alias` unless you want to confirm it.
3. Start one subagent per file in `<folder>/prompts/`. Use the Agent tool with `subagent_type` `general-purpose`. Set `model` to the alias. Do not fork: a fork inherits this conversation, labels included.
4. Give each subagent this prompt, with the two absolute paths filled in:

   ```text
   Read the file at <prompt path>. It holds one complete judge prompt. Follow it exactly.
   Write your full reply, including the <reasoning> and <result> tags, to <reply path>.
   Read and write only those two files. Use no other tools.
   When the reply file is written, answer with the word done.
   ```

   Take the reply path for each prompt from the `reply` field of that call in `manifest.json`. Join it to the folder.
5. Start about eight subagents in one message. Wait for the batch to finish before you start the next batch.
6. Find the prompts that have no reply. Run this command with the same flags as the render:

   `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json --labeled-only --pending <folder>`

   It prints one line for each prompt with no complete reply. Each line holds the prompt path, a tab, and the reply path. It prints nothing when every reply is in.
   Start one more subagent for each line. Use the two paths on that line in the prompt from step 4.
7. Collect: `node <skill-dir>/scripts/run-judge.ts judges/<name> judges/<name>/items.json --labeled-only --collect <folder>`. A prompt with no reply counts as an invalid vote.

Do not open `items.json` while you start the subagents. Do not write a verdict yourself. The subagents judge, and the runner aggregates.

## Inline (last resort)

The current agent judges each prompt itself. Its context already holds this conversation, so its verdicts are not isolated.

1. Render with `--render --transport inline`. Leave out the folder, as in step 1 of Subagents. Leave out `--alias`. The runner prints the folder. The manifest records no alias, because inline runs on the current model.
2. For each file in `<folder>/prompts/`, in order:
   1. Read only that prompt file.
   2. Decide the answer.
   3. Write the reply file, with `<reasoning>` and `<result>` tags, at the reply path for that prompt.
3. Collect as in step 7 of Subagents.
4. Report the run as inline, with isolation none.

Do not open `items.json` or `results.json` while you judge. If you wrote the labels in this session, they are already in your context. Say so in the report.

## Isolation and records

| Transport | Separate context per call | Tools                                        | Project config and MCP servers | Model                                                             | Cost in results |
| --------- | ------------------------- | -------------------------------------------- | ------------------------------ | ----------------------------------------------------------------- | --------------- |
| CLI       | Yes. A separate process.  | None                                         | Off, by flags                  | Pinned version id                                                 | Reported        |
| Subagent  | Yes. A fresh agent.       | Set by the agent. The runner does not check. | Not checked by the runner      | An alias: sonnet, opus, haiku, or fable. Not pinned to a version. | Not reported    |
| Inline    | No                        | The current agent's                          | The current agent's            | The current agent's                                               | Not reported    |

The runner writes `transport`, `isolation`, and `model_alias` to `results.json`. Its summary names the transport. Report both.
