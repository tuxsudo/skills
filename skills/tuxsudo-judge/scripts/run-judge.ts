#!/usr/bin/env node
/**
 * Run one judge over a set of items, then compare its verdicts with the labels.
 *
 * Usage:
 *   node scripts/run-judge.ts <judge-dir> <items.json> [--labeled-only] [--dry-run]
 *                             [--out <dir>] [--model <id>] [--votes <n>]
 *   node scripts/run-judge.ts <judge-dir> <items.json> --render [<dir>]
 *                             [--transport subagent|inline] [--alias sonnet|opus|haiku|fable]
 *   node scripts/run-judge.ts <judge-dir> <items.json> --pending <dir>
 *   node scripts/run-judge.ts <judge-dir> <items.json> --collect <dir> [--out <dir>]
 *   node scripts/run-judge.ts <judge-dir> <items.json> --preflight [--model <id>]
 *
 * The replies come from one of three transports:
 *   1. The claude CLI (default). Each call starts `claude -p`. Needs a working CLI.
 *   2. Subagents or inline. --render writes one prompt file per call. Without <dir>, it makes
 *      a new folder in the OS temp folder and prints its path. An agent writes one reply file
 *      per prompt. --pending prints the prompts that have no reply yet. --collect reads the
 *      replies and runs the same checks.
 * --preflight reports whether the CLI can run judge calls. It exits 0 when it can.
 *
 * <judge-dir> holds judge.json. For kind "llm" it also holds the prompt file. For kind
 * "code" it holds the grader file, which exports grade(fields).
 * <items.json> is a JSON array of objects. An item may have "label": "pass" or "fail" for
 * binary, scale, and code judges, or "a", "b", or "tie" for pairwise judges.
 *
 * Writes <out>/results.json and prints a summary. <out> defaults to
 * <judge-dir>/results/<timestamp>.
 *
 * Exit status: 0 when every item is valid and any calibration gate passes or is absent.
 * 1 when an item is invalid or a gate fails. 2 on a usage or setup error. Each LLM call
 * starts `claude -p`, which costs money. Node built-ins only.
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Judge model when judge.json names none. Matches DEFAULT_JUDGE_MODEL in run-evals.ts. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";
/** Calls per binary or scale item. An odd count gives a clear majority. */
export const DEFAULT_VOTES = 3;
/** Items judged at once. Each call starts one claude process. */
const CONCURRENCY = 4;
/** Milliseconds before a claude call is stopped. Matches JUDGE_TIMEOUT_MS in run-evals.ts. */
const CALL_TIMEOUT_MS = 300_000;
/** Bytes of stdout that one claude call may return. */
const MAX_BUFFER_BYTES = 16 * 1024 * 1024;
/**
 * Linux allows about 128 KiB for one argument. The prompt is one argument, so a larger
 * prompt fails here with a message, not at spawn time.
 */
const MAX_PROMPT_CHARS = 100_000;
/** Gate thresholds used when judge.json sets none. */
const DEFAULT_GATE: Gate = { min_tpr: 0.9, min_tnr: 0.9, min_agreement: 0.8 };
/** Characters of reasoning kept for each item. */
const REASON_LIMIT = 500;
/** Disagreements printed in the summary. results.json holds all of them. */
const SHOW_DISAGREEMENTS = 5;
const USAGE = `usage: node scripts/run-judge.ts <judge-dir> <items.json> [--labeled-only] [--dry-run]
                             [--out <dir>] [--model <id>] [--votes <n>]
                             [--render [<dir>] [--transport subagent|inline] [--alias <name>]]
                             [--pending <dir>] [--collect <dir>]
       node scripts/run-judge.ts <judge-dir> <items.json> --preflight [--model <id>]`;
/** Options that take a value. --render also takes none, which makes a folder in the temp folder. */
const VALUE_OPTIONS: readonly string[] = [
  "--out",
  "--model",
  "--votes",
  "--render",
  "--collect",
  "--pending",
  "--transport",
  "--alias",
];
/** Model aliases that the Agent tool accepts for a subagent. */
const ALIASES: readonly string[] = ["sonnet", "opus", "haiku", "fable"];
/** The transport of a plain CLI run. */
const CLI_TRANSPORT: TransportInfo = {
  name: "cli",
  isolation: "process",
  alias: null,
};

/** The last <result> tag in a reply. */
const RESULT_TAG = /<result>([\s\S]*?)<\/result>/gi;
const REASONING_TAG = /<\/?reasoning>/gi;
/** A placeholder in a template, such as {{output}}. */
const PLACEHOLDER = /\{\{\s*([A-Za-z_]\w*)\s*\}\}/g;
/** Pairwise answers, mapped to the slot that each one names. */
const PAIR_SLOTS: ReadonlyMap<string, string> = new Map([
  ["a", "first"],
  ["b", "second"],
  ["tie", "tie"],
]);
const BINARY_VALUES: ReadonlySet<string> = new Set(["pass", "fail", "unknown"]);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Gate {
  min_tpr: number;
  min_tnr: number;
  min_agreement: number;
}

export interface Scale {
  min: number;
  max: number;
  pass_at: number;
}

export interface Spec {
  name: string;
  kind: "llm" | "code";
  type: "binary" | "scale" | "pairwise" | undefined;
  prompt: string | undefined;
  code: string | undefined;
  model: string;
  generator_model: string | undefined;
  votes: number;
  scale: Scale | undefined;
  gate: Gate;
  /** Ids of items that the prompt shows as few-shot examples. They are not run or calibrated. */
  examples: string[];
}

export interface Item {
  id: string;
  label: string | undefined;
  fields: Record<string, unknown>;
}

export interface CodeResult {
  verdict: string;
  reason?: string;
}

export type CodeGrader = (
  fields: Record<string, unknown>,
) => CodeResult | Promise<CodeResult>;

export interface Judge {
  dir: string;
  spec: Spec;
  template: string | undefined;
  grade: CodeGrader | undefined;
}

export interface ModelReply {
  text: string;
  costUsd: number;
}

export type CallModel = (model: string, prompt: string) => Promise<ModelReply>;

/** Where the replies came from. "cli" runs claude in a separate process. */
export type TransportName = "cli" | "subagent" | "inline";

export interface TransportInfo {
  name: TransportName;
  /**
   * "process": a separate claude process with no tools. "fresh-agent": a separate agent
   * turn, isolated by instruction. "none": the current agent judged in its own context.
   */
  isolation: "process" | "fresh-agent" | "none";
  /** The model alias that a subagent ran on. Null for the CLI and inline transports. */
  alias: string | null;
}

export interface Deps {
  callModel: CallModel;
  /** Defaults to the CLI transport. */
  transport?: TransportInfo;
}

/** One parsed reply. value is undefined when the reply is invalid. */
export interface Vote {
  value: string | undefined;
  error: string | undefined;
  reasoning: string;
  reply: string;
}

export interface ItemResult {
  id: string;
  label: string | undefined;
  verdict: string;
  score: number | undefined;
  unanimous: boolean;
  reasoning: string;
  error: string | undefined;
  /** Binary and scale: one entry per vote. Pairwise: [a shown first, b shown first]. */
  votes: Vote[];
  cost_usd: number;
}

