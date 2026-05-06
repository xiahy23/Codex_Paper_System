import { NextRequest, NextResponse } from "next/server";
import { generateJson } from "@/lib/ai";
import {
  getCachedPapers,
  getFeedback,
  listCachedDates,
  mergeFeedback,
  getResearchConfig,
} from "@/lib/data";
import type { Paper } from "@/lib/types";
import { type Language, prompts } from "@/lib/i18n";

const FILTER_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rankings"],
  properties: {
    rankings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["index", "score"],
        properties: {
          index: { type: "integer" },
          score: { type: "number" },
        },
      },
    },
  },
};

export async function POST(request: NextRequest) {
  try {
    const { date, focus } = await request.json();

    if (!focus || !focus.trim()) {
      return NextResponse.json(
        { error: "Focus keywords required" },
        { status: 400 }
      );
    }

    const cached = await getCachedPapers(date) || await findCachedPapersForDate(date);
    if (!cached) {
      return NextResponse.json(
        { error: "No cached papers for this date. Search first." },
        { status: 404 }
      );
    }

    const config = await getResearchConfig();
    const lang: Language = config.language === "en" ? "en" : "zh";

    const paperList = cached.papers
      .map(
        (p: Paper, i: number) =>
          `[${i}] ${p.title}\n${p.summary}`
      )
      .join("\n\n");

    const result = await generateJson<{
      rankings: { index: number; score: number }[];
    }>(prompts.filter[lang](focus, paperList), {
      schemaName: "paper_relevance_rankings",
      schema: FILTER_SCHEMA,
      maxOutputTokens: 2048,
      fallback: { rankings: [] },
    });

    const sortedPapers = result.rankings
      .filter((r) => Number.isInteger(r.index) && r.index >= 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => cached.papers[r.index])
      .filter(Boolean);

    const rankedIds = new Set(sortedPapers.map((p: Paper) => p.arxiv_id));
    const remaining = cached.papers.filter(
      (p: Paper) => !rankedIds.has(p.arxiv_id)
    );

    const allPapers = [...sortedPapers, ...remaining];

    const feedback = await getFeedback();
    const papersWithFeedback = mergeFeedback(allPapers, feedback);

    return NextResponse.json({
      date: cached.date,
      papers: papersWithFeedback,
      total: papersWithFeedback.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Filter failed: ${message}` },
      { status: 500 }
    );
  }
}

async function findCachedPapersForDate(date: string) {
  const cacheKeys = await listCachedDates();
  for (const key of cacheKeys) {
    if (key === date || key.startsWith(`${date}_`)) {
      const cached = await getCachedPapers(key);
      if (cached) return cached;
    }
  }
  return null;
}
