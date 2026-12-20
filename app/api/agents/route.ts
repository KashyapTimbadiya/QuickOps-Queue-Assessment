import { NextResponse, connection } from "next/server";
import { getAgents } from "@/lib/db";

export async function GET() {
  await connection();
  try {
    return NextResponse.json(getAgents());
  } catch {
    return NextResponse.json(
      { errors: ["Internal Server error"] },
      { status: 500 },
    );
  }
}