export interface Calibration {
  labeled: number;
  invalid: number;
  unknown: number;
  decided_pass: number;
  decided_fail: number;
  tpr: number | undefined;
  tnr: number | undefined;
  agreement: number | undefined;
}

export interface GateResult {
  applicable: boolean;
  passed: boolean;
  problems: string[];
}

export interface Disagreement {
  id: string;
  label: string | undefined;
  verdict: string;
  reasoning: string;
  error: string | undefined;
}

export interface Report {
  judge: string;
  kind: string;
  type: string | undefined;
  model: string;
  transport: TransportName;
  isolation: string;
  model_alias: string | null;
  votes: number;
  run_items: number;
  invalid: number;
  verdicts: Record<string, number>;
  unanimous_rate: number | undefined;
  calibration: Calibration;
  gate: GateResult;
  /** Null when the transport does not report cost. Only the CLI does. */
  cost_usd: number | null;
  disagreements: Disagreement[];
  examples_excluded: string[];
  results: ItemResult[];
}

export interface CliOptions {
  judgeDir: string;
  itemsPath: string;
  labeledOnly: boolean;
  dryRun: boolean;
  preflight: boolean;
  /** The folder that --render writes to. Undefined when --render has no folder. */
  render: string | undefined;
  /** True when --render has no folder. The runner then makes one in the OS temp folder. */
  renderNew: boolean;
  collect: string | undefined;
  pending: string | undefined;
  transport: "subagent" | "inline";
  alias: string | undefined;
  out: string | undefined;
  model: string | undefined;
  votes: number | undefined;
}

/** One model call that --render wrote. The reply file is where the answer goes. */
export interface RenderedCall {
  file: string;
  reply: string;
  sha256: string;
  item: string;
}

/** Written by --render and read by --collect. It holds ids and hashes, never labels. */
export interface Manifest {
  judge: string;
  transport: "subagent" | "inline";
  alias: string | null;
  model: string;
  items_sha256: string;
  calls: RenderedCall[];
}

/** The result of one command. code is the exit status, or an error code such as ENOENT. */
export interface CommandResult {
  code: number | string;
  stdout: string;
  stderr: string;
}

export type RunCommand = (
  file: string,
  args: string[],
) => Promise<CommandResult>;

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export interface Preflight {
  cli: boolean;
  checks: Check[];
}

export interface Output {
  log(text: string): void;
  error(text: string): void;
}

export interface MainDeps {
  callModel: CallModel;
  runCommand: RunCommand;
  output: Output;
  /** Makes the folder for --render when none is given. Tests pass one that stays in their folder. */
  newRenderDir?: () => string;
}

/** A problem with the judge folder, the items, or the command line. Found before any call. */
export class SetupError extends Error {}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fail(message: string): never {
  throw new SetupError(message);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readFileOrFail(path: string, what: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return fail(`cannot read ${what} at ${path}`);
  }
}

function readJsonOrFail(path: string, what: string): unknown {
  const text = readFileOrFail(path, what);
  try {
    return JSON.parse(text);
  } catch {
    return fail(`${what} at ${path} is not valid JSON`);
  }
}

function asObject(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(message);
  }
  return value as Record<string, unknown>;
}

function requireString(obj: Record<string, unknown>, key: string): string {
  const value = obj[key];
  if (typeof value !== "string" || value.trim() === "") {
    fail(`judge.json needs a non-empty "${key}" string`);
  }
  return value;
}

function optionalString(
  obj: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = obj[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || value.trim() === "") {
    fail(`judge.json "${key}" must be a non-empty string`);
  }
  return value;
}

function requireInt(obj: Record<string, unknown>, key: string): number {
  const value = obj[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    fail(`"${key}" must be an integer`);
  }
  return value;
}

function optionalVotes(obj: Record<string, unknown>): number {
  if (obj.votes === undefined) {
    return DEFAULT_VOTES;
  }
  const votes = requireInt(obj, "votes");
  if (votes < 1) {
    fail(`judge.json "votes" must be at least 1`);
  }
  return votes;
}

function parseGate(value: unknown): Gate {
  const gate: Gate = { ...DEFAULT_GATE };
  if (value === undefined) {
    return gate;
  }
  const obj = asObject(value, `judge.json "gate" must be an object`);
  for (const key of ["min_tpr", "min_tnr", "min_agreement"] as const) {
    const setting = obj[key];
    if (setting === undefined) {
      continue;
    }
    if (typeof setting !== "number" || setting < 0 || setting > 1) {
      fail(`gate.${key} must be a number from 0 to 1`);
    }
    gate[key] = setting;
  }
  return gate;
}

function parseScale(value: unknown): Scale {
  const obj = asObject(
    value,
    `judge.json "scale" must be an object with min, max, and pass_at`,
  );
  const min = requireInt(obj, "min");
  const max = requireInt(obj, "max");
  const passAt = requireInt(obj, "pass_at");
  if (min >= max) {
    fail(`scale.min must be below scale.max`);
  }
  if (passAt < min || passAt > max) {
    fail(`scale.pass_at must be from ${min} to ${max}`);
  }
  return { min, max, pass_at: passAt };
}

// ---------------------------------------------------------------------------
// Loading and validation
// ---------------------------------------------------------------------------

/** Checks judge.json and returns the spec. Does not read any other file. */
export function parseSpec(raw: unknown): Spec {
  const obj = asObject(raw, "judge.json must hold a JSON object");
  const name = requireString(obj, "name");
  const kind = obj.kind;
  if (kind !== "llm" && kind !== "code") {
    fail(`judge.json "kind" must be "llm" or "code"`);
  }
  const model = optionalString(obj, "model") ?? DEFAULT_MODEL;
  const generator = optionalString(obj, "generator_model");
  const votes = optionalVotes(obj);
  const gate = parseGate(obj.gate);
  const examples = parseExamples(obj.examples, kind);
  if (kind === "code") {
    return {
      name,
      kind,
      type: undefined,
      prompt: undefined,
      code: requireString(obj, "code"),
      model,
      generator_model: generator,
      votes,
      scale: undefined,
      gate,
      examples,
    };
  }
  const type = obj.type;
  if (type !== "binary" && type !== "scale" && type !== "pairwise") {
    fail(`judge.json "type" must be "binary", "scale", or "pairwise"`);
  }
  return {
    name,
    kind,
    type,
    prompt: requireString(obj, "prompt"),
    code: undefined,
    model,
    generator_model: generator,
    votes,
    scale: type === "scale" ? parseScale(obj.scale) : undefined,
    gate,
    examples,
  };
}

/** Reads the ids of the few-shot examples. Examples apply only to LLM judges. */
function parseExamples(value: unknown, kind: "llm" | "code"): string[] {
  if (value === undefined) {
    return [];
  }
  if (kind !== "llm") {
    fail(`judge.json "examples" applies only to kind "llm"`);
  }
  if (!Array.isArray(value)) {
    fail(`judge.json "examples" must be a list of item ids`);
  }
  const ids: string[] = [];
  for (const id of value) {
    if (typeof id !== "string" || id === "") {
      fail(`judge.json "examples" must hold only non-empty item ids`);
    }
    ids.push(id);
  }
  return ids;
}

/**
 * Removes the few-shot examples from the items. The judge sees each example in its
 * prompt, so it would score that item too high. Each example id must match an item.
 */
