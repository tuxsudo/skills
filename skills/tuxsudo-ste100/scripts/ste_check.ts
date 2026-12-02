#!/usr/bin/env -S npx tsx
/**
 * Check agent-directed prose against ASD-STE100 writing rules, and verify edits.
 *
 * Usage:
 *   npx tsx ste_check.ts check   <file | -> [--approved WORDS] [--disallowed PAIRS] [--phrasal PHRASES]
 *   npx tsx ste_check.ts compare <before> <after>
 *
 * check    Lists sentences in prose that may break a writing rule. Findings with
 *          severity "error" are rule breaks the script is confident about. Findings
 *          with severity "check" are heuristics: decide them by reading the sentence.
 * compare  Confirms that protected content is identical after an edit: frontmatter,
 *          fenced and indented code, tables, block quotes, HTML comments, inline code,
 *          quoted text, URLs and link targets. Exit status 1 means something protected
 *          changed or disappeared.
 *
 * WORDS and PHRASAL are one entry per line. PAIRS is "word -> approved alternative"
 * per line. Lines starting with # are ignored. Build them from your own licensed
 * copy of the ASD-STE100 dictionary; do not ship that dictionary with this skill.
 *
 * Node built-ins only. Output is JSON on stdout.
 */

import { readFileSync } from "node:fs";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Block {
  kind: string;
  start: number;
  lines: string[];
}

interface Span {
  kind: string;
  text: string;
}

interface Finding {
  line: number;
  severity: "error" | "check";
  rule: string;
  message: string;
  sentence: string;
}

interface Analysis {
  sentences: number;
  procedure_sentences: number;
  description_sentences: number;
  errors: number;
  checks: number;
  findings: Finding[];
}

class UsageError extends Error {}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PROTECTED_BLOCKS = [
  "frontmatter",
  "code",
  "indented_code",
  "table",
  "quote",
  "comment",
];

