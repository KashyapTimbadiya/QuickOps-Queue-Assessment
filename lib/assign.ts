import { Agent, QueueRequest, Reason } from "./types";

export interface Result {
  id: string;
  agentId: string | null;
  reason: Reason | null;
}

export function runAssignment(
  agents: Agent[],
  requests: QueueRequest[],
): Result[] {
  const remaining = new Map<string, number>();
  for (const a of agents) remaining.set(a.id, a.capacityPoints);
  for (const r of requests) {
    if (r.assignedAgentId && remaining.has(r.assignedAgentId)) {
      remaining.set(
        r.assignedAgentId,
        remaining.get(r.assignedAgentId)! - r.effortPoints,
      );
    }
  }

  const pending = requests
    .filter((r) => !r.assignedAgentId)
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
        a.id.localeCompare(b.id),
    );

  const results: Result[] = [];
  for (const r of pending) {
    const skilled = agents.filter((a) => a.skills.includes(r.skill));
    if (skilled.length === 0) {
      results.push({ id: r.id, agentId: null, reason: "no_matching_skill" });
      continue;
    }
    const eligible = skilled.filter(
      (a) => remaining.get(a.id)! >= r.effortPoints,
    );
    if (eligible.length === 0) {
      results.push({ id: r.id, agentId: null, reason: "no_capacity" });
      continue;
    }
    eligible.sort(
      (a, b) =>
        remaining.get(b.id)! -
          r.effortPoints -
          (remaining.get(a.id)! - r.effortPoints) || a.id.localeCompare(b.id),
    );
    const chosen = eligible[0];
    remaining.set(chosen.id, remaining.get(chosen.id)! - r.effortPoints);
    results.push({ id: r.id, agentId: chosen.id, reason: null });
  }
  return results;
}