export function excludeExamples(items: Item[], examples: string[]): Item[] {
  const ids = new Set(items.map((item) => item.id));
  for (const example of examples) {
    if (!ids.has(example)) {
      fail(
        `judge.json lists example "${example}", but items.json has no item with that id`,
      );
    }
  }
  return items.filter((item) => !examples.includes(item.id));
}

/** The labels that an item may carry for this judge. */
export function allowedLabels(spec: Spec): string[] {
  return spec.type === "pairwise" ? ["a", "b", "tie"] : ["pass", "fail"];
}

/** Checks the items file and returns the items. */
export function parseItems(raw: unknown, spec: Spec): Item[] {
  if (!Array.isArray(raw)) {
    fail("the items file must hold a JSON array");
  }
  const labels = allowedLabels(spec);
  const seen = new Set<string>();
  return raw.map((entry: unknown, index: number): Item => {
    const obj = asObject(entry, `item ${index} must be a JSON object`);
    const id = obj.id === undefined ? String(index) : String(obj.id);
    if (seen.has(id)) {
      fail(`duplicate item id "${id}"`);
    }
    seen.add(id);
    const label = obj.label;
    if (
      label !== undefined &&
      (typeof label !== "string" || !labels.includes(label))
    ) {
      fail(`item "${id}": label must be one of ${labels.join(", ")}`);
    }
    return {
      id,
      label: label === undefined ? undefined : String(label),
      fields: obj,
    };
  });
}

/** The placeholder names that a template uses, without repeats. */
export function templateKeys(template: string): string[] {
  return [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1]))];
}

/** Fills the placeholders. Throws when a placeholder has no value. */
export function renderTemplate(
  template: string,
  values: Record<string, unknown>,
): string {
  return template.replace(PLACEHOLDER, (_match: string, key: string) => {
    if (!Object.hasOwn(values, key)) {
      fail(`the template uses {{${key}}}, and the item has no "${key}" field`);
    }
    return stringify(values[key]);
  });
}

function stringify(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  return JSON.stringify(value) ?? "";
}

/**
 * The prompts for one item, in call order. A binary or scale item repeats its prompt once
 * per vote. A pairwise item gets the forward order, then the reverse order. The run and
 * --render both use this function, so the two cannot disagree.
 */
export function promptsFor(judge: Judge, item: Item): string[] {
  const template = judge.template ?? "";
  if (judge.spec.type === "pairwise") {
    const { a, b } = item.fields;
    return [
      renderTemplate(template, { ...item.fields, first: a, second: b }),
      renderTemplate(template, { ...item.fields, first: b, second: a }),
    ];
  }
  const prompt = renderTemplate(template, item.fields);
  return Array.from({ length: judge.spec.votes }, () => prompt);
}

/** Confirms that every item has the fields the judge needs. Runs before any call. */
export function checkItems(judge: Judge, items: Item[]): void {
  if (judge.spec.kind === "code") {
    return;
  }
  const pairwise = judge.spec.type === "pairwise";
  const supplied = new Set(pairwise ? ["first", "second"] : []);
  const keys = templateKeys(judge.template ?? "").filter(
    (key) => !supplied.has(key),
  );
  const needed = pairwise ? ["a", "b", ...keys] : keys;
  for (const item of items) {
    for (const key of needed) {
      if (!Object.hasOwn(item.fields, key)) {
        fail(`item "${item.id}" has no "${key}" field, and the judge needs it`);
      }
    }
  }
}

/** Reads the judge folder. Imports the grader for a code judge. */
export async function loadJudge(dir: string): Promise<Judge> {
  const spec = parseSpec(readJsonOrFail(join(dir, "judge.json"), "judge.json"));
  if (spec.kind === "code") {
    const grade = await importGrader(join(dir, spec.code ?? ""));
    return { dir, spec, template: undefined, grade };
  }
  const template = readFileOrFail(
    join(dir, spec.prompt ?? ""),
    `the prompt file named in judge.json`,
  );
  return { dir, spec, template, grade: undefined };
}

async function importGrader(file: string): Promise<CodeGrader> {
  let loaded: unknown;
  try {
    loaded = await import(pathToFileURL(file).href);
  } catch (error) {
    return fail(`cannot load ${file}: ${errorMessage(error)}`);
  }
  const grade =
    typeof loaded === "object" && loaded !== null && "grade" in loaded
      ? loaded.grade
      : undefined;
  if (typeof grade !== "function") {
    return fail(`${file} must export a function named grade`);
  }
  return grade as CodeGrader;
}

/** Notes about the judge that do not stop the run. */
export function judgeWarnings(spec: Spec): string[] {
  const warnings: string[] = [];
  if (
    spec.generator_model !== undefined &&
    spec.generator_model === spec.model
  ) {
    warnings.push(
      `judge model ${spec.model} is also the generator model. LLM judges favor their own outputs. Use a different judge model when you can.`,
    );
  }
  return warnings;
}

/** Calls per item: a code judge makes none, a pairwise judge makes two. */
export function callsPerItem(spec: Spec): number {
  if (spec.kind === "code") {
    return 0;
  }
  return spec.type === "pairwise" ? 2 : spec.votes;
}

// ---------------------------------------------------------------------------
// Reading replies
// ---------------------------------------------------------------------------

function readTag(reply: string): {
  raw: string | undefined;
  reasoning: string;
} {
  const last = [...reply.matchAll(RESULT_TAG)].at(-1);
  if (last === undefined || last.index === undefined) {
    return { raw: undefined, reasoning: reply.trim().slice(0, REASON_LIMIT) };
  }
  const before = reply.slice(0, last.index).replace(REASONING_TAG, "").trim();
  return {
    raw: last[1].trim().toLowerCase(),
    reasoning: before.slice(0, REASON_LIMIT),
  };
}

function parseReply(
  reply: string,
  accept: (raw: string) => string | undefined,
  expected: string,
): Vote {
  const { raw, reasoning } = readTag(reply);
  if (raw === undefined) {
    return {
      value: undefined,
      error: `the reply has no <result> tag; expected ${expected}`,
      reasoning,
      reply,
    };
  }
  const value = accept(raw);
  if (value === undefined) {
    return {
      value: undefined,
      error: `result "${raw}" is not ${expected}`,
      reasoning,
      reply,
    };
  }
  return { value, error: undefined, reasoning, reply };
}

export function parseBinaryReply(reply: string): Vote {
  return parseReply(
    reply,
    (raw) => (BINARY_VALUES.has(raw) ? raw : undefined),
    "pass, fail, or unknown",
  );
}

export function parseScaleReply(reply: string, scale: Scale): Vote {
  return parseReply(
    reply,
    (raw) => {
      if (!/^\d+$/.test(raw)) {
        return undefined;
      }
      const score = Number(raw);
      return score >= scale.min && score <= scale.max
        ? String(score)
        : undefined;
    },
    `an integer from ${scale.min} to ${scale.max}`,
  );
}

/** Returns "first", "second", or "tie", which name the slot the judge chose. */
export function parsePairwiseReply(reply: string): Vote {
  return parseReply(reply, (raw) => PAIR_SLOTS.get(raw), "A, B, or tie");
}

// ---------------------------------------------------------------------------
// Aggregating votes
// ---------------------------------------------------------------------------