const FENCE_RE = /^\s*(`{3,}|~{3,})/;
const HEADING_RE = /^\s{0,3}#{1,6}\s/;
const LIST_RE = /^\s*(?:[-*+]|\d+[.)])\s+/;

// Imperative verbs. Used to classify procedural sentences and to spot two
// instructions joined in one sentence.
const VERBS = new Set<string>([
  "use",
  "run",
  "read",
  "write",
  "add",
  "create",
  "check",
  "do",
  "make",
  "set",
  "keep",
  "avoid",
  "start",
  "stop",
  "verify",
  "update",
  "open",
  "close",
  "install",
  "delete",
  "remove",
  "place",
  "put",
  "send",
  "ask",
  "list",
  "include",
  "follow",
  "load",
  "save",
  "commit",
  "push",
  "test",
  "build",
  "select",
  "choose",
  "enter",
  "click",
  "review",
  "confirm",
  "return",
  "call",
  "pass",
  "name",
  "define",
  "document",
  "explain",
  "report",
  "restart",
  "reload",
  "ensure",
  "replace",
  "rename",
  "prefer",
  "show",
  "find",
  "fix",
  "limit",
  "pin",
  "mark",
  "label",
  "group",
  "sort",
  "filter",
  "compare",
  "compile",
  "draft",
  "summarize",
  "copy",
  "move",
  "tag",
  "respond",
  "reply",
  "say",
  "treat",
  "leave",
  "stay",
  "respect",
  "apply",
  "match",
  "map",
  "split",
  "merge",
  "rebase",
  "fetch",
  "pull",
  "clone",
  "deploy",
  "log",
  "print",
  "execute",
  "generate",
  "produce",
  "display",
  "store",
  "skip",
  "ignore",
  "allow",
  "require",
  "describe",
  "identify",
  "decide",
  "consult",
]);

const PROCEDURE_STARTS = new Set<string>([
  ...VERBS,
  "never",
  "always",
  "if",
  "when",
  "before",
  "after",
  "you",
  "don't",
]);

const ING_EXCLUDE = new Set<string>([
  "nothing",
  "something",
  "anything",
  "everything",
  "morning",
  "evening",
  "during",
  "thing",
  "things",
  "string",
  "strings",
  "spring",
  "ring",
  "king",
  "bring",
  "sing",
  "ceiling",
  "wing",
  "sibling",
  "beginning",
  "pudding",
]);

// Built-in examples of two-word phrasal verbs. Add project-specific ones with --phrasal.
const PHRASAL_DEFAULT = ["put out", "give off", "turn on"];

const PROCEDURE_LIMIT = 20;
const DESCRIPTION_LIMIT = 25;

const INLINE_CODE_RE = /`[^`\n]+`/g;
const LINK_TARGET_RE = /\]\(([^()\s]+)\)/g;
const URL_RE = /https?:\/\/[^\s)>\]]+/g;
const QUOTE_RE = /"[^"\n]+"|“[^”\n]+”/g;
const PLACEHOLDER_RE = /(?:CODE|LINK|URL|QUOTE)\d+/g;
const ABBREV_RE = /\b(e\.g|i\.e|etc|vs|approx)\./g;
const WORD_RE = /[A-Za-z0-9][A-Za-z0-9'’-]*/g;
const ALPHA_RE = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;

const CONTRACTION_RE =
  /\b\w+n['’]t\b|\b(?:it|that|there|what|who|here|let|you|we|they|he|she|i)['’](?:s|re|ve|ll|d|m)\b/i;

// Irregular past participles that do not end in -ed or -en.
const IRREGULAR_PARTICIPLES =
  "kept|made|built|sent|set|put|taken|given|shown|seen|known|done|run|read|found|held|" +
  "left|lost|bought|brought|caught|chosen|thrown|drawn|driven|eaten|fallen|felt|" +
  "forgotten|got|grown|hidden|hit|hurt|meant|paid|said|sold|shut|spent|stood|taught|" +
  "told|understood|won|worn|written|broken|spoken|sent";
const PARTICIPLE = `(?:[a-z]+(?:ed|en)|${IRREGULAR_PARTICIPLES})`;

const PERFECT_RE = new RegExp(
  String.raw`\b(?:have|has|had)\s+(?:not\s+|never\s+|also\s+|just\s+|already\s+)?(?:been\s+)?${PARTICIPLE}\b`,
  "i",
);
const PROGRESSIVE_RE =
  /\b(?:am|is|are|was|were|be|been|being)\s+([a-z]+ing)\b/gi;
const PASSIVE_RE = new RegExp(
  String.raw`\b(?:am|is|are|was|were|be|been|being)\s+(?:not\s+|also\s+|always\s+|never\s+|still\s+|only\s+)?${PARTICIPLE}\b`,
  "i",
);
const MULTI_RE = new RegExp(
  String.raw`\b(?:and|then)\s+(?:then\s+)?(?:${[...VERBS].sort().join("|")})\b`,
  "i",
);

const STEM_SUFFIXES: Array<[string, string]> = [
  ["ies", "y"],
  ["es", ""],
  ["s", ""],
  ["ed", ""],
  ["ed", "e"],
  ["ing", ""],
  ["ing", "e"],
  ["d", ""],
];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Python's str.splitlines(): no trailing empty line after a final newline. */
function splitLines(text: string): string[] {
  const parts = text.split(/\r\n|\r|\n/);
  if (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

function readLines(path: string): string[] {
  const text =
    path === "-" ? readFileSync(0, "utf8") : readFileSync(path, "utf8");
  return splitLines(text);
}

/** Length of leading spaces and tabs, as in len(line) - len(line.lstrip(" \t")). */
function indentOf(line: string): number {
  return line.length - line.replace(/^[ \t]+/, "").length;
}

function isAllChar(text: string, ch: string): boolean {
  for (const c of text) if (c !== ch) return false;
  return true;
}

/** First n code points of a string (Python slices by code point). */
function firstChars(text: string, n: number): string {
  return Array.from(text).slice(0, n).join("");
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------------------------------------------------------------------------
// Block parsing: split a document into protected blocks and prose units
// ---------------------------------------------------------------------------

function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  // The open prose unit. Held in an object so control-flow narrowing stays simple.
  const state: { cur: Block | null } = { cur: null };
  const n = lines.length;
  let i = 0;

  const closeProse = (): void => {
    if (state.cur !== null) {
      blocks.push(state.cur);
      state.cur = null;
    }
  };

  if (n > 0 && lines[0].trim() === "---") {
    for (let j = 1; j < n; j++) {
      if (lines[j].trim() === "---") {
        blocks.push({
          kind: "frontmatter",
          start: 1,
          lines: lines.slice(0, j + 1),
        });
        i = j + 1;
        break;
      }
    }
  }

  let prevBlank = true;
  let inList = false;

  while (i < n) {
    const line = lines[i];
    const stripped = line.trim();
    const lineno = i + 1;
    const indent = indentOf(line);

    if (stripped === "") {
      closeProse();
      prevBlank = true;
      i += 1;
      continue;
    }

    const fence = FENCE_RE.exec(line);
    if (fence) {
      closeProse();
      const marker = fence[1];
      let j = i + 1;
      while (j < n) {
        const t = lines[j].trim();
        if (
          t.length > 0 &&
          isAllChar(t, marker[0]) &&
          t.length >= marker.length
        )
          break;
        j += 1;
      }
      const end = Math.min(j, n - 1);
      blocks.push({
        kind: "code",
        start: lineno,
        lines: lines.slice(i, end + 1),
      });
      i = end + 1;
      prevBlank = false;
      continue;
    }

    if (stripped.startsWith("<!--")) {
      closeProse();
      let j = i;
      while (j < n && !lines[j].includes("-->")) j += 1;
      const end = Math.min(j, n - 1);
      blocks.push({
        kind: "comment",
        start: lineno,
        lines: lines.slice(i, end + 1),
      });
      i = end + 1;
      prevBlank = false;
      continue;
    }

    if (stripped[0] === "|" || stripped[0] === ">") {
      closeProse();
      const marker = stripped[0];
      const kind = marker === "|" ? "table" : "quote";
      let j = i;
      while (j < n && lines[j].trim().startsWith(marker)) j += 1;
      blocks.push({ kind, start: lineno, lines: lines.slice(i, j) });
      i = j;
      prevBlank = false;
      continue;
    }

    if (HEADING_RE.test(line)) {
      closeProse();
      blocks.push({ kind: "heading", start: lineno, lines: [stripped] });
      i += 1;
      prevBlank = false;
      inList = false;
      continue;
    }

    if (indent >= 4 && prevBlank && !inList && state.cur === null) {
      let j = i;
      while (j < n && (lines[j].trim() === "" || indentOf(lines[j]) >= 4))
        j += 1;
      let end = j;
      while (end > i && lines[end - 1].trim() === "") end -= 1;
      blocks.push({
        kind: "indented_code",
        start: lineno,
        lines: lines.slice(i, end),
      });
      i = end;
      prevBlank = false;
      continue;
    }

    if (LIST_RE.test(line)) {
      closeProse();
      inList = true;
      const text = line.replace(LIST_RE, "").trim();
      state.cur = { kind: "prose", start: lineno, lines: [text] };
      prevBlank = false;
      i += 1;
      continue;
    }

    if (prevBlank && indent < 2) inList = false;
    if (state.cur === null) {
      state.cur = { kind: "prose", start: lineno, lines: [stripped] };
    } else {
      state.cur.lines.push(stripped);
    }
    prevBlank = false;
    i += 1;
  }

  closeProse();
  return blocks;
}

// ---------------------------------------------------------------------------
// Inline masking and sentence splitting
// ---------------------------------------------------------------------------

/** Replace inline code, link targets, URLs and quoted text with short placeholders. */
function maskInline(text: string): [string, Span[]] {
  const spans: Span[] = [];
  const stash =
    (kind: string) =>
    (match: string): string => {
      spans.push({ kind, text: match });
      return `${kind.toUpperCase()}${spans.length}`;
    };

  let out = text.replace(INLINE_CODE_RE, stash("code"));
  out = out.replace(LINK_TARGET_RE, (_match: string, target: string) => {
    spans.push({ kind: "link", text: target });
    return `](LINK${spans.length})`;
  });
  out = out.replace(URL_RE, stash("url"));
  out = out.replace(QUOTE_RE, stash("quote"));
  return [out, spans];
}

function splitSentences(text: string): string[] {
  const protectedText = text.replace(
    ABBREV_RE,
    (_match: string, stem: string) => `${stem}\u0000`,
  );
  const parts = protectedText.split(/(?<=[.!?])\s+/);
  return parts
    .filter((p) => p.trim() !== "")
    .map((p) => p.replaceAll("\u0000", ".").trim());
}

// ---------------------------------------------------------------------------
// Dictionary inputs (user-supplied)
// ---------------------------------------------------------------------------

function stemCandidates(word: string): string[] {
  const out = [word];
  for (const [suffix, replacement] of STEM_SUFFIXES) {
    if (word.endsWith(suffix) && word.length > suffix.length + 2) {
      out.push(word.slice(0, word.length - suffix.length) + replacement);
    }
  }
  return out;
}

function loadWords(path: string): Set<string> {
  const words = new Set<string>();
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim().toLowerCase();
    if (t !== "" && !t.startsWith("#")) words.add(t);
  }
  return words;
}

function loadPairs(path: string): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (t === "" || t.startsWith("#")) continue;
    const m = /\s*->\s*|\t/.exec(t);
    const parts =
      m !== null ? [t.slice(0, m.index), t.slice(m.index + m[0].length)] : [t];
    pairs.set(
      parts[0].trim().toLowerCase(),
      parts.length > 1 ? parts[1].trim() : "",
    );
  }
  return pairs;
}

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

