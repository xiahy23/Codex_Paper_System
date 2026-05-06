import { NextRequest, NextResponse } from "next/server";
import { getResearchConfig, saveResearchConfig } from "@/lib/data";
import { getApiSettings, saveApiSettings } from "@/lib/ai";
import type { AppSettings } from "@/lib/types";

export async function GET() {
  try {
    const research = await getResearchConfig();
    const apiSettings = await getApiSettings();
    const maskedSemanticScholarKey = maskSecret(research.semantic_scholar_api_key || "");

    const settings: AppSettings = {
      ai: {
        provider: apiSettings.provider || "openai-compatible",
        model: apiSettings.model || "gpt-5.4-mini",
        api_key: apiSettings.api_key || "",
        base_url: apiSettings.base_url || "https://api.openai.com/v1",
        model_reasoning_effort: apiSettings.model_reasoning_effort || "xhigh",
        model_verbosity: apiSettings.model_verbosity || "high",
        disable_response_storage: apiSettings.disable_response_storage ?? true,
        wire_api: apiSettings.wire_api || "responses",
        requires_openai_auth: apiSettings.requires_openai_auth ?? true,
        max_tokens: 4096,
      },
      research: {
        ...research,
        semantic_scholar_api_key: maskedSemanticScholarKey,
      },
      general: {
        language: research.language || "zh",
        daily_paper_count: 10,
        obsidian_sync: !!research.vault_path,
        semantic_scholar_api_key: maskedSemanticScholarKey,
      },
    };

    if (settings.ai.api_key) {
      settings.ai.api_key = maskSecret(settings.ai.api_key);
    }

    return NextResponse.json(settings);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to read settings: ${message}` },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const currentResearch = await getResearchConfig();

    if (body.research) {
      const nextResearch = { ...body.research };
      if (isMaskedSecret(nextResearch.semantic_scholar_api_key)) {
        nextResearch.semantic_scholar_api_key = currentResearch.semantic_scholar_api_key;
      }
      await saveResearchConfig(nextResearch);
    }

    const aiSettings = body.ai;
    if (aiSettings) {
      const current = await getApiSettings();
      const updated = { ...current };

      if (aiSettings.provider) {
        updated.provider = aiSettings.provider;
      }
      if (aiSettings.model) {
        updated.model = aiSettings.model;
      }
      if (aiSettings.api_key && !aiSettings.api_key.includes("...")) {
        updated.api_key = aiSettings.api_key;
      }
      if (aiSettings.base_url) {
        updated.base_url = aiSettings.base_url;
      }
      if (aiSettings.model_reasoning_effort) {
        updated.model_reasoning_effort = aiSettings.model_reasoning_effort;
      }
      if (aiSettings.model_verbosity) {
        updated.model_verbosity = aiSettings.model_verbosity;
      }
      if (typeof aiSettings.disable_response_storage === "boolean") {
        updated.disable_response_storage = aiSettings.disable_response_storage;
      }
      if (aiSettings.wire_api) {
        updated.wire_api = aiSettings.wire_api;
      }
      if (typeof aiSettings.requires_openai_auth === "boolean") {
        updated.requires_openai_auth = aiSettings.requires_openai_auth;
      }

      await saveApiSettings(updated);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to save settings: ${message}` },
      { status: 500 }
    );
  }
}

function maskSecret(value: string): string {
  const key = String(value || "");
  if (!key) return "";
  if (key.length <= 10) return `${key.slice(0, 2)}...${key.slice(-2)}`;
  return `${key.slice(0, 7)}...${key.slice(-4)}`;
}

function isMaskedSecret(value: unknown): boolean {
  return typeof value === "string" && value.includes("...");
}