function validValues(votes: Vote[]): string[] {
  return votes.flatMap((vote) =>
    vote.value === undefined ? [] : [vote.value],
  );
}

/** Majority of valid votes. Returns "unknown" when neither pass nor fail has a majority. */
export function aggregateBinary(votes: Vote[]): string {
  const values = validValues(votes);
  if (values.length === 0) {
    return "invalid";
  }
  const count = (wanted: string): number =>
    values.filter((value) => value === wanted).length;
  if (count("pass") * 2 > values.length) {
    return "pass";
  }
  if (count("fail") * 2 > values.length) {
    return "fail";
  }
  return "unknown";
}

/** Lower median of the valid scores. Passes when the median reaches pass_at. */
export function aggregateScale(
  votes: Vote[],
  scale: Scale,
): { score: number | undefined; verdict: string } {
  const scores = validValues(votes)
    .map((value) => Number(value))
    .sort((a, b) => a - b);
  if (scores.length === 0) {
    return { score: undefined, verdict: "invalid" };
  }
  const median = scores[Math.floor((scores.length - 1) / 2)];
  return {
    score: median,
    verdict: median >= scale.pass_at ? "pass" : "fail",
  };
}

function slotWinner(
  value: string,
  firstItem: string,
  secondItem: string,
): string {
  if (value === "first") {
    return firstItem;
  }
  if (value === "second") {
    return secondItem;
  }
  return "tie";
}

/**
 * Combines the two pairwise calls. The forward call showed a first. The reverse call
 * showed b first. When the two calls name different winners, the verdict is a tie.
 */
export function resolvePairwise(
  forward: Vote,
  reverse: Vote,
): { verdict: string; consistent: boolean } {
  if (forward.value === undefined || reverse.value === undefined) {
    return { verdict: "invalid", consistent: false };
  }
  const fromForward = slotWinner(forward.value, "a", "b");
  const fromReverse = slotWinner(reverse.value, "b", "a");
  const consistent = fromForward === fromReverse;
  return { verdict: consistent ? fromForward : "tie", consistent };
}

function isUnanimous(votes: Vote[]): boolean {
  return new Set(validValues(votes)).size === 1;
}

function firstReasoning(votes: Vote[]): string {
  return votes.find((vote) => vote.reasoning !== "")?.reasoning ?? "";
}

function firstError(votes: Vote[]): string {
  return (
    votes.find((vote) => vote.error !== undefined)?.error ?? "no valid result"
  );
}

function invalidVote(message: string): Vote {
  return { value: undefined, error: message, reasoning: "", reply: "" };
}

// ---------------------------------------------------------------------------
// Judging items
// ---------------------------------------------------------------------------

function finish(
  item: Item,
  verdict: string,
  score: number | undefined,
  unanimous: boolean,
  votes: Vote[],
  costUsd: number,
): ItemResult {
  return {
    id: item.id,
    label: item.label,
    verdict,
    score,
    unanimous,
    reasoning: firstReasoning(votes),
    error: verdict === "invalid" ? firstError(votes) : undefined,
    votes,
    cost_usd: costUsd,
  };
}

/** One model call. A failed call becomes an invalid vote, so the other votes still count. */
async function ask(
  deps: Deps,
  model: string,
  prompt: string,
  parse: (reply: string) => Vote,
): Promise<{ vote: Vote; cost: number }> {
  try {
    const reply = await deps.callModel(model, prompt);
    return { vote: parse(reply.text), cost: reply.costUsd };
  } catch (error) {
    return { vote: invalidVote(errorMessage(error)), cost: 0 };
  }
}

async function judgeWithCode(
  grade: CodeGrader | undefined,
  item: Item,
): Promise<ItemResult> {
  if (grade === undefined) {
    return fail("the code judge has no grade function");
  }
  try {
    const result = await grade(item.fields);
    if (result.verdict !== "pass" && result.verdict !== "fail") {
      return finish(
        item,
        "invalid",
        undefined,
        true,
        [
          invalidVote(
            `grade returned verdict ${JSON.stringify(result.verdict)}; expected "pass" or "fail"`,
          ),
        ],
        0,
      );
    }
    return {
      id: item.id,
      label: item.label,
      verdict: result.verdict,
      score: undefined,
      unanimous: true,
      reasoning: (result.reason ?? "").slice(0, REASON_LIMIT),
      error: undefined,
      votes: [],
      cost_usd: 0,
    };
  } catch (error) {
    return finish(
      item,
      "invalid",
      undefined,
      true,
      [invalidVote(errorMessage(error))],
      0,
    );
  }
}

async function judgeOne(
  judge: Judge,
  item: Item,
  deps: Deps,
): Promise<ItemResult> {
  const { spec } = judge;
  const [prompt] = promptsFor(judge, item);
  const scale = spec.scale;
  const parse =
    spec.type === "scale" && scale !== undefined
      ? (reply: string) => parseScaleReply(reply, scale)
      : parseBinaryReply;
  const calls = await Promise.all(
    Array.from({ length: spec.votes }, () =>
      ask(deps, spec.model, prompt, parse),
    ),
  );
  const votes = calls.map((call) => call.vote);
  const cost = calls.reduce((sum, call) => sum + call.cost, 0);
  const unanimous = isUnanimous(votes);
  if (spec.type === "scale" && scale !== undefined) {
    const { score, verdict } = aggregateScale(votes, scale);
    return finish(item, verdict, score, unanimous, votes, cost);
  }
  return finish(
    item,
    aggregateBinary(votes),
    undefined,
    unanimous,
    votes,
    cost,
  );
}

async function judgePair(
  judge: Judge,
  item: Item,
  deps: Deps,
): Promise<ItemResult> {
  const { spec } = judge;
  const [forward, reverse] = promptsFor(judge, item);
  const [callForward, callReverse] = await Promise.all([
    ask(deps, spec.model, forward, parsePairwiseReply),
    ask(deps, spec.model, reverse, parsePairwiseReply),
  ]);
  const votes = [callForward.vote, callReverse.vote];
  const resolved = resolvePairwise(callForward.vote, callReverse.vote);
  return finish(
    item,
    resolved.verdict,
    undefined,
    resolved.consistent,
    votes,
    callForward.cost + callReverse.cost,
  );
}

async function judgeItem(
  judge: Judge,
  item: Item,
  deps: Deps,
): Promise<ItemResult> {
  if (judge.spec.kind === "code") {
    return judgeWithCode(judge.grade, item);
  }
  if (judge.spec.type === "pairwise") {
    return judgePair(judge, item, deps);
  }
  return judgeOne(judge, item, deps);
}

/** Runs fn on each value, with at most `limit` running at once. */
async function mapLimit<T, R>(
  values: T[],
  limit: number,
  fn: (value: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < values.length) {
      const index = next;
      next += 1;
      results[index] = await fn(values[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, values.length) }, worker),
  );
  return results;
}

// ---------------------------------------------------------------------------
// Calibration and the gate
// ---------------------------------------------------------------------------

