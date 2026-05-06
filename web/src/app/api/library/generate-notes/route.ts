import { NextRequest, NextResponse } from "next/server";
import {
  getPaperLibrary,
  updateLibraryPaper,
} from "@/lib/data";
import { getResearchConfig } from "@/lib/data";
import { generateNoteForLibraryPaper } from "@/lib/note-generation";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const requestedIds = new Set<string>(body.arxiv_ids || []);
    const library = await getPaperLibrary();
    const config = await getResearchConfig();

    const papers = requestedIds.size > 0
      ? library.papers.filter((paper) => requestedIds.has(paper.arxiv_id))
      : library.papers;

    const generated = [];
    for (const paper of papers) {
      const result = await generateNoteForLibraryPaper(paper, config);
      generated.push(result);
      await updateLibraryPaper(paper.arxiv_id, {
        note_path: result.path,
        note_error: result.error || undefined,
        status: result.error ? paper.status : paper.status || "to-read",
      });
    }

    return NextResponse.json({
      success: generated.every((item) => !item.error),
      generated,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to generate notes: ${message}` },
      { status: 500 }
    );
  }
}
