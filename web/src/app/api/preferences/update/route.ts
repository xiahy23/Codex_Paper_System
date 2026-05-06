import { NextResponse } from "next/server";
import { generateJson } from "@/lib/ai";
import {
  getFeedback,
  getPreferences,
  savePreferences,
  getResearchConfig,
  saveResearchConfig,
} from "@/lib/data";
import type { PreferenceUpdateResult } from "@/lib/types";

interface PreferenceChanges {
  keyword_weights: { key: string; weight: number }[];
  domain_weights: { key: string; weight: number }[];
  category_weights: { key: string; weight: number }[];
  priority_changes: { domain: string; old: number; new: number }[];
  added_keywords: string[];
  removed_keywords: string[];
  summary: string;
}

const PREFERENCE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "keyword_weights",
    "domain_weights",
    "category_weights",
    "priority_changes",
    "added_keywords",
    "removed_keywords",
    "summary",
  ],
  properties: {
    keyword_weights: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "weight"],
        properties: {
          key: { type: "string" },
          weight: { type: "number" },
        },
      },
    },
    domain_weights: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "weight"],
        properties: {
          key: { type: "string" },
          weight: { type: "number" },
        },
      },
    },
    category_weights: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "weight"],
        properties: {
          key: { type: "string" },
          weight: { type: "number" },
        },
      },
    },
    priority_changes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["domain", "old", "new"],
        properties: {
          domain: { type: "string" },
          old: { type: "number" },
          new: { type: "number" },
        },
      },
    },
    added_keywords: {
      type: "array",
      items: { type: "string" },
    },
    removed_keywords: {
      type: "array",
      items: { type: "string" },
    },
    summary: { type: "string" },
  },
};

export async function POST() {
  try {
    const feedback = await getFeedback();
    const currentPrefs = await getPreferences();
    const config = await getResearchConfig();

    if (feedback.feedback.length === 0) {
      return NextResponse.json({
        success: true,
        changes: {
          added_keywords: [],
          removed_keywords: [],
          priority_changes: [],
          summary: "No feedback data to analyze.",
        },
      } satisfies PreferenceUpdateResult);
    }

    const lastUpdate = currentPrefs.last_updated;
    const recentFeedback = lastUpdate
      ? feedback.feedback.filter((f) => f.date >= lastUpdate)
      : feedback.feedback;

    if (recentFeedback.length === 0) {
      return NextResponse.json({
        success: true,
        changes: {
          added_keywords: [],
          removed_keywords: [],
          priority_changes: [],
          summary: "No new feedback since last update.",
        },
      } satisfies PreferenceUpdateResult);
    }

    const prompt = `You are a research interest analyzer for an embodied AI and VLA literature workflow. Based on the user's paper feedback, analyze their preference patterns and suggest conservative updates to their research interest configuration.

## Current Research Domains
${JSON.stringify(config.research_domains, null, 2)}

## Current Preference Weights
${JSON.stringify(currentPrefs, null, 2)}

## Recent Feedback (${recentFeedback.length} papers)
${recentFeedback
  .map(
    (f) =>
      `- [${f.rating.toUpperCase()}] "${f.title}" (domain: ${f.domain}, keywords: ${f.keywords.join(", ")}, categories: ${f.categories.join(", ")})`
  )
  .join("\n")}

## Instructions
Analyze the feedback patterns and output a JSON object with these exact fields:
{
  "keyword_weights": [{ "key": "keyword", "weight": weight_number }],
  "domain_weights": [{ "key": "domain_name", "weight": weight_number }],
  "category_weights": [{ "key": "category", "weight": weight_number }],
  "priority_changes": [{ "domain": "name", "old": current_priority, "new": suggested_priority }],
  "added_keywords": ["new keywords to add to relevant domains"],
  "removed_keywords": ["keywords user consistently dislikes"],
  "summary": "2-3 sentence summary in the user's language (${config.language === "zh" ? "Chinese" : "English"})"
}

Prefer precise robotics, VLA, embodied AI, manipulation, tactile, sim-to-real, imitation learning, and robot foundation model keywords over generic LLM terms. Keep changes conservative.`;

    const changes = await generateJson<PreferenceChanges>(prompt, {
      schemaName: "preference_update",
      schema: PREFERENCE_SCHEMA,
      maxOutputTokens: 2048,
    });

    const newPrefs = { ...currentPrefs };
    newPrefs.keyword_weights = {
      ...newPrefs.keyword_weights,
      ...Object.fromEntries(changes.keyword_weights.map((item) => [item.key, item.weight])),
    };
    newPrefs.domain_weights = {
      ...newPrefs.domain_weights,
      ...Object.fromEntries(changes.domain_weights.map((item) => [item.key, item.weight])),
    };
    newPrefs.category_weights = {
      ...newPrefs.category_weights,
      ...Object.fromEntries(changes.category_weights.map((item) => [item.key, item.weight])),
    };
    newPrefs.last_updated = new Date().toISOString().slice(0, 10);
    newPrefs.update_history.push({
      date: newPrefs.last_updated,
      summary: changes.summary,
      changes: changes as unknown as Record<string, unknown>,
    });

    await savePreferences(newPrefs);

    if (changes.priority_changes?.length > 0) {
      for (const change of changes.priority_changes) {
        const nextPriority = Math.max(1, Math.min(10, Math.round(change.new)));
        if (config.research_domains[change.domain]) {
          config.research_domains[change.domain].priority = nextPriority;
        }
      }
      await saveResearchConfig(config);
    }

    if (changes.added_keywords?.length > 0) {
      const domains = Object.entries(config.research_domains);
      if (domains.length > 0) {
        const topDomain = domains.sort(
          (a, b) => b[1].priority - a[1].priority
        )[0];
        const existing = new Set(topDomain[1].keywords);
        for (const kw of changes.added_keywords) {
          if (!existing.has(kw)) {
            topDomain[1].keywords.push(kw);
          }
        }
        await saveResearchConfig(config);
      }
    }

    return NextResponse.json({
      success: true,
      changes: {
        added_keywords: changes.added_keywords || [],
        removed_keywords: changes.removed_keywords || [],
        priority_changes: changes.priority_changes || [],
        summary: changes.summary || "",
      },
    } satisfies PreferenceUpdateResult);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to update preferences: ${message}` },
      { status: 500 }
    );
  }
}
