import { NextRequest, NextResponse } from "next/server";
import { generateJson, generateText } from "@/lib/ai";
import {
  getCachedPapers,
  cachePapers,
  getFeedback,
  mergeFeedback,
  getResearchConfig,
  saveResearchConfig,
} from "@/lib/data";
import { searchPapers } from "@/lib/python-bridge";
import {
  collectSeedLiterature,
  isSeedQuery,
  resolveSeedIdentifier,
  seedCandidateToPaper,
} from "@/lib/seed-literature";
import path from "path";
import type { Paper } from "@/lib/types";
import { type Language, prompts } from "@/lib/i18n";

const DOMAIN_CONFIG_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["domain_name", "keywords", "arxiv_categories"],
  properties: {
    domain_name: { type: "string" },
    keywords: {
      type: "array",
      items: { type: "string" },
    },
    arxiv_categories: {
      type: "array",
      items: { type: "string" },
    },
  },
};

async function generateSummary(
  paper: Paper,
  lang: Language
): Promise<string> {
  try {
    const text = await generateText(
      prompts.summary[lang](
        paper.title,
        paper.original_abstract || paper.summary
      ),
      { maxOutputTokens: 512 }
    );
    return text.trim();
  } catch (err) {
    console.error(`Summary generation failed for ${paper.arxiv_id}:`, err);
    return "";
  }
}

async function batchGenerateSummaries(
  papers: Paper[],
  lang: Language
): Promise<Paper[]> {
  const CONCURRENCY = 5;
  const results = [...papers];

  for (let i = 0; i < results.length; i += CONCURRENCY) {
    const batch = results.slice(i, i + CONCURRENCY);
    const summaries = await Promise.allSettled(
      batch.map((p) => generateSummary(p, lang))
    );

    summaries.forEach((result, idx) => {
      const paperIdx = i + idx;
      const generatedSummary =
        result.status === "fulfilled" && result.value
          ? result.value
          : "";
      if (generatedSummary) {
        results[paperIdx] = {
          ...results[paperIdx],
          original_abstract: results[paperIdx].summary,
          summary: generatedSummary,
        };
      } else {
        results[paperIdx] = {
          ...results[paperIdx],
          original_abstract: results[paperIdx].summary,
        };
      }
    });
  }

  return results;
}

async function maybeAddResearchDomain(
  focus: string,
  papers: Paper[],
  lang: Language
): Promise<void> {
  try {
    const config = await getResearchConfig();
    const existingDomains = Object.keys(config.research_domains);

    const focusLower = focus.toLowerCase();
    const alreadyExists = existingDomains.some(
      (d) =>
        d.toLowerCase().includes(focusLower) ||
        focusLower.includes(d.toLowerCase())
    );
    if (alreadyExists) return;

    const sampleTitles = papers
      .slice(0, 5)
      .map((p) => p.title)
      .join("\n");

    const domainConfig = await generateJson<{
      domain_name: string;
      keywords: string[];
      arxiv_categories: string[];
    }>(prompts.domain[lang](focus, sampleTitles), {
      schemaName: "research_domain_config",
      schema: DOMAIN_CONFIG_SCHEMA,
      maxOutputTokens: 1024,
    });

    if (!domainConfig.domain_name || !domainConfig.keywords?.length) return;

    config.research_domains[domainConfig.domain_name] = {
      keywords: domainConfig.keywords,
      arxiv_categories: domainConfig.arxiv_categories || [],
      priority: 5,
    };

    await saveResearchConfig(config);
    console.log(`Added new research domain: ${domainConfig.domain_name}`);
  } catch (err) {
    console.warn(
      "Failed to auto-add research domain:",
      err instanceof Error ? err.message : err
    );
  }
}

