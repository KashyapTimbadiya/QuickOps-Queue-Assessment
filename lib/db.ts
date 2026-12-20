import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { Agent, AgentRow, QueueRequest } from "./types";
import { runAssignment } from "./assign";
import { NewRequest } from "./validate";

const globalForDb = globalThis as unknown as { db?: DatabaseSync };

function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

function open(): DatabaseSync {
  const dir = path.join(process.cwd(), "database");
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(
    process.env.QUICKOPS_DB || path.join(dir, "queue.db"),
  );
  db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      skills TEXT NOT NULL,
      capacityPoints INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      priority INTEGER NOT NULL,
      createdAt TEXT NOT NULL,
      skill TEXT NOT NULL,
      effortPoints INTEGER NOT NULL,
      assignedAgentId TEXT,
      unassignedReason TEXT
    );
  `);
  const count = db.prepare("SELECT COUNT(*) AS c FROM agents").get() as {
    c: number;
  };
  if (count.c === 0) {
    const seed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "seed.json"), "utf8"),
    );
    const addAgent = db.prepare("INSERT INTO agents VALUES (?, ?, ?, ?)");
    const addReq = db.prepare(
      "INSERT INTO requests VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)",
    );
    tx(db, () => {
      for (const a of seed.agents)
        addAgent.run(a.id, a.name, JSON.stringify(a.skills), a.capacityPoints);
      for (const r of seed.requests) {
        addReq.run(
          r.id,
          r.title,
          r.priority,
          r.createdAt,
          r.skill,
          r.effortPoints,
        );
      }
    });
  }
  return db;
}

function getDb(): DatabaseSync {
  if (!globalForDb.db) globalForDb.db = open();
  return globalForDb.db;
}

export function getAgentsList(): Agent[] {
  const rows = getDb()
    .prepare("SELECT * FROM agents ORDER BY id")
    .all() as unknown as AgentRow[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    skills: JSON.parse(r.skills),
    capacityPoints: r.capacityPoints,
  }));
}

export function getRequestsList(): QueueRequest[] {
  return getDb()
    .prepare("SELECT * FROM requests ORDER BY priority, createdAt, id")
    .all() as unknown as QueueRequest[];
}

export function getAgents() {
  const reqs = getRequestsList();
  return getAgentsList().map((a) => {
    const mine = reqs.filter((r) => r.assignedAgentId === a.id);
    const used = mine.reduce((n, r) => n + r.effortPoints, 0);
    return {
      ...a,
      assignedRequestIds: mine.map((r) => r.id),
      usedPoints: used,
      remainingPoints: a.capacityPoints - used,
    };
  });
}

export function createRequest(input: NewRequest): QueueRequest {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const id = tx(db, () => {
    const row = db
      .prepare("SELECT MAX(CAST(SUBSTR(id, 2) AS INTEGER)) AS m FROM requests")
      .get() as { m: number | null };
    const next = "R" + ((row.m ?? 100) + 1);
    db.prepare(
      "INSERT INTO requests VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)",
    ).run(
      next,
      input.title,
      input.priority,
      createdAt,
      input.skill,
      input.effortPoints,
    );
    return next;
  });
  return {
    id,
    ...input,
    createdAt,
    assignedAgentId: null,
    unassignedReason: null,
  };
}

export function assignAll() {
  const db = getDb();
  const update = db.prepare(
    "UPDATE requests SET assignedAgentId = ?, unassignedReason = ? WHERE id = ?",
  );
  const results = tx(db, () => {
    const res = runAssignment(getAgentsList(), getRequestsList());
    for (const r of res) update.run(r.agentId, r.reason, r.id);
    return res;
  });
  const unassigned = results.filter((r) => !r.agentId);
  return {
    assignedCount: results.length - unassigned.length,
    unassignedIds: unassigned.map((r) => r.id),
    unassigned: unassigned.map((r) => ({ id: r.id, reason: r.reason })),
  };
}
