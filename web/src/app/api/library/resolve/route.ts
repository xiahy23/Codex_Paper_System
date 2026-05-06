import { NextRequest, NextResponse } from "next/server";
import { getResearchConfig } from "@/lib/data";
import { resolveManualPaper } from "@/lib/manual-paper";
import type { ManualPaperInput } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ManualPaperInput;
    const config = await getResearchConfig();
    const result = await resolveManualPaper(body, config);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to resolve paper metadata: ${message}` },
      { status: 400 }
    );
  }
}
