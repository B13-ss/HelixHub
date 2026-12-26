import { NextResponse } from "next/server";
import { listModels } from "@/lib/server/helix";

export async function GET() {
  const items = listModels();
  return NextResponse.json({ items, count: items.length });
}
