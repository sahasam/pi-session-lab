import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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

test("delegated child: producer receipt proves delegation and new child usage is counted", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "delegated-child.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "22222222-2222-4222-8222-222222222222",
    sessionFile: "delegated-child.jsonl",
    lineage: {
      kind: "delegated-child",
      parentSessionId: "11111111-1111-4111-8111-111111111111",
      parentSessionFile: "parent-session.jsonl",
      delegation: {
        producerSessionId: "11111111-1111-4111-8111-111111111111",
        producerEntryId: "p4",
        childRunId: "run-child-1",
        receiptStatus: "complete",
      },
      copiedEntryIds: ["p1", "p2", "p3", "p4"],
    },
    runIds: ["run-child-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from delegated-child.jsonl:
  // p1..p4 are copied from parent-session.jsonl, so their p2 (135) and p4
  // (200) usage is not a new model call here.
  // c3: input 80, output 10, cacheRead 5, cacheWrite 0, totalTokens 95
  // c5: input 60, output 15, cacheRead 0, cacheWrite 0, totalTokens 75
  // input 80+60=140, output 10+15=25, cacheRead 5+0=5, cacheWrite 0,
  // totalTokens 95+75=170, modelCalls 2.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "run-child-1",
    sessionId: "22222222-2222-4222-8222-222222222222",
    sessionFile: "delegated-child.jsonl",
    lineage: {
      kind: "delegated-child",
      parentRunId: "11111111-1111-4111-8111-111111111111#run-1",
    },
    usage: {
      status: "resolved",
      modelCalls: 2,
      tokens: { input: 140, output: 25, cacheRead: 5, cacheWrite: 0, totalTokens: 170 },
    },
    excludedRollupEntryIds: [],
  });
});

test("known parent and child token total counts every model call exactly once", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const parent = model.runs.find((entry) => entry.sessionFile === "parent-session.jsonl");
  const child = model.runs.find((entry) => entry.sessionFile === "delegated-child.jsonl");
  assert.ok(parent);
  assert.ok(child);
  if (parent.usage.status !== "resolved" || child.usage.status !== "resolved") {
    assert.fail("expected resolved parent and child usage");
  }
  // Parent own: p2 135 + p4 200 = 335. Child new: c3 95 + c5 75 = 170.
  // 335 + 170 = 505 tokens across 2 + 2 = 4 model calls.
  // The parent's p5 rollup (170) and the child's copied p1..p4 (p2+p4=335)
  // are already represented and must not be added again.
  assert.equal(parent.usage.tokens.totalTokens + child.usage.tokens.totalTokens, 505);
  assert.equal(parent.usage.modelCalls + child.usage.modelCalls, 4);
});

test("incomplete receipt: usage stays explicitly unresolved and is never zero", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "incomplete-receipt.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "55555555-5555-4555-8555-555555555555",
    sessionFile: "incomplete-receipt.jsonl",
    lineage: {
      kind: "delegated-child",
      parentSessionId: "11111111-1111-4111-8111-111111111111",
      parentSessionFile: "parent-session.jsonl",
      delegation: {
        producerSessionId: "11111111-1111-4111-8111-111111111111",
        producerEntryId: "p4",
        childRunId: "run-child-incomplete",
        receiptStatus: "incomplete",
      },
      copiedEntryIds: [],
    },
    runIds: ["run-child-incomplete"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from incomplete-receipt.jsonl: the receipt is incomplete and
  // the child has no recorded assistant usage. That must be unresolved, never 0.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "run-child-incomplete",
    sessionId: "55555555-5555-4555-8555-555555555555",
    sessionFile: "incomplete-receipt.jsonl",
    lineage: {
      kind: "delegated-child",
      parentRunId: "11111111-1111-4111-8111-111111111111#run-1",
    },
    usage: { status: "unresolved", reason: "delegation receipt is incomplete" },
    excludedRollupEntryIds: [],
  });
  assert.equal(Object.hasOwn(run.usage, "tokens"), false);
  assert.equal(Object.hasOwn(run.usage, "modelCalls"), false);
});

test("corpus-wide resolved usage totals 668 tokens across 7 model calls", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  let totalTokens = 0;
  let totalModelCalls = 0;
  const unresolvedSessionFiles: string[] = [];
  for (const run of model.runs) {
    if (run.usage.status === "unresolved") {
      unresolvedSessionFiles.push(run.sessionFile);
      continue;
    }
    totalTokens += run.usage.tokens.totalTokens;
    totalModelCalls += run.usage.modelCalls;
  }
  // Hand-computed from fixtures/lineage:
  // tokens: ordinary 65+48=113, parent 135+200=335, fork 50,
  // copied-history 0, delegated-child 95+75=170, incomplete unresolved.
  // 113+335+50+0+170 = 668 resolved tokens.
  // model calls: ordinary 2, parent 2, fork 1, copied-history 0,
  // delegated-child 2, incomplete unresolved. 2+2+1+0+2 = 7 calls.
  assert.equal(totalTokens, 668);
  assert.equal(totalModelCalls, 7);
  assert.deepEqual(unresolvedSessionFiles, ["incomplete-receipt.jsonl"]);
});

test("fixture corpus covers all five cases in deterministic session/run order", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const sessionFiles = [
    "copied-history.jsonl",
    "delegated-child.jsonl",
    "forked-session.jsonl",
    "incomplete-receipt.jsonl",
    "ordinary-session.jsonl",
    "parent-session.jsonl",
  ];
  assert.deepEqual(
    model.sessions.map((entry) => entry.sessionFile),
    sessionFiles,
  );
  assert.deepEqual(
    model.runs.map((entry) => entry.sessionFile),
    sessionFiles,
  );

  const sessionByFile = new Map(model.sessions.map((entry) => [entry.sessionFile, entry]));
  assert.equal(sessionByFile.get("ordinary-session.jsonl")?.lineage.kind, "ordinary");
  assert.equal(sessionByFile.get("delegated-child.jsonl")?.lineage.kind, "delegated-child");
  assert.equal(sessionByFile.get("forked-session.jsonl")?.lineage.kind, "fork");
  assert.equal(sessionByFile.get("forked-session.jsonl")?.lineage.delegation, null);
  assert.deepEqual(sessionByFile.get("copied-history.jsonl")?.lineage.copiedEntryIds, [
    "p1",
    "p2",
    "p3",
    "p4",
  ]);
  assert.equal(sessionByFile.get("incomplete-receipt.jsonl")?.lineage.delegation?.receiptStatus, "incomplete");

  const copiedRun = model.runs.find((entry) => entry.sessionFile === "copied-history.jsonl");
  assert.ok(copiedRun);
  if (copiedRun.usage.status !== "resolved") assert.fail("expected resolved copied-history usage");
  assert.equal(copiedRun.usage.modelCalls, 0);

  const incompleteRun = model.runs.find((entry) => entry.sessionFile === "incomplete-receipt.jsonl");
  assert.equal(incompleteRun?.usage.status, "unresolved");
});

test("query is a pure reader and does not write into the fixture directory", () => {
  const snapshot = () =>
    new Map(
      readdirSync(FIXTURE_DIR)
        .sort()
        .map((name) => [name, readFileSync(path.join(FIXTURE_DIR, name), "utf8")]),
    );
  const before = snapshot();
  readSessionRuns(FIXTURE_DIR);
  assert.deepEqual(snapshot(), before);
});
