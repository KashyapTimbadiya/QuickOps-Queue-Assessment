export type Skill = "api" | "ui" | "data" | "security";
export type Reason = "no_matching_skill" | "no_capacity";

export interface Agent {
  id: string;
  name: string;
  skills: string[];
  capacityPoints: number;
}

export interface AgentRow {
  id: string;
  name: string;
  skills: string;
  capacityPoints: number;
}


export interface QueueRequest {
  id: string;
  title: string;
  priority: number;
  createdAt: string;
  skill: string;
  effortPoints: number;
  assignedAgentId: string | null;
  unassignedReason: Reason | null;
}
