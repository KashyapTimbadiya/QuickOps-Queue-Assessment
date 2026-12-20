import { describe, expect, it } from "vitest";
import { runAssignment } from "../lib/assign";
import { validateNewRequest } from "../lib/validate";
import { Agent, QueueRequest } from "../lib/types";

const agents: Agent[] = [
  { id: "A1", name: "Anika", skills: ["api", "ui"], capacityPoints: 4 },
  { id: "A2", name: "Dev", skills: ["api", "data"], capacityPoints: 5 },
  { id: "A3", name: "Mira", skills: ["ui", "data"], capacityPoints: 3 },
];

function req(id: string, over: Partial<QueueRequest> = {}): QueueRequest {
  return {
    id,
    title: "Some request",
    priority: 1,
    createdAt: "2026-11-10T09:00:00Z",
    skill: "api",
    effortPoints: 1,
    assignedAgentId: null,
    unassignedReason: null,
    ...over,
  };
}

function apply(list: QueueRequest[], agentList = agents) {
  const results = runAssignment(agentList, list);
  return list.map((r) => {
    const x = results.find((y) => y.id === r.id);
    return x
      ? { ...r, assignedAgentId: x.agentId, unassignedReason: x.reason }
      : r;
  });
}

describe("assignment", () => {
  it("marks no_matching_skill when nobody has the skill", () => {
    const [r] = apply([req("R1", { skill: "security" })]);
    expect(r.assignedAgentId).toBeNull();
    expect(r.unassignedReason).toBe("no_matching_skill");
  });

  it("marks no_capacity when skilled agents are too small", () => {
    const [r] = apply([req("R1", { skill: "ui", effortPoints: 5 })]);
    expect(r.unassignedReason).toBe("no_capacity");
  });

  it("picks the agent with most capacity left after assignment", () => {
    const [r] = apply([req("R1", { skill: "api", effortPoints: 2 })]);
    expect(r.assignedAgentId).toBe("A2");
  });

  it("breaks ties by lowest agent id", () => {
    const equal: Agent[] = [
      { id: "A2", name: "B", skills: ["api"], capacityPoints: 3 },
      { id: "A1", name: "A", skills: ["api"], capacityPoints: 3 },
    ];
    const [r] = apply([req("R1")], equal);
    expect(r.assignedAgentId).toBe("A1");
  });

  it("processes by priority, then createdAt, then id", () => {
    const one: Agent[] = [
      { id: "A1", name: "A", skills: ["api"], capacityPoints: 2 },
    ];
    const list = [
      req("R3", { priority: 2, effortPoints: 2 }),
      req("R2", {
        priority: 1,
        effortPoints: 2,
        createdAt: "2026-11-10T09:05:00Z",
      }),
      req("R1", {
        priority: 1,
        effortPoints: 2,
        createdAt: "2026-11-10T09:05:00Z",
      }),
    ];
    const out = apply(list, one);
    expect(out.find((r) => r.id === "R1")!.assignedAgentId).toBe("A1");
    expect(out.find((r) => r.id === "R2")!.unassignedReason).toBe(
      "no_capacity",
    );
    expect(out.find((r) => r.id === "R3")!.unassignedReason).toBe(
      "no_capacity",
    );
  });

  it("counts existing assignments against capacity and keeps them", () => {
    const one: Agent[] = [
      { id: "A1", name: "A", skills: ["api"], capacityPoints: 3 },
    ];
    const list = [
      req("R1", { effortPoints: 2, assignedAgentId: "A1" }),
      req("R2", { effortPoints: 2 }),
    ];
    const out = apply(list, one);
    expect(out[0].assignedAgentId).toBe("A1");
    expect(out[1].unassignedReason).toBe("no_capacity");
  });

  it("gives the same state when run a second time", () => {
    const list = [
      req("R1", { skill: "api", effortPoints: 3 }),
      req("R2", { skill: "ui", effortPoints: 2, priority: 2 }),
      req("R3", { skill: "security" }),
      req("R4", { skill: "data", effortPoints: 5, priority: 3 }),
    ];
    const first = apply(list);
    const second = apply(first);
    expect(second).toEqual(first);
  });
});

describe("validation", () => {
  const good = {
    title: "Fix thing",
    priority: 1,
    skill: "api",
    effortPoints: 2,
  };

  it("accepts a valid request", () => {
    expect(validateNewRequest(good).value).toEqual(good);
  });

  it("rejects bad input", () => {
    expect(validateNewRequest(null).errors.length).toBe(1);
    expect(validateNewRequest({ ...good, title: "ab" }).errors.length).toBe(1);
    expect(
      validateNewRequest({ ...good, title: "x".repeat(121) }).errors.length,
    ).toBe(1);
    expect(validateNewRequest({ ...good, priority: 4 }).errors.length).toBe(1);
    expect(validateNewRequest({ ...good, skill: "ops" }).errors.length).toBe(1);
    expect(validateNewRequest({ ...good, effortPoints: 6 }).errors.length).toBe(
      1,
    );
    expect(
      validateNewRequest({ ...good, effortPoints: 1.5 }).errors.length,
    ).toBe(1);
    expect(
      validateNewRequest({ ...good, effortPoints: "2" }).errors.length,
    ).toBe(1);
  });
});