/** Compares verdicts with labels. Unknown and invalid verdicts are kept out of the rates. */
export function calibrate(
  results: ItemResult[],
  pairwise: boolean,
): Calibration {
  const labeled = results.filter((result) => result.label !== undefined);
  const invalid = labeled.filter(
    (result) => result.verdict === "invalid",
  ).length;
  const scored = labeled.filter((result) => result.verdict !== "invalid");
  const unknown = scored.filter(
    (result) => result.verdict === "unknown",
  ).length;
  if (pairwise) {
    const matches = scored.filter(
      (result) => result.verdict === result.label,
    ).length;
    return {
      labeled: labeled.length,
      invalid,
      unknown,
      decided_pass: 0,
      decided_fail: 0,
      tpr: undefined,
      tnr: undefined,
      agreement: scored.length === 0 ? undefined : matches / scored.length,
    };
  }
  const decided = (result: ItemResult): boolean =>
    result.verdict === "pass" || result.verdict === "fail";
  const positives = scored.filter(
    (result) => result.label === "pass" && decided(result),
  );
  const negatives = scored.filter(
    (result) => result.label === "fail" && decided(result),
  );
  const truePositives = positives.filter(
    (result) => result.verdict === "pass",
  ).length;
  const trueNegatives = negatives.filter(
    (result) => result.verdict === "fail",
  ).length;
  return {
    labeled: labeled.length,
    invalid,
    unknown,
    decided_pass: positives.length,
    decided_fail: negatives.length,
    tpr: positives.length === 0 ? undefined : truePositives / positives.length,
    tnr: negatives.length === 0 ? undefined : trueNegatives / negatives.length,
    agreement: undefined,
  };
}

function fixed(value: number): string {
  return value.toFixed(2);
}

/** Checks the calibration against the gate. A run with no labels has no gate. */
export function checkGate(
  gate: Gate,
  pairwise: boolean,
  calibration: Calibration,
): GateResult {
  if (calibration.labeled === 0) {
    return { applicable: false, passed: true, problems: [] };
  }
  const problems: string[] = [];
  if (calibration.invalid > 0) {
    problems.push(
      `${calibration.invalid} labeled item(s) have no valid verdict`,
    );
  }
  if (pairwise) {
    if (calibration.agreement === undefined) {
      problems.push("no labeled item has a valid verdict");
    } else if (calibration.agreement < gate.min_agreement) {
      problems.push(
        `agreement ${fixed(calibration.agreement)} is below ${gate.min_agreement}`,
      );
    }
  } else {
    if (calibration.tpr === undefined) {
      problems.push("no labeled pass item has a pass or fail verdict");
    } else if (calibration.tpr < gate.min_tpr) {
      problems.push(`TPR ${fixed(calibration.tpr)} is below ${gate.min_tpr}`);
    }
    if (calibration.tnr === undefined) {
      problems.push("no labeled fail item has a pass or fail verdict");
    } else if (calibration.tnr < gate.min_tnr) {
      problems.push(`TNR ${fixed(calibration.tnr)} is below ${gate.min_tnr}`);
    }
  }
  return { applicable: true, passed: problems.length === 0, problems };
}

// ---------------------------------------------------------------------------
// Running and reporting
// ---------------------------------------------------------------------------

function buildReport(
  judge: Judge,
  results: ItemResult[],
  transport: TransportInfo,
): Report {
  const { spec } = judge;
  const pairwise = spec.type === "pairwise";
  const verdicts = new Map<string, number>();
  for (const result of results) {
    verdicts.set(result.verdict, (verdicts.get(result.verdict) ?? 0) + 1);
  }
  const valid = results.filter((result) => result.verdict !== "invalid");
  const calibration = calibrate(results, pairwise);
  let votes = spec.votes;
  if (spec.kind === "code") {
    votes = 0;
  } else if (pairwise) {
    votes = 2;
  }
  return {
    judge: spec.name,
    kind: spec.kind,
    type: spec.type,
    model: spec.model,
    transport: transport.name,
    isolation: transport.isolation,
    model_alias: transport.alias,
    votes,
    run_items: results.length,
    invalid: results.filter((result) => result.verdict === "invalid").length,
    verdicts: Object.fromEntries(verdicts),
    unanimous_rate:
      valid.length === 0
        ? undefined
        : valid.filter((result) => result.unanimous).length / valid.length,
    calibration,
    gate: checkGate(spec.gate, pairwise, calibration),
    cost_usd:
      transport.name === "cli"
        ? results.reduce((sum, result) => sum + result.cost_usd, 0)
        : null,
    examples_excluded: [...spec.examples],
    disagreements: results
      .filter(
        (result) =>
          result.label !== undefined && result.verdict !== result.label,
      )
      .map((result) => ({
        id: result.id,
        label: result.label,
        verdict: result.verdict,
        reasoning: result.reasoning,
        error: result.error,
      })),
    results,
  };
}

