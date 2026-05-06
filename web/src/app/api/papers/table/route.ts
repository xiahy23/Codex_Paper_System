import { NextResponse } from "next/server";
import { getFeedback, getPaperLibrary, mergeFeedback } from "@/lib/data";
import type { PaperTableRow } from "@/lib/types";

export async function GET() {
  try {
    const library = await getPaperLibrary();
    const feedback = await getFeedback();
    const rows = mergeFeedback(library.papers, feedback)
      .map((paper) => paper as PaperTableRow)
      .sort((a, b) => {
        const byScore = b.scores.recommendation - a.scores.recommendation;
        if (byScore !== 0) return byScore;
        return (b.published_date || "").localeCompare(a.published_date || "");
      });

    return NextResponse.json({ papers: rows, total: rows.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to load table data: ${message}` },
      { status: 500 }
    );
  }
}
