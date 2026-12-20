import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSessionRuns, RECORD_SCHEMA_VERSION } from "../src/index.ts";

const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "lineage");

test("ordinary Pi session: root lineage with its own usage", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "ordinary-session.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "66666666-6666-4666-8666-666666666666",
    sessionFile: "ordinary-session.jsonl",
    lineage: {
      kind: "ordinary",
      parentSessionId: null,
      parentSessionFile: null,
      delegation: null,
      copiedEntryIds: [],
    },
    runIds: ["66666666-6666-4666-8666-666666666666#run-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from ordinary-session.jsonl:
  // o2: input 50, output 12, cacheRead 3, cacheWrite 0, totalTokens 65
  // o4: input 35, output 8, cacheRead 1, cacheWrite 4, totalTokens 48
  // input 50+35=85, output 12+8=20, cacheRead 3+1=4, cacheWrite 0+4=4,
  // totalTokens 65+48=113, modelCalls 2.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "66666666-6666-4666-8666-666666666666#run-1",
    sessionId: "66666666-6666-4666-8666-666666666666",
    sessionFile: "ordinary-session.jsonl",
    lineage: { kind: "ordinary", parentRunId: null },
    usage: {
      status: "resolved",
      modelCalls: 2,
      tokens: { input: 85, output: 20, cacheRead: 4, cacheWrite: 4, totalTokens: 113 },
    },
    excludedRollupEntryIds: [],
  });
  assert.equal(model.schemaVersion, RECORD_SCHEMA_VERSION);
});

test("parent run: own usage excludes the child usage rollup on its tool result", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "parent-session.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "11111111-1111-4111-8111-111111111111",
    sessionFile: "parent-session.jsonl",
    lineage: {
      kind: "ordinary",
      parentSessionId: null,
      parentSessionFile: null,
      delegation: null,
      copiedEntryIds: [],
    },
    runIds: ["11111111-1111-4111-8111-111111111111#run-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from parent-session.jsonl:
  // p2: input 100, output 20, cacheRead 10, cacheWrite 5, totalTokens 135
  // p4: input 150, output 30, cacheRead 20, cacheWrite 0, totalTokens 200
  // input 100+150=250, output 20+30=50, cacheRead 10+20=30, cacheWrite 5+0=5,
  // totalTokens 135+200=335, modelCalls 2.
  // p5's toolResult usage (140/25/5/0, total 170) repeats the child's new usage;
  // it is a rollup, not a parent model call, so it is excluded and listed.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "11111111-1111-4111-8111-111111111111#run-1",
    sessionId: "11111111-1111-4111-8111-111111111111",
    sessionFile: "parent-session.jsonl",
    lineage: { kind: "ordinary", parentRunId: null },
    usage: {
      status: "resolved",
      modelCalls: 2,
      tokens: { input: 250, output: 50, cacheRead: 30, cacheWrite: 5, totalTokens: 335 },
    },
    excludedRollupEntryIds: ["p5"],
  });
});

test("ordinary fork: fork link alone is not delegation and copied parent usage is excluded", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "forked-session.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "33333333-3333-4333-8333-333333333333",
    sessionFile: "forked-session.jsonl",
    lineage: {
      kind: "fork",
      parentSessionId: "11111111-1111-4111-8111-111111111111",
      parentSessionFile: "parent-session.jsonl",
      delegation: null,
      copiedEntryIds: ["p1", "p2", "p3", "p4"],
    },
    runIds: ["33333333-3333-4333-8333-333333333333#run-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from forked-session.jsonl:
  // p1..p4 are copied verbatim from parent-session.jsonl; their p2 (135)
  // and p4 (200) usage is the parent's 335 and contributes no new call here.
  // Only f2 is new: input 40, output 8, cacheRead 2, cacheWrite 0,
  // totalTokens 40+8+2+0=50, modelCalls 1.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "33333333-3333-4333-8333-333333333333#run-1",
    sessionId: "33333333-3333-4333-8333-333333333333",
    sessionFile: "forked-session.jsonl",
    lineage: {
      kind: "fork",
      parentRunId: "11111111-1111-4111-8111-111111111111#run-1",
    },
    usage: {
      status: "resolved",
      modelCalls: 1,
      tokens: { input: 40, output: 8, cacheRead: 2, cacheWrite: 0, totalTokens: 50 },
    },
    excludedRollupEntryIds: [],
  });
});

test("copied history: ancestor entries are not a new model call and add no usage", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "copied-history.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "44444444-4444-4444-8444-444444444444",
    sessionFile: "copied-history.jsonl",
    lineage: {
      kind: "fork",
      parentSessionId: "11111111-1111-4111-8111-111111111111",
      parentSessionFile: "parent-session.jsonl",
      delegation: null,
      copiedEntryIds: ["p1", "p2", "p3", "p4"],
    },
    runIds: ["44444444-4444-4444-8444-444444444444#run-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from copied-history.jsonl:
  // Every entry (p1..p4) is copied from parent-session.jsonl. The copied p2
  // (135) + p4 (200) = 335 tokens were already counted on the parent run, so
  // this session has 0 new model calls and 0 new tokens.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "44444444-4444-4444-8444-444444444444#run-1",
    sessionId: "44444444-4444-4444-8444-444444444444",
    sessionFile: "copied-history.jsonl",
    lineage: {
      kind: "fork",
      parentRunId: "11111111-1111-4111-8111-111111111111#run-1",
    },
    usage: {
      status: "resolved",
      modelCalls: 0,
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 },
    },
    excludedRollupEntryIds: [],
  });
});
