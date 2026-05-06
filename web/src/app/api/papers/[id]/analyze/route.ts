import { NextRequest, NextResponse } from "next/server";
import { BEST_AI_MODEL, generateJson } from "@/lib/ai";
import { getCachedAnalysis, cacheAnalysis, getResearchConfig } from "@/lib/data";
import type { PaperAnalysis } from "@/lib/types";
import { type Language, prompts } from "@/lib/i18n";

const ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["contribution", "innovation", "method", "results"],
  properties: {
    contribution: { type: "string" },
    innovation: { type: "string" },
    method: { type: "string" },
    results: { type: "string" },
  },
};
const AI_ANALYSIS_TIMEOUT_MS = 60000;

export async function GET(
  req: NextRequest,
  ctx: RouteContext<"/api/papers/[id]/analyze">
) {
  const { id } = await ctx.params;
  const arxivId = decodeURIComponent(id);

  try {
    const config = await getResearchConfig();
    const lang: Language = config.language === "en" ? "en" : "zh";
    const cacheId = `${arxivId}_${lang}_openai_v1`;

    const cached = await getCachedAnalysis(cacheId);
    if (cached) {
      return NextResponse.json(cached);
    }

    let title = req.nextUrl.searchParams.get("title") || "";
    let abstract = req.nextUrl.searchParams.get("abstract") || "";

    if (!abstract) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const arxivRes = await fetch(
          `https://export.arxiv.org/api/query?id_list=${arxivId}`
        );
        const xml = await arxivRes.text();

        if (xml.includes("Rate exceeded")) {
          await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
          continue;
        }

        const titleMatch = xml.match(/<title[^>]*>([\s\S]*?)<\/title>/g);
        title = titleMatch && titleMatch.length > 1
          ? titleMatch[1].replace(/<\/?title[^>]*>/g, "").trim()
          : "";

        const summaryMatch = xml.match(/<summary[^>]*>([\s\S]*?)<\/summary>/);
        abstract = summaryMatch ? summaryMatch[1].trim() : "";
        break;
      }
    }

    if (!abstract) {
      return NextResponse.json(
        { error: "Could not fetch paper abstract" },
        { status: 404 }
      );
    }

    try {
      const analysis = await generateJson<PaperAnalysis>(
        prompts.analyze[lang](title, abstract),
        {
          schemaName: "paper_analysis",
          schema: ANALYSIS_SCHEMA,
          maxOutputTokens: 1400,
          timeoutMs: AI_ANALYSIS_TIMEOUT_MS,
          maxRetries: 0,
          model: BEST_AI_MODEL,
        }
      );

      await cacheAnalysis(cacheId, analysis);
      return NextResponse.json(analysis);
    } catch (error) {
      console.warn(
        "AI analysis failed, returning abstract-based fallback:",
        error instanceof Error ? error.message : error
      );
      return NextResponse.json(createFallbackAnalysis(title, abstract, lang));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Analysis failed: ${message}` },
      { status: 500 }
    );
  }
}

function createFallbackAnalysis(
  title: string,
  abstract: string,
  lang: Language
): PaperAnalysis {
  const sentences = abstract
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
  const first = sentences.slice(0, 2).join(" ") || abstract.slice(0, 500);
  const middle = sentences.slice(2, 5).join(" ") || first;
  const note =
    lang === "zh"
      ? "AI 深度分析请求超时，下面是基于标题和摘要生成的兜底分析。"
      : "The AI deep-analysis request timed out; this is an abstract-based fallback.";

  if (lang === "zh") {
    return {
      contribution: `${note} 论文《${title}》主要围绕摘要中描述的问题展开：${first}`,
      innovation: `从摘要可见，可能的创新点集中在任务设定、模型设计或实验验证方式上。需要阅读全文确认其相对已有 VLA/机器人学习工作的新增量。`,
      method: `方法概要可先从摘要提取：${middle}`,
      results: `摘要未必包含完整实验数字。建议下一步查看论文的 experiments、robot evaluation、ablation 和 limitation 部分。`,
    };
  }

  return {
    contribution: `${note} The paper "${title}" appears to focus on the problem described in the abstract: ${first}`,
    innovation: "From the abstract, the likely novelty is in the task formulation, model design, or evaluation setup. Read the full paper to verify what is new over prior VLA and robot-learning work.",
    method: `Method sketch from the abstract: ${middle}`,
    results: "The abstract may not include complete numbers. Check experiments, robot evaluation, ablations, and limitations in the full paper.",
  };
}
