#!/usr/bin/env node
/**
 * Check the agent-facing docs in a project: each skill under .agents/skills, and the root AGENTS.md.
 *
 * Usage:
 *   node .agents/skills/tuxsudo-agent-docs/scripts/check-agent-docs.ts [root]
 *
 * The root defaults to the current folder. Run the command from the project root.
 * A project without package.json or AGENTS.md is still checked. Those checks are skipped.
 *
 * Each finding prints on one line as "level: file[:line]: message".
 * Exit status 1 means at least one error. Warnings do not change the exit status.
 *
 * Frontmatter values must fit on one line, because this script does not parse YAML.
 * Node built-ins only.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

export interface Finding {
  level: "error" | "warning";
  file: string;
  line?: number;
  message: string;
}

interface Context {
  root: string;
  scripts: Set<string>;
  findings: Finding[];
}

interface Line {
  number: number;
  text: string;
}

// Keys from the Agent Skills spec. Other keys break uploads to claude.ai and the API.
const PORTABLE_KEYS = [
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
];

const MAX_NAME_LENGTH = 64;
const MAX_DESCRIPTION_LENGTH = 1024;
const MAX_SKILL_LINES = 500;

// Anthropic advises a table of contents for a reference file longer than this.
const MAX_REFERENCE_LINES = 100;

const MAX_AGENTS_LINES = 200;
// Codex stops reading project docs at 32 KiB.
const MAX_AGENTS_BYTES = 32 * 1024;

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TRIGGER_PATTERN = /\buse (?:this skill|it|when|whenever)\b/i;
const TOC_PATTERN = /^#{1,6}\s+(?:table of contents|contents)\s*$/i;

export function checkAgentDocs(root: string): Finding[] {
  const findings: Finding[] = [];
  const ctx: Context = { root, scripts: readScripts(root, findings), findings };

  const skillsDir = join(root, ".agents", "skills");
  if (existsSync(skillsDir)) {
    for (const entry of listDir(skillsDir)) {
      if (entry.isDirectory()) {
        checkSkill(ctx, join(skillsDir, entry.name), entry.name);
      }
    }
  }

  const agentsFile = join(root, "AGENTS.md");
  if (existsSync(agentsFile)) {
    checkAgentsFile(ctx, agentsFile);
  }

  return findings;
}

function readScripts(root: string, findings: Finding[]): Set<string> {
  const packageFile = join(root, "package.json");
  if (!existsSync(packageFile)) {
    return new Set();
  }
  try {
    const pkg: { scripts?: Record<string, string> } = JSON.parse(
      readFileSync(packageFile, "utf8"),
    );
    return new Set(Object.keys(pkg.scripts ?? {}));
  } catch {
    findings.push({
      level: "error",
      file: "package.json",
      message: "cannot parse package.json",
    });
    return new Set();
  }
}

function checkSkill(ctx: Context, skillDir: string, folder: string): void {
  const skillFile = join(skillDir, "SKILL.md");
  if (!existsSync(skillFile)) {
    add(ctx, "error", skillDir, "skill folder has no SKILL.md");
    return;
  }

  const text = readFileSync(skillFile, "utf8");
  checkFrontmatter(ctx, skillFile, text, folder);

  const lines = countLines(text);
  if (lines > MAX_SKILL_LINES) {
    add(
      ctx,
      "error",
      skillFile,
      `SKILL.md is ${lines} lines; the limit is ${MAX_SKILL_LINES}`,
    );
  }
  checkCapsWords(ctx, skillFile, text);
  checkLinks(ctx, skillFile, text);
  checkNpmRuns(ctx, skillFile, text);

  const referenceDir = join(skillDir, "references");
  if (existsSync(referenceDir)) {
    for (const entry of listDir(referenceDir)) {
      if (entry.isFile() && entry.name.endsWith(".md")) {
        checkReference(ctx, join(referenceDir, entry.name), referenceDir);
      }
    }
  }
}

function checkReference(
  ctx: Context,
  file: string,
  referenceDir: string,
): void {
  const text = readFileSync(file, "utf8");
  const lines = countLines(text);
  const hasToc = proseLines(text).some((line) => TOC_PATTERN.test(line.text));
  if (lines > MAX_REFERENCE_LINES && !hasToc) {
    add(
      ctx,
      "error",
      file,
      `reference is ${lines} lines and has no table of contents; add one`,
    );
  }
  checkCapsWords(ctx, file, text);
  checkLinks(ctx, file, text, referenceDir);
  checkNpmRuns(ctx, file, text);
}

function checkAgentsFile(ctx: Context, file: string): void {
  const text = readFileSync(file, "utf8");
  const lines = countLines(text);
  if (lines > MAX_AGENTS_LINES) {
    add(
      ctx,
      "error",
      file,
      `AGENTS.md is ${lines} lines; the limit is ${MAX_AGENTS_LINES}`,
    );
  }
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_AGENTS_BYTES) {
    add(ctx, "error", file, `AGENTS.md is ${bytes} bytes; the limit is 32 KiB`);
  }
  checkLinks(ctx, file, text);
  checkNpmRuns(ctx, file, text);
}

function checkFrontmatter(
  ctx: Context,
  file: string,
  text: string,
  folder: string,
): void {
  const lines = splitLines(text);
  const end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end === -1) {
    add(
      ctx,
      "error",
      file,
      "SKILL.md must start with a frontmatter block between two --- lines",
    );
    return;
  }

  const fields = new Map<string, string>();
  for (let index = 1; index < end; index++) {
    const line = lines[index];
    if (line.trim() === "") {
      continue;
    }
    const match = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(line);
    if (match === null) {
      add(
        ctx,
        "error",
        file,
        `cannot read frontmatter line "${line.trim()}"; keep each value on one line`,
        index + 1,
      );
      continue;
    }
    const key = match[1];
    if (!PORTABLE_KEYS.includes(key)) {
      add(
        ctx,
        "error",
        file,
        `frontmatter key "${key}" is not portable; use only: ${PORTABLE_KEYS.join(", ")}`,
        index + 1,
      );
    }
    fields.set(key, unquote((match[2] ?? "").trim()));
  }

  checkName(ctx, file, fields.get("name"), folder);
  checkDescription(ctx, file, fields.get("description"));
}

function checkName(
  ctx: Context,
  file: string,
  name: string | undefined,
  folder: string,
): void {
  if (!name) {
    add(ctx, "error", file, "frontmatter needs a name");
    return;
  }
  if (name.length > MAX_NAME_LENGTH) {
    add(
      ctx,
      "error",
      file,
      `name is ${name.length} characters; the limit is ${MAX_NAME_LENGTH}`,
    );
  }
  if (!NAME_PATTERN.test(name)) {
    add(
      ctx,
      "error",
      file,
      `name "${name}" must use lowercase letters, digits, and single hyphens between words`,
    );
  }
  if (name !== folder) {
    add(
      ctx,
      "error",
      file,
      `name "${name}" must match the folder name "${folder}"`,
    );
  }
  if (/claude|anthropic/i.test(name)) {
    add(
      ctx,
      "error",
      file,
      `name "${name}" cannot contain "claude" or "anthropic"`,
    );
  }
}

function checkDescription(
  ctx: Context,
  file: string,
  description: string | undefined,
): void {
  if (!description) {
    add(ctx, "error", file, "frontmatter needs a description");
    return;
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    add(
      ctx,
      "error",
      file,
      `description is ${description.length} characters; the limit is ${MAX_DESCRIPTION_LENGTH}`,
    );
  }
  if (!TRIGGER_PATTERN.test(description)) {
    add(
      ctx,
      "warning",
      file,
      'description does not say when to use the skill. Add a phrase such as "Use when the user asks for ..."',
    );
  }
}

function checkCapsWords(ctx: Context, file: string, text: string): void {
  for (const line of proseLines(text)) {
    const prose = line.text.replace(/`[^`]*`/g, "");
    for (const match of prose.matchAll(/\b(MUST|ALWAYS|NEVER)\b/g)) {
      add(
        ctx,
        "warning",
        file,
        `${match[1]} is an all-caps directive. Give the reason instead. Use all caps only for a costly mistake.`,
        line.number,
      );
    }
  }
}

function checkLinks(
  ctx: Context,
  file: string,
  text: string,
  referenceDir?: string,
): void {
  for (const line of proseLines(text)) {
    for (const match of line.text.matchAll(
      /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    )) {
      const target = match[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) {
        continue;
      }
      const path = target.replace(/[?#].*$/, "");
      if (path === "") {
        continue;
      }
      const resolved = resolve(dirname(file), path);
      if (!existsSync(resolved)) {
        add(
          ctx,
          "error",
          file,
          `link "${target}" points to a file that does not exist`,
          line.number,
        );
      } else if (
        referenceDir !== undefined &&
        resolved.startsWith(`${referenceDir}${sep}`)
      ) {
        add(
          ctx,
          "error",
          file,
          `link "${target}" points to another reference. Link to references from SKILL.md only`,
          line.number,
        );
      }
    }
  }
}

function checkNpmRuns(ctx: Context, file: string, text: string): void {
  for (const [index, line] of splitLines(text).entries()) {
    for (const match of line.matchAll(/\bnpm run ([A-Za-z0-9:_-]+)/g)) {
      if (!ctx.scripts.has(match[1])) {
        add(
          ctx,
          "error",
          file,
          `"npm run ${match[1]}" has no matching script in package.json`,
          index + 1,
        );
      }
    }
  }
}

/** Lines outside fenced code blocks, numbered from 1. */
function proseLines(text: string): Line[] {
  const lines: Line[] = [];
  let inFence = false;
  for (const [index, line] of splitLines(text).entries()) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
    } else if (!inFence) {
      lines.push({ number: index + 1, text: line });
    }
  }
  return lines;
}

