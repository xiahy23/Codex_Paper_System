import { NextRequest, NextResponse } from "next/server";
import { collectSeedLiterature } from "@/lib/seed-literature";
import { getResearchConfig } from "@/lib/data";
import type { SeedRelation } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const config = await getResearchConfig();

    const seed = String(body.seed || "").trim();
    if (!seed) {
      return NextResponse.json({ error: "Seed paper is required" }, { status: 400 });
    }

    const relation = normalizeRelation(body.relation);
    const domain = String(body.domain || "VLA模型");
    const maxPapers = clampNumber(body.max_papers, 1, 200, 50);
    const minScore = clampNumber(body.min_score, 0, 10, 1);

    const result = await collectSeedLiterature({
      seed,
      relation,
      domain,
      maxPapers,
      minScore,
      semanticScholarApiKey: config.semantic_scholar_api_key,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Seed collection failed: ${message}` },
      { status: 500 }
    );
  }
}

function normalizeRelation(value: unknown): SeedRelation {
  return value === "citations" || value === "both" ? value : "references";
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}
