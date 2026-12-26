import { NextResponse } from "next/server";
import { validateProteinSequence } from "@/lib/server/helix";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const sequence = typeof body?.sequence === "string" ? body.sequence : "";
    return NextResponse.json(validateProteinSequence(sequence));
  } catch {
    return NextResponse.json({ detail: "Invalid JSON payload." }, { status: 400 });
  }
}
