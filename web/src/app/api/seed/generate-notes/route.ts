import { NextRequest, NextResponse } from "next/server";
import { addPapersToLibrary, getResearchConfig, updateLibraryPaper } from "@/lib/data";
import { generateNoteForLibraryPaper } from "@/lib/note-generation";
import { buildStablePaperId, isArxivId } from "@/lib/paper-ids";
import type { PaperTableRow, SeedCandidate, SeedNoteResult } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const config = await getResearchConfig();
    const papers = (body.papers || []) as SeedCandidate[];
    const vault = String(body.vault || config.vault_path || "").trim();
    const papersDir = resolvePapersDir(body.papers_dir, config.papers_dir);

    if (!vault) {
      return NextResponse.json(
        { error: "Obsidian vault path is not configured" },
        { status: 400 }
      );
    }

    const selected = papers.filter((paper) => paper.selected !== false);
    if (selected.length === 0) {
      return NextResponse.json({ error: "No selected papers" }, { status: 400 });
    }

    const generated: SeedNoteResult["generated"] = [];
    const effectiveConfig = {
      ...config,
      vault_path: vault,
      papers_dir: papersDir,
    };

    const rows = selected
      .map(seedCandidateToTableRow)
      .filter((paper): paper is PaperTableRow => Boolean(paper));
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "No selected papers have a stable ID and title" },
        { status: 400 }
      );
    }

    await addPapersToLibrary(rows, "seed");

    for (const paper of rows) {
      const result = await generateNoteForLibraryPaper(paper, effectiveConfig);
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
    } satisfies SeedNoteResult);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Note generation failed: ${message}` },
      { status: 500 }
    );
  }
}

function resolvePapersDir(requestValue: unknown, configValue: unknown): string {
  if (typeof requestValue === "string") return requestValue.trim();
  if (typeof configValue === "string") return configValue.trim();
  return "";
}

function seedCandidateToTableRow(paper: SeedCandidate): PaperTableRow | null {
  const score = Math.min(10, paper.vla_score || 0);
  const paperId = buildStablePaperId({
    arxivId: paper.arxiv_id,
    semanticScholarId: paper.semantic_scholar_id,
    doi: paper.doi,
    title: paper.title,
  });
  if (!paperId || !paper.title) return null;
  const hasArxivId = isArxivId(paper.arxiv_id);

  return {
    arxiv_id: paperId,
    title: paper.title,
    authors: paper.authors || [],
    affiliations: [],
    summary: paper.abstract || "",
    original_abstract: paper.abstract || "",
    published_date: paper.year ? `${paper.year}-01-01` : "",
    categories: paper.venue ? [paper.venue] : [],
    matched_domain: paper.domain || "VLA模型",
    matched_keywords: paper.matched_keywords || [],
    scores: {
      relevance: score,
      recency: 0,
      popularity: 0,
      quality: 0,
      recommendation: score,
    },
    pdf_url: hasArxivId ? `https://arxiv.org/pdf/${paper.arxiv_id}` : "",
    arxiv_url: hasArxivId ? `https://arxiv.org/abs/${paper.arxiv_id}` : paper.url,
    paper_url: paper.url,
    doi: paper.doi,
    semantic_scholar_id: paper.semantic_scholar_id,
    year: paper.year,
    read: false,
    status: paper.status || "to-read",
    citekey: paper.citekey,
    zotero_uri: paper.zotero_uri,
  };
}
