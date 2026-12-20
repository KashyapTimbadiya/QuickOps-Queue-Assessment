import { NextResponse, connection } from "next/server";
import { createRequest, getRequestsList } from "@/lib/db";
import { validateNewRequest } from "@/lib/validate";

export async function GET() {
  await connection();
  try {
    return NextResponse.json(getRequestsList());
  } catch {
    return NextResponse.json(
      { errors: ["Internal Server error"] },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { errors: ["Body is not valid JSON"] },
      { status: 400 },
    );
  }
  const { value, errors } = validateNewRequest(body);
  if (!value) return NextResponse.json({ errors }, { status: 400 });
  try {
    return NextResponse.json(createRequest(value), { status: 201 });
  } catch {
    return NextResponse.json(
      { errors: ["Internal Server error"] },
      { status: 500 },
    );
  }
}
