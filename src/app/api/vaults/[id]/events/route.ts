import { NextResponse } from "next/server";
import { listEvents } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { contractIdSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const { id } = await params;
  const parsed = contractIdSchema.safeParse(id);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid contract ID" },
      { status: 400 },
    );
  }

  const events = await listEvents(parsed.data);
  return NextResponse.json(events);
}
