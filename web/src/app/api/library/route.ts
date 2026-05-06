import { NextRequest, NextResponse } from "next/server";
import {
  addPapersToLibrary,
  getPaperLibrary,
  removeLibraryPaper,
  updateLibraryPaper,
} from "@/lib/data";
import { buildStablePaperId, isArxivId } from "@/lib/paper-ids";
import type { Paper, PaperTableRow, SeedCandidate } from "@/lib/types";

export async function GET() {
  try {
    const library = await getPaperLibrary();
    return NextResponse.json({
      papers: library.papers,
      total: library.papers.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to load library: ${message}` },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const source = String(body.source || "manual");
    const rawPapers = Array.isArray(body.papers)
      ? body.papers
      : body.paper
        ? [body.paper]
        : [];

    const papers = rawPapers
      .map((paper: Paper | SeedCandidate | PaperTableRow) => normalizeLibraryPaper(paper))
      .filter((paper: PaperTableRow | null): paper is PaperTableRow => Boolean(paper));

    if (papers.length === 0) {
      return NextResponse.json({ error: "No papers to add" }, { status: 400 });
    }

    const library = await addPapersToLibrary(papers, source);
    return NextResponse.json({
      success: true,
      papers: library.papers,
      total: library.papers.length,
      added: papers.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to add papers: ${message}` },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const arxivId = String(body.arxiv_id || "");
    if (!arxivId) {
      return NextResponse.json({ error: "arxiv_id is required" }, { status: 400 });
    }

    const updated = await updateLibraryPaper(arxivId, body.patch || {});
    if (!updated) {
      return NextResponse.json({ error: "Paper not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, paper: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to update paper: ${message}` },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const body = await request.json();
    const arxivId = String(body.arxiv_id || "").trim();
    if (!arxivId) {
      return NextResponse.json({ error: "arxiv_id is required" }, { status: 400 });
    }

    const removed = await removeLibraryPaper(arxivId);
    if (!removed) {
      return NextResponse.json({ error: "Paper not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, removed });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to delete paper: ${message}` },
      { status: 500 }
    );
  }
}

function normalizeLibraryPaper(raw: Paper | SeedCandidate | PaperTableRow): PaperTableRow | null {
  if (!raw) return null;
  if ("scores" in raw) {
    const paper = raw as PaperTableRow;
    const stableId = buildStablePaperId({
      arxivId: paper.arxiv_id,
      semanticScholarId: paper.semantic_scholar_id,
      doi: paper.doi,
      title: paper.title,
    });
    if (!stableId || !paper.title) return null;
    return {
      ...paper,
      arxiv_id: stableId,
      year: paper.year ?? getYear(paper.published_date),
      read: paper.read ?? false,
      status: paper.status || "to-read",
    };
  }

  const candidate = raw as SeedCandidate;
  const arxivId = buildStablePaperId({
    arxivId: candidate.arxiv_id,
    semanticScholarId: candidate.semantic_scholar_id,
    doi: candidate.doi,
    title: candidate.title,
  });
  if (!arxivId || !candidate.title) return null;
  const score = Math.min(10, candidate.vla_score || 0);
  const hasArxivId = isArxivId(candidate.arxiv_id);
  return {
    arxiv_id: arxivId,
    title: candidate.title,
    authors: candidate.authors || [],
    affiliations: [],
    summary: candidate.abstract || candidate.venue || "",
    original_abstract: candidate.abstract || "",
    published_date: candidate.year ? `${candidate.year}-01-01` : "",
    categories: candidate.venue ? [candidate.venue] : [],
    matched_domain: candidate.domain || "VLA模型",
    matched_keywords: candidate.matched_keywords || [],
    scores: {
      relevance: score,
      recency: 0,
      popularity: 0,
      quality: 0,
      recommendation: score,
    },
    pdf_url: hasArxivId
      ? `https://arxiv.org/pdf/${candidate.arxiv_id}`
      : "",
    arxiv_url: hasArxivId
      ? `https://arxiv.org/abs/${candidate.arxiv_id}`
      : candidate.url,
    paper_url: candidate.url,
    doi: candidate.doi,
    semantic_scholar_id: candidate.semantic_scholar_id,
    year: candidate.year,
    read: false,
    status: candidate.status || "to-read",
    citekey: candidate.citekey,
    zotero_uri: candidate.zotero_uri,
  };
}

function getYear(date: string): number | null {
  const match = date?.match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}