function analyse(
  blocks: Block[],
  approved: Set<string> | null,
  disallowed: Map<string, string>,
  phrasal: string[],
): Analysis {
  const phrases = [...phrasal].sort();
  const findings: Finding[] = [];
  const counts = { sentences: 0, procedure: 0, description: 0 };

  for (const block of blocks) {
    if (block.kind !== "prose" && block.kind !== "heading") continue;
    const raw = block.lines.map((l) => l.trim()).join(" ");
    const [masked] = maskInline(raw);
    const lineNo = block.start;

    for (const sent of splitSentences(masked)) {
      const words = sent.match(WORD_RE) ?? [];
      const lower = words.map((w) => w.toLowerCase());
      const isHeading = block.kind === "heading";
      const kind = isHeading
        ? "heading"
        : lower.length > 0 && PROCEDURE_STARTS.has(lower[0])
          ? "procedure"
          : "description";

      if (!isHeading) {
        counts.sentences += 1;
        if (kind === "procedure") counts.procedure += 1;
        else counts.description += 1;
      }

      const chars = Array.from(sent);
      const excerpt =
        chars.length <= 200 ? sent : `${firstChars(sent, 197)}...`;
      const add = (
        rule: string,
        severity: "error" | "check",
        message: string,
      ): void => {
        findings.push({
          line: lineNo,
          severity,
          rule,
          message,
          sentence: excerpt,
        });
      };

      if (!isHeading) {
        if (sent.includes(";"))
          add("8.1", "error", "Semicolon. Split the sentence instead.");
        if (CONTRACTION_RE.test(sent))
          add("4.2", "error", "Contraction. Write the full form.");

        const limit =
          kind === "procedure" ? PROCEDURE_LIMIT : DESCRIPTION_LIMIT;
        if (words.length > limit) {
          add(
            "5.1 / 6.3",
            "error",
            `${capitalize(kind)} sentence has ${words.length} words; the limit is ${limit}.`,
          );
        }
        if (PERFECT_RE.test(sent)) {
          add(
            "3.4",
            "check",
            "Possible present perfect or auxiliary construction. Use a simple tense.",
          );
        }
        for (const m of sent.matchAll(PROGRESSIVE_RE)) {
          if (!ING_EXCLUDE.has(m[1].toLowerCase())) {
            add(
              "3.4",
              "check",
              "Possible progressive form (auxiliary plus -ing).",
            );
            break;
          }
        }
        if (PASSIVE_RE.test(sent)) {
          add(
            "3.6",
            "check",
            "Possible passive voice. Procedures need active voice. Passive is for descriptive text when the agent is unknown.",
          );
        }
        if (MULTI_RE.test(sent)) {
          add(
            "5.2",
            "check",
            "Possibly two instructions in one sentence. Split it unless both actions happen at the same time.",
          );
        }
      }

      const ingWords = [
        ...new Set(
          lower.filter(
            (w) => w.endsWith("ing") && w.length >= 5 && !ING_EXCLUDE.has(w),
          ),
        ),
      ].sort();
      if (ingWords.length > 0 && !isHeading) {
        add(
          "3.5",
          "check",
          `-ing form (${ingWords.join(", ")}). Use it only as a technical noun or as a modifier in one.`,
        );
      }

      for (const phrase of phrases) {
        if (
          new RegExp(String.raw`\b${escapeRegExp(phrase)}\b`, "i").test(sent)
        ) {
          add(
            "9.3",
            "error",
            `Two-word phrasal verb '${phrase}'. Use one approved verb.`,
          );
        }
      }

      for (const [key, alternative] of disallowed) {
        if (
          key.includes(" ") &&
          new RegExp(String.raw`\b${escapeRegExp(key)}\b`, "i").test(sent)
        ) {
          add(
            "1.1",
            "error",
            `'${key}' is not approved. Use: ${alternative || "an approved word"}.`,
          );
        }
      }

      if (approved !== null || disallowed.size > 0) {
        const vocab = sent.replace(PLACEHOLDER_RE, " ");
        for (const token of vocab.match(ALPHA_RE) ?? []) {
          const low = token.toLowerCase().replace(/’/g, "'");
          const candidates = stemCandidates(low);
          const singleHit = candidates.find(
            (c) => disallowed.has(c) && !c.includes(" "),
          );
          if (singleHit !== undefined) {
            const alternative = disallowed.get(singleHit) ?? "";
            add(
              "1.1",
              "error",
              `'${token}' is not approved. Use: ${alternative || "an approved word"}.`,
            );
          } else if (
            approved !== null &&
            !candidates.some((c) => approved.has(c))
          ) {
            add(
              "1.1",
              "check",
              `'${token}' is not in the approved list. Confirm it is a technical name or verb, or replace it.`,
            );
          }
        }
      }
    }
  }

  return {
    sentences: counts.sentences,
    procedure_sentences: counts.procedure,
    description_sentences: counts.description,
    errors: findings.filter((f) => f.severity === "error").length,
    checks: findings.filter((f) => f.severity === "check").length,
    findings,
  };
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

function cmdCheck(
  path: string,
  approvedPath: string,
  disallowedPath: string,
  phrasalPath: string,
): number {
  const blocks = parseBlocks(readLines(path));
  const approved = approvedPath ? loadWords(approvedPath) : null;
  const disallowed = disallowedPath
    ? loadPairs(disallowedPath)
    : new Map<string, string>();
  const phrasal = new Set<string>([
    ...PHRASAL_DEFAULT,
    ...(phrasalPath ? loadWords(phrasalPath) : []),
  ]);

  const result = analyse(blocks, approved, disallowed, [...phrasal]);

  const protectedCounts = new Map<string, number>();
  for (const b of blocks) {
    if (PROTECTED_BLOCKS.includes(b.kind))
      protectedCounts.set(b.kind, (protectedCounts.get(b.kind) ?? 0) + 1);
  }

  const output = {
    source: path,
    protected_blocks: Object.fromEntries(
      PROTECTED_BLOCKS.map((k) => [k, protectedCounts.get(k) ?? 0]),
    ),
    dictionary: {
      approved_words: approved !== null ? approved.size : null,
      disallowed_entries: disallowed.size,
      note:
        approved !== null || disallowed.size > 0
          ? null
          : "No dictionary supplied: word-level checks skipped. Rules 1.1 and 1.2 are not verified.",
    },
    ...result,
  };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  return 0;
}

function protectedSignature(blocks: Block[]): Array<[string, string]> {
  return blocks
    .filter((b) => PROTECTED_BLOCKS.includes(b.kind))
    .map((b): [string, string] => [b.kind, b.lines.join("\n").trimEnd()]);
}

function inlineSignature(
  blocks: Block[],
): Map<string, { kind: string; text: string; count: number }> {
  const counter = new Map<
    string,
    { kind: string; text: string; count: number }
  >();
  for (const block of blocks) {
    if (block.kind !== "prose" && block.kind !== "heading") continue;
    const [, spans] = maskInline(block.lines.map((l) => l.trim()).join(" "));
    for (const span of spans) {
      const key = `${span.kind}\u0000${span.text}`;
      const entry = counter.get(key);
      if (entry) entry.count += 1;
      else counter.set(key, { kind: span.kind, text: span.text, count: 1 });
    }
  }
  return counter;
}

function cmdCompare(beforePath: string, afterPath: string): number {
  const beforeBlocks = parseBlocks(readLines(beforePath));
  const afterBlocks = parseBlocks(readLines(afterPath));
  const problems: Array<Record<string, unknown>> = [];

  const beforeProtected = protectedSignature(beforeBlocks);
  const afterProtected = protectedSignature(afterBlocks);
  if (beforeProtected.length !== afterProtected.length) {
    problems.push({
      type: "protected_block_count_changed",
      before: beforeProtected.length,
      after: afterProtected.length,
    });
  }
  const shared = Math.min(beforeProtected.length, afterProtected.length);
  for (let index = 0; index < shared; index++) {
    const [oldKind, oldText] = beforeProtected[index];
    const [newKind, newText] = afterProtected[index];
    if (oldKind !== newKind || oldText !== newText) {
      problems.push({
        type: "protected_block_changed",
        index,
        kind: oldKind,
        before: firstChars(oldText, 400),
        after: firstChars(newText, 400),
      });
    }
  }

  const beforeInline = inlineSignature(beforeBlocks);
  const afterInline = inlineSignature(afterBlocks);
  for (const [key, entry] of beforeInline) {
    const diff = entry.count - (afterInline.get(key)?.count ?? 0);
    if (diff > 0) {
      problems.push({
        type: "inline_protected_missing",
        kind: entry.kind,
        text: entry.text,
        count: diff,
      });
    }
  }
  for (const [key, entry] of afterInline) {
    const diff = entry.count - (beforeInline.get(key)?.count ?? 0);
    if (diff > 0) {
      problems.push({
        type: "inline_protected_added",
        kind: entry.kind,
        text: entry.text,
        count: diff,
      });
    }
  }

  const phrasal = [...PHRASAL_DEFAULT].sort();
  const beforeResult = analyse(
    beforeBlocks,
    null,
    new Map<string, string>(),
    phrasal,
  );
  const afterResult = analyse(
    afterBlocks,
    null,
    new Map<string, string>(),
    phrasal,
  );

  const summary = (r: Analysis) => ({
    sentences: r.sentences,
    procedure_sentences: r.procedure_sentences,
    description_sentences: r.description_sentences,
    errors: r.errors,
    checks: r.checks,
  });
  const headings = (blocks: Block[]) =>
    blocks.filter((b) => b.kind === "heading").map((b) => b.lines[0]);

  const result = {
    result: problems.length === 0 ? "pass" : "fail",
    problems,
    before: summary(beforeResult),
    after: summary(afterResult),
    headings: { before: headings(beforeBlocks), after: headings(afterBlocks) },
  };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return problems.length === 0 ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Command-line handling
// ---------------------------------------------------------------------------

const USAGE = `usage: ste_check.ts [-h] {check,compare} ...

Check agent-directed prose against ASD-STE100 writing rules, and verify edits.

commands:
  check   <file | ->  list sentences that may break ASD-STE100 writing rules
                      options: --approved FILE, --disallowed FILE, --phrasal FILE
  compare <before> <after>
                      verify protected content is identical after an edit (exit 1 on failure)
`;

function parseOptions(
  tokens: string[],
  allowed: string[],
): { positional: string[]; options: Map<string, string> } {
  const positional: string[] = [];
  const options = new Map<string, string>();
  for (let k = 0; k < tokens.length; k++) {
    const tok = tokens[k];
    if (tok.startsWith("--")) {
      const eq = tok.indexOf("=");
      const name = eq >= 0 ? tok.slice(0, eq) : tok;
      if (!allowed.includes(name))
        throw new UsageError(`unrecognized arguments: ${tok}`);
      if (eq >= 0) {
        options.set(name, tok.slice(eq + 1));
      } else {
        if (k + 1 >= tokens.length)
          throw new UsageError(`argument ${name}: expected one argument`);
        k += 1;
        options.set(name, tokens[k]);
      }
    } else {
      positional.push(tok);
    }
  }
  return { positional, options };
}

function main(argv: string[]): number {
  const [command, ...rest] = argv;
  if (command === undefined) {
    process.stderr.write(USAGE);
    throw new UsageError("the following arguments are required: command");
  }
  if (command === "-h" || command === "--help") {
    process.stdout.write(USAGE);
    return 0;
  }

  if (command === "check") {
    const { positional, options } = parseOptions(rest, [
      "--approved",
      "--disallowed",
      "--phrasal",
    ]);
    if (positional.length !== 1)
      throw new UsageError("check takes exactly one path (or - for stdin)");
    return cmdCheck(
      positional[0],
      options.get("--approved") ?? "",
      options.get("--disallowed") ?? "",
      options.get("--phrasal") ?? "",
    );
  }

  if (command === "compare") {
    const { positional } = parseOptions(rest, []);
    if (positional.length !== 2)
      throw new UsageError("compare takes exactly two paths: <before> <after>");
    return cmdCompare(positional[0], positional[1]);
  }

  throw new UsageError(
    `invalid command: ${command} (choose from check, compare)`,
  );
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  if (err instanceof UsageError) {
    process.stderr.write(`ste_check.ts: error: ${err.message}\n`);
    process.exitCode = 2;
  } else {
    process.stderr.write(`ste_check.ts: error: ${(err as Error).message}\n`);
    process.exitCode = 1;
  }
}
