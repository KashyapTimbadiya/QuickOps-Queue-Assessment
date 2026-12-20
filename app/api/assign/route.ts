import { NextResponse } from "next/server";
import { assignAll } from "@/lib/db";

export function POST() {
  try {
    return NextResponse.json(assignAll());
  } catch {
    return NextResponse.json({ errors: ["Internal Server error"] }, { status: 500 });
  }
}