function splitLines(text: string): string[] {
  return text.split("\n").map((line) => line.replace(/\r$/, ""));
}

function countLines(text: string): number {
  const count = text.split("\n").length;
  return text.endsWith("\n") ? count - 1 : count;
}

function unquote(value: string): string {
  const quoted = /^(["'])(.*)\1$/.exec(value);
  return quoted === null ? value : quoted[2];
}

function listDir(path: string) {
  return readdirSync(path, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

function toPosix(root: string, path: string): string {
  return relative(root, path).split(sep).join("/");
}

function add(
  ctx: Context,
  level: Finding["level"],
  path: string,
  message: string,
  line?: number,
): void {
  const finding: Finding = { level, file: toPosix(ctx.root, path), message };
  if (line !== undefined) {
    finding.line = line;
  }
  ctx.findings.push(finding);
}

// The project root is the folder the command runs in, unless a root argument is given.
function main(args: string[]): number {
  const root = args[0] === undefined ? process.cwd() : resolve(args[0]);
  const findings = checkAgentDocs(root);
  for (const finding of findings) {
    const where =
      finding.line === undefined
        ? finding.file
        : `${finding.file}:${finding.line}`;
    console.log(`${finding.level}: ${where}: ${finding.message}`);
  }
  const errors = findings.filter((finding) => finding.level === "error").length;
  console.log(`${errors} error(s), ${findings.length - errors} warning(s)`);
  return errors === 0 ? 0 : 1;
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = main(process.argv.slice(2));
}
