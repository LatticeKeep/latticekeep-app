import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Proposal simulation is disabled — no authentication system is available to authorize this operation",
    },
    { status: 403 },
  );
}