async function translateFocusToEnglish(
  focus: string,
  lang: Language
): Promise<string> {
  if (/^[\x00-\x7F\s]+$/.test(focus)) return focus;

  try {
    const text = await generateText(prompts.translateFocus[lang](focus), {
      maxOutputTokens: 200,
    });
    return text || focus;
  } catch {
    return focus;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const date =
    searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const focus = searchParams.get("focus") || "";
  const range = searchParams.get("range") || ""; // "week" | "month" | ""

  const seedFocus = focus ? isSeedQuery(focus) : false;
  const days = range === "week" ? 7 : range === "month" ? 30 : focus ? 30 : 1;
  const searchDays = seedFocus ? Math.max(days, 365) : days;

  try {
    const config = await getResearchConfig();
    const lang: Language = config.language === "en" ? "en" : "zh";

    const cacheKey = focus
      ? `${date}_focus_${simpleHash(focus)}_${range || "day"}_${lang}_openai_v2`
      : `${date}_${range || "day"}_${lang}_openai_v2`;

    let cached = await getCachedPapers(cacheKey);
    if (!cached) {
      const configPath = path.join(process.cwd(), "..", "config.yaml");
      const topN = focus ? 20 : 10;

      let papers: Paper[] = [];
      if (focus && seedFocus) {
        try {
          const seedResult = await collectSeedLiterature({
            seed: focus,
            relation: "references",
            domain: "VLA模型",
            maxPapers: Math.max(topN, 30),
            minScore: 1,
            semanticScholarApiKey: config.semantic_scholar_api_key,
          });
          papers = seedResult.papers.map(seedCandidateToPaper);
          console.log(`Seed literature collected: "${focus}" -> ${papers.length} papers`);
        } catch (err) {
          console.warn(
            "Seed literature collection failed, falling back to keyword search:",
            err instanceof Error ? err.message : err
          );
          const seedPaper = await fetchSeedPaperFromArxiv(focus);
          if (seedPaper) papers.push(seedPaper);
        }
      }

      if (papers.length === 0 || (seedFocus && papers.length <= 1)) {
        let searchFocus = focus;
        if (focus) {
          try {
            searchFocus = await translateFocusToEnglish(focus, lang);
            searchFocus = expandKnownSeedAliases(searchFocus);
            console.log(`Focus translated: "${focus}" -> "${searchFocus}"`);
          } catch {
            searchFocus = expandKnownSeedAliases(focus);
          }
        }

        const focusArgs = searchFocus ? ["--focus", searchFocus] : [];
        const fallbackPapers = await searchPapers(date, configPath, topN, focusArgs, searchDays);
        papers = dedupePapers([...papers, ...fallbackPapers]);
      }

      let summarizedPapers = papers.map((p) => ({
        ...p,
        original_abstract: p.summary,
      }));

      try {
        summarizedPapers = await batchGenerateSummaries(papers, lang);

        if (focus && summarizedPapers.length > 0) {
          maybeAddResearchDomain(focus, papers, lang).catch(() => {});
        }
      } catch (err) {
        console.warn("Skipping AI summaries:", err instanceof Error ? err.message : err);
      }

      cached = {
        date,
        papers: summarizedPapers,
        total: summarizedPapers.length,
      };
      await cachePapers(cacheKey, cached);
    }

    const feedback = await getFeedback();
    const papersWithFeedback = mergeFeedback(cached.papers, feedback);

    return NextResponse.json({
      date: cached.date,
      papers: papersWithFeedback,
      total: papersWithFeedback.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to fetch papers: ${message}` },
      { status: 500 }
    );
  }
}

function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function expandKnownSeedAliases(focus: string): string {
  const lower = focus.toLowerCase();
  if (
    lower.includes("pi0.7") ||
    lower.includes("pi 0.7") ||
    lower.includes("pi07") ||
    lower.includes("π0.7") ||
    lower.includes("2604.15483")
  ) {
    return [
      "pi0.7",
      "steerable generalist robotic foundation model",
      "robot foundation model",
      "vision language action",
      "VLA",
      "robot learning",
      "physical intelligence",
    ].join(", ");
  }
  return focus;
}

async function fetchSeedPaperFromArxiv(focus: string): Promise<Paper | null> {
  const resolved = resolveSeedIdentifier(focus);
  if (!resolved.arxivId) return null;

  try {
    const response = await fetch(
      `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(resolved.arxivId)}`
    );
    if (!response.ok) return null;
    const xml = await response.text();
    const entry = (xml.match(/<entry>([\s\S]*?)<\/entry>/) || [])[1];
    if (!entry) return null;

    const title = decodeXml((entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").replace(/\s+/g, " ").trim();
    const summary = decodeXml((entry.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || "").replace(/\s+/g, " ").trim();
    const published = (entry.match(/<published>([\s\S]*?)<\/published>/) || [])[1] || "";
    const authors = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>\s*<\/author>/g))
      .map((match) => decodeXml(match[1].trim()));
    const categories = Array.from(entry.matchAll(/<category[^>]*term="([^"]+)"/g))
      .map((match) => match[1]);

    return {
      arxiv_id: resolved.arxivId,
      title,
      authors,
      affiliations: [],
      summary,
      original_abstract: summary,
      published_date: published,
      categories,
      matched_domain: "VLA模型",
      matched_keywords: ["pi0.7", "robot foundation model", "VLA"],
      scores: {
        relevance: 10,
        recency: 0,
        popularity: 0,
        quality: 0,
        recommendation: 10,
      },
      pdf_url: `https://arxiv.org/pdf/${resolved.arxivId}`,
      arxiv_url: `https://arxiv.org/abs/${resolved.arxivId}`,
    };
  } catch {
    return null;
  }
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function dedupePapers(papers: Paper[]): Paper[] {
  const seen = new Set<string>();
  const result: Paper[] = [];
  for (const paper of papers) {
    const key = paper.arxiv_id || paper.title.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(paper);
  }
  return result;
}