/** Runs the judge on every item. Validates the whole input before the first call. */
export async function runJudge(
  judge: Judge,
  items: Item[],
  deps: Deps,
): Promise<Report> {
  checkItems(judge, items);
  const results = await mapLimit(items, CONCURRENCY, (item) =>
    judgeItem(judge, item, deps),
  );
  return buildReport(judge, results, deps.transport ?? CLI_TRANSPORT);
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function calibrationLine(report: Report): string {
  const cal = report.calibration;
  if (report.type === "pairwise") {
    const agreement =
      cal.agreement === undefined ? "n/a" : percent(cal.agreement);
    return `calibration: ${cal.labeled} labeled, agreement ${agreement}, ${cal.invalid} invalid`;
  }
  const tpr = cal.tpr === undefined ? "n/a" : percent(cal.tpr);
  const tnr = cal.tnr === undefined ? "n/a" : percent(cal.tnr);
  return `calibration: ${cal.labeled} labeled (${cal.decided_pass} decided pass, ${cal.decided_fail} decided fail), TPR ${tpr}, TNR ${tnr}, ${cal.unknown} unknown`;
}

/** Names the transport and what isolation it gives. */
function describeTransport(report: Report): string {
  if (report.transport === "cli") {
    return "cli (a separate claude process, no tools, no project MCP servers)";
  }
  if (report.transport === "subagent") {
    return "subagent (a fresh agent per call; isolation by instruction)";
  }
  return "inline (NOT ISOLATED: the current agent judged each prompt in its own context)";
}

/** The text that the runner prints at the end of a run. */
export function formatSummary(report: Report, resultsPath: string): string {
  const lines: string[] = [];
  const shape =
    report.type === undefined ? report.kind : `${report.kind}, ${report.type}`;
  // A code judge makes no model call, so it has no model to name.
  const alias =
    report.model_alias === null ? "" : `, run as ${report.model_alias}`;
  const model = report.kind === "code" ? "" : `, model ${report.model}${alias}`;
  lines.push(`judge ${report.judge} (${shape}${model})`);
  if (report.kind !== "code") {
    lines.push(`transport: ${describeTransport(report)}`);
  }
  const valid = report.run_items - report.invalid;
  lines.push(
    `items: ${report.run_items} run, ${valid} valid, ${report.invalid} invalid`,
  );
  if (report.examples_excluded.length > 0) {
    lines.push(
      `examples: ${report.examples_excluded.join(", ")} are in the prompt, so they were not run or calibrated`,
    );
  }
  const counts = Object.entries(report.verdicts)
    .map(([verdict, count]) => `${verdict} ${count}`)
    .join(", ");
  lines.push(`verdicts: ${counts}`);
  if (report.kind === "llm" && report.unanimous_rate !== undefined) {
    const basis = report.type === "pairwise" ? "both orders" : "votes";
    lines.push(
      `consistent: ${percent(report.unanimous_rate)} of valid items agree across ${basis}`,
    );
  }
  if (report.calibration.labeled > 0) {
    lines.push(calibrationLine(report));
  }
  const notIsolated = report.isolation === "none" ? " (not isolated)" : "";
  if (!report.gate.applicable) {
    lines.push(
      "gate: not applicable. No labels, so the result is UNCALIBRATED.",
    );
  } else if (report.gate.passed) {
    lines.push(`gate: PASS${notIsolated}`);
  } else {
    lines.push(`gate: FAIL (${report.gate.problems.join("; ")})${notIsolated}`);
  }
  lines.push(
    report.cost_usd === null
      ? `cost: not reported by the ${report.transport} transport`
      : `cost: $${report.cost_usd.toFixed(4)}`,
  );
  if (report.disagreements.length > 0) {
    const shown = report.disagreements.slice(0, SHOW_DISAGREEMENTS);
    lines.push(
      `disagreements: ${report.disagreements.length} (showing ${shown.length})`,
    );
    for (const item of shown) {
      const detail =
        item.error === undefined
          ? item.reasoning.slice(0, 160)
          : `error: ${item.error}`;
      lines.push(
        `  - item ${item.id}: label ${item.label}, verdict ${item.verdict}. ${detail}`,
      );
    }
  }
  lines.push(`results: ${resultsPath}`);
  return lines.join("\n");
}

/** 0 when every item is valid and the gate passes or is absent. Otherwise 1. */
export function exitCode(report: Report): number {
  const gateFailed = report.gate.applicable && !report.gate.passed;
  return report.invalid > 0 || gateFailed ? 1 : 0;
}

// ---------------------------------------------------------------------------
// The claude CLI
// ---------------------------------------------------------------------------

/**
 * Arguments for one call: print mode, the pinned model, no built-in tools, no MCP servers
 * from the folder, no skills or slash commands, and JSON output.
 */
export function buildClaudeArgs(model: string, prompt: string): string[] {
  return [
    "-p",
    prompt,
    "--model",
    model,
    "--tools",
    "",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--output-format",
    "json",
    "--no-session-persistence",
  ];
}

/** Reads the text and cost from the JSON envelope that `claude -p` prints. */
export function parseEnvelope(stdout: string): ModelReply {
  let envelope: unknown;
  try {
    envelope = JSON.parse(stdout);
  } catch {
    throw new Error("claude did not print JSON. Check the claude CLI version.");
  }
  const record = (
    typeof envelope === "object" && envelope !== null ? envelope : {}
  ) as Record<string, unknown>;
  if (record.is_error === true) {
    throw new Error(`claude reported an error: ${String(record.result ?? "")}`);
  }
  return {
    text: typeof record.result === "string" ? record.result : "",
    costUsd:
      typeof record.total_cost_usd === "number" ? record.total_cost_usd : 0,
  };
}

function explainCliFailure(result: CommandResult): string {
  if (result.code === "ENOENT") {
    return "claude is not on PATH. Install Claude Code, log in, and run again.";
  }
  return `claude failed: ${result.stderr.trim() || String(result.code)}`;
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * The Agent tool runs a subagent on a short alias, not a version id. The alias comes from the
 * judge's model, so a subagent judges with the model that judge.json names. An --alias that
 * names another family fails, so a result never reports a model that did not judge it.
 */
function subagentAlias(model: string, alias: string | undefined): string {
  const family = /^claude-(sonnet|opus|haiku|fable)-/.exec(model)?.[1];
  if (family === undefined) {
    return fail(
      `judge.json model ${model} has no subagent alias. Use a claude-sonnet, claude-opus, claude-haiku, or claude-fable model.`,
    );
  }
  if (alias !== undefined && alias !== family) {
    return fail(
      `--alias ${alias} does not match judge.json model ${model}. Drop --alias, or change the model.`,
    );
  }
  return family;
}

function parseJsonText(text: string, path: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return fail(`${path} is not valid JSON`);
  }
}

/**
 * Runs a command in a new, empty folder that is removed afterward. The empty folder keeps
 * project files, CLAUDE.md, and project settings out of the call. It resolves with the exit
 * status and never rejects.
 */
export async function runInEmptyFolder(
  file: string,
  args: string[],
): Promise<CommandResult> {
  const cwd = mkdtempSync(join(tmpdir(), "judge-call-"));
  try {
    const { stdout, stderr } = await execFileAsync(file, args, {
      cwd,
      timeout: CALL_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as {
      code?: number | string;
      stdout?: string;
      stderr?: string;
    };
    return {
      code: failure.code ?? "ERROR",
      stdout: failure.stdout ?? "",
      stderr: failure.stderr || errorMessage(error),
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

/** Calls the claude CLI with the given model and returns the reply and its cost. */
export async function claudeCall(
  model: string,
  prompt: string,
): Promise<ModelReply> {
  if (prompt.length > MAX_PROMPT_CHARS) {
    throw new Error(
      `the prompt is ${prompt.length} characters; the limit is ${MAX_PROMPT_CHARS}. Shorten the item.`,
    );
  }
  const result = await runInEmptyFolder(
    "claude",
    buildClaudeArgs(model, prompt),
  );
  if (result.code !== 0) {
    throw new Error(explainCliFailure(result));
  }
  return parseEnvelope(result.stdout);
}

/** Flags that the runner passes to claude. The CLI must list each one in its help. */
const REQUIRED_FLAGS: readonly string[] = [
  "--model",
  "--tools",
  "--strict-mcp-config",
  "--disable-slash-commands",
  "--output-format",
  "--no-session-persistence",
];

/**
 * Checks that the claude CLI can run judge calls here. It stops at the first failed check.
 * The last check makes one small model call, which costs about one cent.
 */
export async function runPreflight(
  run: RunCommand,
  model: string,
): Promise<Preflight> {
  const checks: Check[] = [];
  const record = (name: string, ok: boolean, detail: string): boolean => {
    checks.push({ name, ok, detail });
    return ok;
  };
  const version = await run("claude", ["--version"]);
  if (
    !record(
      "claude on PATH",
      version.code === 0,
      version.code === 0 ? version.stdout.trim() : explainCliFailure(version),
    )
  ) {
    return { cli: false, checks };
  }
  const help = await run("claude", ["--help"]);
  const missing = REQUIRED_FLAGS.filter((flag) => !help.stdout.includes(flag));
  let flagsDetail = `missing ${missing.join(", ")}`;
  if (help.code !== 0) {
    flagsDetail = explainCliFailure(help);
  } else if (missing.length === 0) {
    flagsDetail = "all present";
  }
  if (
    !record(
      "flags in claude --help",
      help.code === 0 && missing.length === 0,
      flagsDetail,
    )
  ) {
    return { cli: false, checks };
  }
  const auth = await run("claude", ["auth", "status"]);
  if (
    !record(
      "signed in (claude auth status)",
      auth.code === 0,
      auth.code === 0 ? "signed in" : explainCliFailure(auth),
    )
  ) {
    return { cli: false, checks };
  }
  const probe = await run("claude", buildClaudeArgs(model, "Reply with OK."));
  let probeOk = false;
  let probeDetail = explainCliFailure(probe);
  if (probe.code === 0) {
    try {
      const reply = parseEnvelope(probe.stdout);
      probeOk = true;
      probeDetail = `one call ok, cost $${reply.costUsd.toFixed(4)}`;
    } catch (error) {
      probeDetail = errorMessage(error);
    }
  }
  record("one call with the runner's flags", probeOk, probeDetail);
  return { cli: checks.every((check) => check.ok), checks };
}

export function formatPreflight(result: Preflight): string {
  const lines = result.checks.map(
    (check) => `${check.ok ? "ok" : "FAIL"} ${check.name}: ${check.detail}`,
  );
  lines.push(
    result.cli
      ? "cli: usable. Run the judge without --render or --collect."
      : "cli: not usable. Use --render with subagents. Use inline only as the last resort.",
  );
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Rendering prompts for subagents or inline judging
// ---------------------------------------------------------------------------

/** The prompt for each model call, with the id of its item. Labels are not included. */
export function renderedPrompts(
  judge: Judge,
  items: Item[],
): { item: string; prompt: string }[] {
  if (judge.spec.kind === "code") {
    return fail(
      "a code judge makes no model calls. Run it without --render or --collect.",
    );
  }
  checkItems(judge, items);
  return items.flatMap((item) =>
    promptsFor(judge, item).map((prompt) => ({ item: item.id, prompt })),
  );
}

/**
 * Writes one prompt file per model call, then a manifest. The prompt files and the manifest
 * hold no labels. Each reply goes in replies/, named after its prompt.
 */
export function writeRender(
  dir: string,
  judge: Judge,
  items: Item[],
  options: {
    transport: "subagent" | "inline";
    alias: string | undefined;
    itemsSha256: string;
  },
): Manifest {
  if (existsSync(join(dir, "manifest.json"))) {
    fail(`${dir} already holds a render. Use a new folder.`);
  }
  const alias =
    options.transport === "subagent"
      ? subagentAlias(judge.spec.model, options.alias)
      : null;
  const prompts = renderedPrompts(judge, items);
  mkdirSync(join(dir, "prompts"), { recursive: true });
  mkdirSync(join(dir, "replies"), { recursive: true });
  const calls: RenderedCall[] = prompts.map((entry, index) => {
    const name = String(index + 1).padStart(4, "0");
    writeFileSync(join(dir, "prompts", `${name}.txt`), entry.prompt);
    return {
      file: `prompts/${name}.txt`,
      reply: `replies/${name}.txt`,
      sha256: sha256(entry.prompt),
      item: entry.item,
    };
  });
  const manifest: Manifest = {
    judge: judge.spec.name,
    transport: options.transport,
    alias,
    model: judge.spec.model,
    items_sha256: options.itemsSha256,
    calls,
  };
  writeFileSync(
    join(dir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return manifest;
}

/** Reads the manifest that --render wrote, and checks its shape. */
export function readManifest(dir: string): Manifest {
  const path = join(dir, "manifest.json");
  const raw = parseJsonText(
    readFileOrFail(path, "the manifest from --render"),
    path,
  );
  const obj = asObject(raw, `${path} must hold a JSON object`);
  if (
    typeof obj.judge !== "string" ||
    (obj.transport !== "subagent" && obj.transport !== "inline") ||
    typeof obj.items_sha256 !== "string" ||
    !Array.isArray(obj.calls)
  ) {
    fail(`${path} is not a manifest from --render. Render again.`);
  }
  return obj as unknown as Manifest;
}

/** The transport that a collected run reports. */
export function transportFor(manifest: Manifest): TransportInfo {
  return {
    name: manifest.transport,
    isolation: manifest.transport === "inline" ? "none" : "fresh-agent",
    alias: manifest.alias,
  };
}

/**
 * Throws when the judge, the items, or the prompts changed since the render. An old render
 * must not score or list new text.
 */
function checkRender(
  manifest: Manifest,
  judge: Judge,
  items: Item[],
  itemsSha256: string,
): void {
  if (
    manifest.judge !== judge.spec.name ||
    manifest.items_sha256 !== itemsSha256
  ) {
    fail("the judge or the items changed since --render. Render again.");
  }
  const expected = renderedPrompts(judge, items);
  const unchanged =
    expected.length === manifest.calls.length &&
    expected.every((entry, index) => {
      const call = manifest.calls[index];
      return call.item === entry.item && call.sha256 === sha256(entry.prompt);
    });
  if (!unchanged) {
    fail("the prompts changed since --render. Render again.");
  }
}

/**
 * Returns a callModel that gives each prompt the next reply file from the render. It fails
 * when the judge, the items, or the prompts changed since the render.
 */
export function replayCalls(
  dir: string,
  manifest: Manifest,
  judge: Judge,
  items: Item[],
  itemsSha256: string,
): CallModel {
  checkRender(manifest, judge, items, itemsSha256);
  const queues = new Map<string, string[]>();
  for (const call of manifest.calls) {
    queues.set(call.sha256, [...(queues.get(call.sha256) ?? []), call.reply]);
  }
  return async (_model: string, prompt: string): Promise<ModelReply> => {
    const reply = queues.get(sha256(prompt))?.shift();
    if (reply === undefined) {
      throw new Error("this prompt was not in the render");
    }
    let text: string;
    try {
      text = readFileSync(join(dir, reply), "utf8");
    } catch {
      throw new Error(`no reply file at ${reply}`);
    }
    if (text.trim() === "") {
      throw new Error(`the reply file ${reply} is empty`);
    }
    return { text, costUsd: 0 };
  };
}

export function formatRender(manifest: Manifest, dir: string): string {
  const items = new Set(manifest.calls.map((call) => call.item)).size;
  const who =
    manifest.transport === "inline"
      ? "inline: the current agent writes each reply file. Read only the prompt file for each call."
      : `subagent: start one fresh agent per prompt file, on the ${manifest.alias} model.`;
  return [
    `render: ${manifest.calls.length} prompt file(s) for ${items} item(s) in ${dir}`,
    who,
    `then: run --pending ${dir} to list the prompts without a reply, then --collect ${dir}`,
  ].join("\n");
}

/** Makes an empty folder in the OS temp folder for --render. */
function newRenderFolder(): string {
  return mkdtempSync(join(tmpdir(), "judge-render-"));
}

/**
 * One line per call that has no complete reply yet: the prompt path, a tab, and the reply
 * path. A reply is complete when its file holds a <result> tag, the same test --collect uses.
 */
export function pendingLines(dir: string, manifest: Manifest): string[] {
  return manifest.calls
    .filter((call) => {
      const path = join(dir, call.reply);
      return (
        !existsSync(path) ||
        readTag(readFileSync(path, "utf8")).raw === undefined
      );
    })
    .map((call) => `${join(dir, call.file)}\t${join(dir, call.reply)}`);
}

// ---------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------

function parseVotes(value: string): number {
  const votes = Number(value);
  if (!Number.isInteger(votes) || votes < 1) {
    fail("--votes must be an integer of at least 1");
  }
  return votes;
}

function parseTransport(value: string | undefined): "subagent" | "inline" {
  if (value === undefined || value === "subagent") {
    return "subagent";
  }
  if (value === "inline") {
    return "inline";
  }
  return fail("--transport must be subagent or inline");
}

export function parseArgs(argv: string[]): CliOptions {
  const positional: string[] = [];
  const given = new Map<string, string>();
  let labeledOnly = false;
  let dryRun = false;
  let preflight = false;
  let renderNew = false;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--labeled-only") {
      labeledOnly = true;
    } else if (token === "--dry-run") {
      dryRun = true;
    } else if (token === "--preflight") {
      preflight = true;
    } else if (
      token === "--render" &&
      (argv[index + 1] === undefined || argv[index + 1].startsWith("--"))
    ) {
      renderNew = true;
    } else if (VALUE_OPTIONS.includes(token)) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) {
        fail(`${token} needs a value`);
      }
      given.set(token, value);
      index += 1;
    } else if (token.startsWith("--")) {
      fail(`unknown option ${token}\n${USAGE}`);
    } else {
      positional.push(token);
    }
  }
  if (positional.length !== 2) {
    fail(USAGE);
  }
  const renderDir = given.get("--render");
  const collectDir = given.get("--collect");
  const pendingDir = given.get("--pending");
  const alias = given.get("--alias");
  const transportValue = given.get("--transport");
  const rendering = renderNew || renderDir !== undefined;
  const modes = [
    preflight && "--preflight",
    dryRun && "--dry-run",
    rendering && "--render",
    collectDir !== undefined && "--collect",
    pendingDir !== undefined && "--pending",
  ].filter(Boolean);
  if (modes.length > 1) {
    fail(
      "choose one of --preflight, --dry-run, --render, --pending, or --collect",
    );
  }
  if (!rendering && (transportValue !== undefined || alias !== undefined)) {
    fail("--transport and --alias apply only to --render");
  }
  const transport = parseTransport(transportValue);
  if (alias !== undefined && !ALIASES.includes(alias)) {
    fail(`--alias must be one of ${ALIASES.join(", ")}`);
  }
  if (transport === "inline" && alias !== undefined) {
    fail("--alias applies only to --transport subagent");
  }
  const votesValue = given.get("--votes");
  return {
    judgeDir: resolve(positional[0]),
    itemsPath: resolve(positional[1]),
    labeledOnly,
    dryRun,
    preflight,
    render: renderDir === undefined ? undefined : resolve(renderDir),
    renderNew,
    collect: collectDir === undefined ? undefined : resolve(collectDir),
    pending: pendingDir === undefined ? undefined : resolve(pendingDir),
    transport,
    alias,
    out: given.get("--out"),
    model: given.get("--model"),
    votes: votesValue === undefined ? undefined : parseVotes(votesValue),
  };
}

function applyOverrides(judge: Judge, options: CliOptions): Judge {
  return {
    ...judge,
    spec: {
      ...judge.spec,
      model: options.model ?? judge.spec.model,
      votes: options.votes ?? judge.spec.votes,
    },
  };
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

/** Writes results.json, prints the summary, and returns the exit status. */
function finishRun(
  report: Report,
  judge: Judge,
  options: CliOptions,
  output: Output,
): number {
  const dir = options.out ?? join(judge.dir, "results", timestamp());
  mkdirSync(dir, { recursive: true });
  const resultsPath = join(dir, "results.json");
  writeFileSync(resultsPath, `${JSON.stringify(report, null, 2)}\n`);
  output.log(formatSummary(report, resultsPath));
  return exitCode(report);
}

export async function main(
  argv: string[],
  deps: MainDeps = {
    callModel: claudeCall,
    runCommand: runInEmptyFolder,
    output: console,
  },
): Promise<number> {
  try {
    const options = parseArgs(argv);
    const judge = applyOverrides(await loadJudge(options.judgeDir), options);
    const itemsText = readFileOrFail(options.itemsPath, "the items file");
    const itemsSha256 = sha256(itemsText);
    let items = parseItems(
      parseJsonText(itemsText, `the items file at ${options.itemsPath}`),
      judge.spec,
    );
    items = excludeExamples(items, judge.spec.examples);
    if (options.labeledOnly) {
      items = items.filter((item) => item.label !== undefined);
    }
    if (items.length === 0) {
      fail(
        options.labeledOnly
          ? "no labeled items to run. Add a label to each item, or run without --labeled-only."
          : "no items to run. Check items.json and the examples list in judge.json.",
      );
    }
    checkItems(judge, items);
    for (const warning of judgeWarnings(judge.spec)) {
      deps.output.error(`warning: ${warning}`);
    }
    if (options.preflight) {
      const result = await runPreflight(deps.runCommand, judge.spec.model);
      deps.output.log(formatPreflight(result));
      return result.cli ? 0 : 1;
    }
    if (options.dryRun) {
      const calls = items.length * callsPerItem(judge.spec);
      deps.output.log(
        `dry run: ${items.length} item(s), ${calls} model call(s). No calls made.`,
      );
      return 0;
    }
    if (options.render !== undefined || options.renderNew) {
      const folder = options.render ?? (deps.newRenderDir ?? newRenderFolder)();
      let manifest: Manifest;
      try {
        manifest = writeRender(folder, judge, items, {
          transport: options.transport,
          alias: options.alias,
          itemsSha256,
        });
      } catch (error) {
        // A folder that the runner made is removed when the render fails. A folder the
        // user named is left as it is.
        if (options.render === undefined) {
          rmSync(folder, { recursive: true, force: true });
        }
        throw error;
      }
      deps.output.log(formatRender(manifest, folder));
      return 0;
    }
    if (options.pending !== undefined) {
      const manifest = readManifest(options.pending);
      checkRender(manifest, judge, items, itemsSha256);
      for (const line of pendingLines(options.pending, manifest)) {
        deps.output.log(line);
      }
      return 0;
    }
    if (options.collect !== undefined) {
      const manifest = readManifest(options.collect);
      const report = await runJudge(judge, items, {
        callModel: replayCalls(
          options.collect,
          manifest,
          judge,
          items,
          itemsSha256,
        ),
        transport: transportFor(manifest),
      });
      return finishRun(report, judge, options, deps.output);
    }
    const preflight = await runPreflight(deps.runCommand, judge.spec.model);
    if (!preflight.cli) {
      deps.output.error(formatPreflight(preflight));
      deps.output.error(
        "run-judge: the claude CLI cannot run judge calls here. Use --render, then subagents. Use inline only as the last resort.",
      );
      return 2;
    }
    const report = await runJudge(judge, items, { callModel: deps.callModel });
    return finishRun(report, judge, options, deps.output);
  } catch (error) {
    if (error instanceof SetupError) {
      console.error(`run-judge: ${error.message}`);
      return 2;
    }
    throw error;
  }
}

/**
 * True when Node started this file. import.meta.url is the real path, but argv[1] keeps
 * any symlink in the path, so resolve the symlink before the comparison. Without this,
 * a run through .claude/skills, which is a symlink, does nothing and exits 0.
 */
function isEntryPoint(): boolean {
  const script = process.argv[1];
  if (script === undefined) {
    return false;
  }
  // Under node --test, argv[1] can be a glob pattern. A path that does not exist is not
  // this file, so the answer is no. It must not throw while the module loads.
  let real: string;
  try {
    real = realpathSync(script);
  } catch {
    return false;
  }
  return import.meta.url === pathToFileURL(real).href;
}

if (isEntryPoint()) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