describe("edge cases", () => {
  const one: Agent[] = [
    { id: "A1", name: "A", skills: ["api"], capacityPoints: 3 },
  ];

  it("assigns an exact capacity fit", () => {
    const [r] = apply([req("R1", { effortPoints: 3 })], one);
    expect(r.assignedAgentId).toBe("A1");
  });

  it("lets a high priority request take capacity before a lower one", () => {
    const out = apply(
      [
        req("R1", { priority: 3, effortPoints: 3 }),
        req("R2", { priority: 1, effortPoints: 3 }),
      ],
      one,
    );
    expect(out[1].assignedAgentId).toBe("A1");
    expect(out[0].unassignedReason).toBe("no_capacity");
  });

  it("does not evict an existing assignment for a later P1", () => {
    const out = apply(
      [
        req("R1", { priority: 3, effortPoints: 3, assignedAgentId: "A1" }),
        req("R2", { priority: 1, effortPoints: 3 }),
      ],
      one,
    );
    expect(out[0].assignedAgentId).toBe("A1");
    expect(out[1].unassignedReason).toBe("no_capacity");
  });

  it("clears a stale reason once capacity is available on a rerun", () => {
    const list = [req("R1", { effortPoints: 3 }), req("R2", { effortPoints: 1 })];
    const first = apply(list, one);
    expect(first[1].unassignedReason).toBe("no_capacity");
    const bigger: Agent[] = [{ ...one[0], capacityPoints: 5 }];
    const second = apply(first, bigger);
    expect(second[1].assignedAgentId).toBe("A1");
    expect(second[1].unassignedReason).toBeNull();
  });

  it("returns nothing when the queue is empty", () => {
    expect(runAssignment(agents, [])).toEqual([]);
  });
});

describe("validation edge cases", () => {
  const good = { title: "Fix thing", priority: 1, skill: "api", effortPoints: 2 };

  it("trims the title and rejects whitespace-only titles", () => {
    expect(validateNewRequest({ ...good, title: "  Fix thing  " }).value?.title).toBe(
      "Fix thing",
    );
    expect(validateNewRequest({ ...good, title: "     " }).errors.length).toBe(1);
  });

  it("accepts the boundaries", () => {
    expect(validateNewRequest({ ...good, title: "abc" }).value).toBeDefined();
    expect(validateNewRequest({ ...good, title: "x".repeat(120) }).value).toBeDefined();
    expect(validateNewRequest({ ...good, effortPoints: 1 }).value).toBeDefined();
    expect(validateNewRequest({ ...good, effortPoints: 5 }).value).toBeDefined();
    expect(validateNewRequest({ ...good, effortPoints: 0 }).errors.length).toBe(1);
  });

  it("rejects wrong types and missing fields", () => {
    expect(validateNewRequest({ ...good, priority: "1" }).errors.length).toBe(1);
    expect(validateNewRequest({}).errors.length).toBe(4);
    expect(validateNewRequest([good]).errors.length).toBe(1);
    expect(validateNewRequest("x").errors.length).toBe(1);
  });
});

describe("seed data", () => {
  it("produces the expected assignment for the brief's seed", async () => {
    const seed = (await import("../seed.json")).default as {
      agents: Agent[];
      requests: Omit<QueueRequest, "assignedAgentId" | "unassignedReason">[];
    };
    const list: QueueRequest[] = seed.requests.map((r) => ({
      ...r,
      assignedAgentId: null,
      unassignedReason: null,
    }));
    const out = apply(list, seed.agents);
    const by = (id: string) => out.find((r) => r.id === id)!;
    expect(
      Object.fromEntries(out.map((r) => [r.id, r.assignedAgentId])),
    ).toEqual({
      R101: "A2",
      R102: "A1",
      R103: "A3",
      R104: "A2",
      R105: null,
      R106: null,
      R107: "A1",
      R108: null,
      R109: "A2",
    });
    expect(by("R105").unassignedReason).toBe("no_matching_skill");
    expect(by("R106").unassignedReason).toBe("no_capacity");
    expect(by("R108").unassignedReason).toBe("no_capacity");
    expect(apply(out, seed.agents)).toEqual(out);
  });
});
