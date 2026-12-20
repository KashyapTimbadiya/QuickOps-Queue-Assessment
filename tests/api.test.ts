import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Each test gets a fresh SQLite file and a fresh module graph, so the cached
// connection in lib/db.ts never leaks between tests.
let dbFile: string;

async function load() {
  vi.resetModules();
  (globalThis as { db?: { close(): void } }).db?.close();
  delete (globalThis as { db?: unknown }).db;
  const db = await import("../lib/db");
  return db;
}

beforeEach(() => {
  dbFile = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "quickops-")),
    "test.db",
  );
  process.env.QUICKOPS_DB = dbFile;
});

afterEach(() => {
  (globalThis as { db?: { close(): void } }).db?.close();
  delete (globalThis as { db?: unknown }).db;
  delete process.env.QUICKOPS_DB;
  fs.rmSync(path.dirname(dbFile), { recursive: true, force: true });
});

describe("database layer", () => {
  it("seeds agents and requests on first open", async () => {
    const db = await load();
    expect(db.getAgentsList()).toHaveLength(3);
    expect(db.getRequestsList()).toHaveLength(9);
    expect(db.getRequestsList().every((r) => r.assignedAgentId === null)).toBe(
      true,
    );
  });

  it("creates requests with unique, increasing server-side ids", async () => {
    const db = await load();
    const input = { title: "New thing", priority: 2, skill: "api", effortPoints: 1 };
    const a = db.createRequest(input);
    const b = db.createRequest(input);
    expect(a.id).toBe("R110");
    expect(b.id).toBe("R111");
    expect(Number.isNaN(Date.parse(a.createdAt))).toBe(false);
    expect(a.assignedAgentId).toBeNull();
  });

  it("assignAll returns the summary and is safe to repeat", async () => {
    const db = await load();
    const first = db.assignAll();
    expect(first.assignedCount).toBe(6);
    expect(first.unassignedIds.sort()).toEqual(["R105", "R106", "R108"]);
    const snapshot = db.getRequestsList();

    const second = db.assignAll();
    expect(second.assignedCount).toBe(0);
    expect(second.unassignedIds.sort()).toEqual(first.unassignedIds.sort());
    expect(db.getRequestsList()).toEqual(snapshot);
  });

  it("persists across a restart (new connection to the same file)", async () => {
    let db = await load();
    db.assignAll();
    const created = db.createRequest({
      title: "Survives restart",
      priority: 1,
      skill: "ui",
      effortPoints: 1,
    });
    const before = db.getRequestsList();

    db = await load(); // simulates a server restart
    expect(db.getRequestsList()).toEqual(before);
    expect(db.getRequestsList().some((r) => r.id === created.id)).toBe(true);
    expect(db.getAgentsList()).toHaveLength(3); // not re-seeded
  });

  it("reports agent load matching their assignments", async () => {
    const db = await load();
    db.assignAll();
    const a2 = db.getAgents().find((a) => a.id === "A2")!;
    expect(a2.assignedRequestIds.sort()).toEqual(["R101", "R104", "R109"]);
    expect(a2.usedPoints).toBe(5);
    expect(a2.remainingPoints).toBe(0);
  });

  it("assigns a new request on a later run without moving old ones", async () => {
    const db = await load();
    db.assignAll();
    const before = Object.fromEntries(
      db.getRequestsList().map((r) => [r.id, r.assignedAgentId]),
    );
    const r = db.createRequest({
      title: "Another security task",
      priority: 1,
      skill: "security",
      effortPoints: 1,
    });
    const out = db.assignAll();
    expect(out.unassignedIds).toContain(r.id);
    for (const req of db.getRequestsList())
      if (before[req.id]) expect(req.assignedAgentId).toBe(before[req.id]);
  });
});

describe("route handlers", () => {
  const post = (body: string) =>
    new Request("http://x/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });

  it("POST /api/requests: 201 on valid input", async () => {
    await load();
    const { POST } = await import("../app/api/requests/route");
    const res = await POST(
      post(JSON.stringify({ title: "Valid one", priority: 1, skill: "data", effortPoints: 5 })),
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toMatch(/^R\d+$/);
    expect(body.createdAt).toBeTruthy();
  });

  it("POST /api/requests: 400 on malformed JSON and invalid fields", async () => {
    await load();
    const { POST } = await import("../app/api/requests/route");
    const bad = await POST(post("{nope"));
    expect(bad.status).toBe(400);
    expect((await bad.json()).errors[0]).toMatch(/JSON/);

    const invalid = await POST(
      post(JSON.stringify({ title: "x", priority: 9, skill: "ops", effortPoints: 0 })),
    );
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).errors).toHaveLength(4);
  });

  it("invalid input never writes a row", async () => {
    const db = await load();
    const { POST } = await import("../app/api/requests/route");
    await POST(post(JSON.stringify({ title: "ok title", priority: 5, skill: "api", effortPoints: 1 })));
    expect(db.getRequestsList()).toHaveLength(9);
  });

  it("POST /api/assign returns the summary", async () => {
    await load();
    const { POST } = await import("../app/api/assign/route");
    const body = await (await POST()).json();
    expect(body.assignedCount).toBe(6);
    expect(body.unassignedIds).toHaveLength(3);
  });
});
