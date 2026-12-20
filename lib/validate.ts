export interface NewRequest {
  title: string;
  priority: number;
  skill: string;
  effortPoints: number;
}

const SKILLS = ["api", "ui", "data", "security"];

export function validateNewRequest(body: unknown): {
  value?: NewRequest;
  errors: string[];
} {
  const errors: string[] = [];
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { errors: ["Body must be a JSON object"] };
  }
  const b = body as Record<string, unknown>;

  const title = typeof b.title === "string" ? b.title.trim() : "";
  if (title.length < 3 || title.length > 120)
    errors.push("title must be 3-120 characters");

  if (![1, 2, 3].includes(b.priority as number))
    errors.push("priority must be 1, 2 or 3");

  if (typeof b.skill !== "string" || !SKILLS.includes(b.skill)) {
    errors.push("skill must be one of api, ui, data, security");
  }

  const e = b.effortPoints;
  if (typeof e !== "number" || !Number.isInteger(e) || e < 1 || e > 5) {
    errors.push("effortPoints must be an integer from 1 to 5");
  }

  if (errors.length) return { errors };
  return {
    errors,
    value: {
      title,
      priority: b.priority as number,
      skill: b.skill as string,
      effortPoints: e as number,
    },
  };
}
