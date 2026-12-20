import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSessionRuns } from "../src/index.ts";

const EDGE_CASE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "edge-cases");

test("incomplete receipt with unverifiable producer linkage stays unresolved, never zero", () => {
  const model = readSessionRuns(EDGE_CASE_DIR);
  const session = model.sessions.find(
    (entry) => entry.sessionFile === "incomplete-receipt-mismatched-linkage.jsonl",
  );
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "eeeeeeee-0000-4000-8000-000000000005",
    sessionFile: "incomplete-receipt-mismatched-linkage.jsonl",
    lineage: {
      kind: "fork",
      parentSessionId: "cccccccc-0000-4000-8000-000000000003",
      parentSessionFile: "edge-parent-session.jsonl",
      delegation: null,
      copiedEntryIds: [],
    },
    runIds: ["eeeeeeee-0000-4000-8000-000000000005#run-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from incomplete-receipt-mismatched-linkage.jsonl:
  // producer sessionId ffffffff-...-0099 does not match parent cccccccc-...-0003,
  // so linkage is unverified and lineage.delegation stays null. The uncopied
  // receipt is still "incomplete", and r2 has no assistant usage: usage stays
  // unresolved, never 0.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "eeeeeeee-0000-4000-8000-000000000005#run-1",
    sessionId: "eeeeeeee-0000-4000-8000-000000000005",
    sessionFile: "incomplete-receipt-mismatched-linkage.jsonl",
    lineage: {
      kind: "fork",
      parentRunId: "cccccccc-0000-4000-8000-000000000003#run-1",
    },
    usage: { status: "unresolved", reason: "delegation receipt is incomplete" },
    excludedRollupEntryIds: [],
  });
  assert.equal(Object.hasOwn(run.usage, "tokens"), false);
  assert.equal(Object.hasOwn(run.usage, "modelCalls"), false);
});

test("fork with unavailable parent keeps usage unresolved instead of counting copied entries", () => {
  const model = readSessionRuns(EDGE_CASE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "fork-missing-parent.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "bbbbbbbb-0000-4000-8000-000000000002",
    sessionFile: "fork-missing-parent.jsonl",
    lineage: {
      kind: "fork",
      parentSessionId: null,
      parentSessionFile: "/synthetic/unavailable/parent-session.jsonl",
      delegation: null,
      copiedEntryIds: [],
    },
    runIds: ["bbbbbbbb-0000-4000-8000-000000000002#run-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from fork-missing-parent.jsonl: m2 records
  // 30+5+0+0=35 tokens in 1 model call, but parentSession points outside the
  // fixture directory. Without the parent, copied history cannot be verified,
  // so usage is unresolved rather than 35 or 0.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "bbbbbbbb-0000-4000-8000-000000000002#run-1",
    sessionId: "bbbbbbbb-0000-4000-8000-000000000002",
    sessionFile: "fork-missing-parent.jsonl",
    lineage: { kind: "fork", parentRunId: null },
    usage: {
      status: "unresolved",
      reason: "parent session is unavailable; copied history cannot be verified",
    },
    excludedRollupEntryIds: [],
  });
  assert.equal(Object.hasOwn(run.usage, "tokens"), false);
  assert.equal(Object.hasOwn(run.usage, "modelCalls"), false);
});

test("copied entry with rewritten parentId is still excluded from new usage", () => {
  const model = readSessionRuns(EDGE_CASE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "edge-branched-copy.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "dddddddd-0000-4000-8000-000000000004",
    sessionFile: "edge-branched-copy.jsonl",
    lineage: {
      kind: "fork",
      parentSessionId: "cccccccc-0000-4000-8000-000000000003",
      parentSessionFile: "edge-parent-session.jsonl",
      delegation: null,
      copiedEntryIds: ["e1", "e3", "e4", "e5"],
    },
    runIds: ["dddddddd-0000-4000-8000-000000000004#run-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from edge-branched-copy.jsonl: e3 is copied from
  // edge-parent-session.jsonl with only parentId rewritten (e2 label -> e1).
  // Copied e3 (25) + e5 (36) = 61 tokens are excluded; only new n2 counts:
  // input 12, output 3, cacheRead 1, cacheWrite 0, totalTokens 12+3+1=16,
  // modelCalls 1.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "dddddddd-0000-4000-8000-000000000004#run-1",
    sessionId: "dddddddd-0000-4000-8000-000000000004",
    sessionFile: "edge-branched-copy.jsonl",
    lineage: {
      kind: "fork",
      parentRunId: "cccccccc-0000-4000-8000-000000000003#run-1",
    },
    usage: {
      status: "resolved",
      modelCalls: 1,
      tokens: { input: 12, output: 3, cacheRead: 1, cacheWrite: 0, totalTokens: 16 },
    },
    excludedRollupEntryIds: [],
  });
});
