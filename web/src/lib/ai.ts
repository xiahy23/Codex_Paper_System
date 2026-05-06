import OpenAI from "openai";
import type {
  Response,
  ResponseCreateParamsNonStreaming,
  ResponseCreateParamsStreaming,
  ResponseInput,
} from "openai/resources/responses/responses";
import { execFile } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import { promisify } from "util";

const DEFAULT_PROVIDER = "openai-compatible";
const DEFAULT_API_KEY = "";
const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-5.4-mini";
const RIGHTCODE_PROVIDER = "rightcode";
const RIGHTCODE_BASE_URL = "https://right.codes/codex/v1";
const RIGHTCODE_MODEL = "gpt-5.5";
const DEFAULT_TIMEOUT_MS = 300000;
const execFileAsync = promisify(execFile);

export const BEST_AI_MODEL = RIGHTCODE_MODEL;

const SETTINGS_PATH = path.join(process.cwd(), "..", "data", "api_settings.json");
const CODEX_AUTH_PATHS = [
  path.join(process.env.USERPROFILE || "", ".codex", "auth.json"),
  path.join(process.env.HOME || "", ".codex", "auth.json"),
  "C:\\Users\\18256\\.codex\\auth.json",
].filter(Boolean);

type ReasoningEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh";
type TextVerbosity = "low" | "medium" | "high";

export interface ApiSettings {
  provider?: string;
  api_key?: string;
  base_url?: string;
  model?: string;
  model_reasoning_effort?: ReasoningEffort;
  model_verbosity?: TextVerbosity;
  disable_response_storage?: boolean;
  wire_api?: "responses";
  requires_openai_auth?: boolean;
}

interface ResolvedAiSettings {
  provider: string;
  apiKey: string;
  baseURL: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
  verbosity?: TextVerbosity;
  store?: boolean;
  stream: boolean;
  requiresOpenAiAuth: boolean;
  strictCodexWire: boolean;
}

interface GenerateOptions {
  maxOutputTokens?: number;
  temperature?: number;
  instructions?: string;
  timeoutMs?: number;
  maxRetries?: number;
  model?: string;
  background?: boolean;
}

interface GenerateJsonOptions<T> extends GenerateOptions {
  schemaName: string;
  schema: Record<string, unknown>;
  fallback?: T;
}

let _cachedSettings: ApiSettings | null = null;

async function loadApiSettings(): Promise<ApiSettings> {
  try {
    const raw = await fs.readFile(SETTINGS_PATH, "utf-8");
    _cachedSettings = JSON.parse(raw);
    return _cachedSettings!;
  } catch {
    return {};
  }
}

export async function saveApiSettings(settings: ApiSettings) {
  const dir = path.dirname(SETTINGS_PATH);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(SETTINGS_PATH, JSON.stringify(settings, null, 2), "utf-8");
  _cachedSettings = settings;
}

export async function getApiSettings(): Promise<ApiSettings> {
  return loadApiSettings();
}

async function resolveAiSettings(): Promise<ResolvedAiSettings> {
  const settings = await loadApiSettings();
  const rawBaseURL =
    settings.base_url ||
    process.env.OPENAI_BASE_URL ||
    process.env.CODEX_BASE_URL ||
    DEFAULT_BASE_URL;
  const configuredProvider =
    settings.provider ||
    process.env.AI_PROVIDER ||
    DEFAULT_PROVIDER;
  const provider = isRightCodeProvider(configuredProvider, rawBaseURL)
    ? RIGHTCODE_PROVIDER
    : configuredProvider;
  const codexAuthKey = await loadCodexAuthKey();
  const apiKey =
    settings.api_key ||
    process.env.OPENAI_API_KEY ||
    process.env.CODEX_API_KEY ||
    codexAuthKey ||
    DEFAULT_API_KEY;
  const baseURL =
    provider === RIGHTCODE_PROVIDER && rawBaseURL === DEFAULT_BASE_URL
      ? RIGHTCODE_BASE_URL
      : rawBaseURL;
  const model =
    settings.model ||
    process.env.OPENAI_MODEL ||
    process.env.CODEX_MODEL ||
    (provider === RIGHTCODE_PROVIDER ? RIGHTCODE_MODEL : DEFAULT_MODEL);
  const reasoningEffort =
    normalizeReasoningEffort(settings.model_reasoning_effort || process.env.MODEL_REASONING_EFFORT) ||
    (provider === RIGHTCODE_PROVIDER ? "xhigh" : undefined);
  const verbosity =
    normalizeVerbosity(settings.model_verbosity || process.env.MODEL_VERBOSITY) ||
    (provider === RIGHTCODE_PROVIDER ? "high" : undefined);
  const store = settings.disable_response_storage === true
    ? false
    : provider === RIGHTCODE_PROVIDER
      ? false
      : undefined;
  const requiresOpenAiAuth =
    settings.requires_openai_auth ??
    (provider === RIGHTCODE_PROVIDER || baseURL.includes("api.openai.com"));
  const stream = provider === RIGHTCODE_PROVIDER;
  const strictCodexWire = provider === RIGHTCODE_PROVIDER;

  return {
    provider,
    apiKey,
    baseURL: baseURL.replace(/\/$/, ""),
    model,
    reasoningEffort,
    verbosity,
    store,
    stream,
    requiresOpenAiAuth,
    strictCodexWire,
  };
}

export async function createAiClientWithSettings(): Promise<{
  client: OpenAI;
  model: string;
  settings: ResolvedAiSettings;
}> {
  const settings = await resolveAiSettings();
  if (!settings.apiKey && settings.requiresOpenAiAuth) {
    throw new Error(
      `${settings.provider} API key is not configured. Set OPENAI_API_KEY/CODEX_API_KEY or save it in Settings.`
    );
  }

  const client = new OpenAI({
    apiKey: settings.apiKey || "not-needed",
    baseURL: settings.baseURL,
    timeout: DEFAULT_TIMEOUT_MS,
    maxRetries: 2,
  });

  return { client, model: settings.model, settings };
}

async function loadCodexAuthKey(): Promise<string> {
  for (const authPath of CODEX_AUTH_PATHS) {
    try {
      const raw = await fs.readFile(authPath, "utf-8");
      const parsed = JSON.parse(raw) as { OPENAI_API_KEY?: string };
      const key = String(parsed.OPENAI_API_KEY || "").trim();
      if (key) return key;
    } catch {
      // Continue through candidate auth paths.
    }
  }
  return "";
}

export async function generateText(
  prompt: string,
  options: GenerateOptions = {}
): Promise<string> {
  const { client, model, settings } = await createAiClientWithSettings();
  const payload = withResolvedResponseSettings(settings, {
    model: options.model || model,
    input: toResponseInput(prompt),
    instructions: options.instructions,
    max_output_tokens: options.maxOutputTokens ?? 1024,
    temperature: options.temperature,
    background: options.background,
  });

  try {
    const response = await createResponse(client, settings, payload, {
      timeout: options.timeoutMs,
      maxRetries: options.maxRetries,
    });
    return (response.output_text || "").trim();
  } catch (error) {
    if (!shouldUsePowerShellFallback(error, settings)) throw error;
    return createResponseViaPowerShell(settings, payload, options.timeoutMs);
  }
}

export async function generateJson<T>(
  prompt: string,
  options: GenerateJsonOptions<T>
): Promise<T> {
  const { client, model, settings } = await createAiClientWithSettings();
  const payload = withResolvedResponseSettings(settings, {
    model: options.model || model,
    input: toResponseInput(prompt),
    instructions: options.instructions,
    max_output_tokens: options.maxOutputTokens ?? 2048,
    temperature: options.temperature,
    background: options.background,
    text: {
      format: {
        type: "json_schema" as const,
        name: options.schemaName,
        schema: options.schema,
        strict: true,
      },
    },
  });

  let text: string;
  try {
    const response = await createResponse(client, settings, payload, {
      timeout: options.timeoutMs,
      maxRetries: options.maxRetries,
    });
    text = (response.output_text || "").trim();
  } catch (error) {
    if (!shouldUsePowerShellFallback(error, settings)) throw error;
    text = await createResponseViaPowerShell(settings, payload, options.timeoutMs);
  }
  if (!text && options.fallback !== undefined) return options.fallback;
  return parseJsonResponse<T>(text);
}

function shouldUsePowerShellFallback(error: unknown, settings: ResolvedAiSettings): boolean {
  if (process.platform !== "win32") return false;
  if (process.env.AI_DISABLE_POWERSHELL_FALLBACK === "1") return false;
  if (!(error instanceof Error)) return false;
  const details = error as Error & { code?: string; status?: number };
  if (!settings.baseURL.includes("api.openai.com") && settings.provider !== RIGHTCODE_PROVIDER) return false;
  if (details.status) return false;
  return (
    details.code === "ETIMEDOUT" ||
    details.code === "ECONNRESET" ||
    details.code === "ENOTFOUND" ||
    details.message.toLowerCase().includes("timed out")
  );
}

async function createResponseViaPowerShell(
  settings: ResolvedAiSettings,
  payload: ResponseCreateParamsNonStreaming,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<string> {
  const jobDir = path.join(
    path.dirname(SETTINGS_PATH),
    `ai_request_${Date.now()}_${Math.random().toString(36).slice(2)}`
  );
  const payloadPath = path.join(jobDir, "payload.json");
  await fs.mkdir(jobDir, { recursive: true });
  await fs.writeFile(payloadPath, JSON.stringify(payload), "utf-8");

  const script = `
$ErrorActionPreference = 'Stop'
$baseUrl = $env:AI_PS_BASE_URL
$apiKey = $env:AI_PS_API_KEY
$payloadJson = Get-Content -Raw -Encoding UTF8 -LiteralPath $env:AI_PS_PAYLOAD_PATH
$headers = @{
  Authorization = "Bearer $apiKey"
  "Content-Type" = "application/json"
}
try {
  $response = Invoke-RestMethod -Method Post -Uri "$baseUrl/responses" -Headers $headers -Body $payloadJson -TimeoutSec ${Math.max(10, Math.ceil(timeoutMs / 1000))}
  if ($null -ne $response.output_text) {
    [Console]::Out.Write([string]$response.output_text)
  } else {
    $texts = @()
    foreach ($item in @($response.output)) {
      foreach ($content in @($item.content)) {
        if ($null -ne $content.text) { $texts += [string]$content.text }
      }
    }
    [Console]::Out.Write(($texts -join ""))
  }
} catch {
  $status = $null
  if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
  $message = $_.Exception.Message
  if ($status) {
    throw ("PowerShell OpenAI request failed (" + $status + "): " + $message)
  } else {
    throw ("PowerShell OpenAI request failed: " + $message)
  }
}
`;
  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
      {
        timeout: timeoutMs + 15000,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
        env: {
          ...process.env,
          AI_PS_BASE_URL: settings.baseURL.replace(/\/$/, ""),
          AI_PS_API_KEY: settings.apiKey,
          AI_PS_PAYLOAD_PATH: payloadPath,
        },
      }
    );
    return stdout.trim();
  } finally {
    await fs.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function withResolvedResponseSettings(
  settings: ResolvedAiSettings,
  payload: ResponseCreateParamsNonStreaming
): ResponseCreateParamsNonStreaming {
  const textConfig = payload.text || {};
  return {
    ...payload,
    reasoning: settings.reasoningEffort
      ? { effort: settings.reasoningEffort }
      : payload.reasoning,
    store: settings.store ?? payload.store,
    background: settings.strictCodexWire ? undefined : payload.background,
    temperature: settings.strictCodexWire ? undefined : payload.temperature,
    text: settings.strictCodexWire
      ? payload.text
      : settings.verbosity
      ? { ...textConfig, verbosity: settings.verbosity }
      : payload.text,
  };
}

function toResponseInput(prompt: string): ResponseInput {
  return [
    {
      type: "message",
      role: "user",
      content: [
        {
          type: "input_text",
          text: prompt,
        },
      ],
    },
  ];
}

async function createResponse(
  client: OpenAI,
  settings: ResolvedAiSettings,
  payload: ResponseCreateParamsNonStreaming,
  options: { timeout?: number; maxRetries?: number | undefined }
): Promise<Response> {
  if (payload.background) {
    return createBackgroundResponse(client, payload, options);
  }

  if (!settings.stream) {
    return client.responses.create(payload, options);
  }

  const stream = await client.responses.create(
    { ...payload, stream: true } satisfies ResponseCreateParamsStreaming,
    options
  );
  let completed: Response | null = null;
  let outputText = "";

  for await (const event of stream) {
    if (event.type === "response.output_text.delta") {
      outputText += event.delta;
    } else if (event.type === "response.completed") {
      completed = event.response;
    } else if (event.type === "response.failed") {
      throw new Error(formatResponseFailure(event.response));
    } else if (event.type === "response.incomplete") {
      throw new Error(formatResponseFailure(event.response));
    } else if (event.type === "error") {
      throw new Error(`AI stream error${event.code ? ` (${event.code})` : ""}: ${event.message}`);
    }
  }

  if (!completed) {
    throw new Error("AI stream ended before a completed response was received.");
  }

  if (!completed.output_text && outputText) {
    return { ...completed, output_text: outputText };
  }
  return completed;
}

async function createBackgroundResponse(
  client: OpenAI,
  payload: ResponseCreateParamsNonStreaming,
  options: { timeout?: number; maxRetries?: number | undefined }
): Promise<Response> {
  const initial = await client.responses.create(payload, options);
  if (initial.status === "completed") {
    return initial;
  }
  if (initial.status === "failed" || initial.status === "incomplete" || initial.status === "cancelled") {
    throw new Error(formatResponseFailure(initial));
  }

  const deadline = Date.now() + (options.timeout ?? DEFAULT_TIMEOUT_MS);
  let delayMs = 3000;

  while (Date.now() < deadline) {
    await sleep(delayMs);
    const current = await client.responses.retrieve(initial.id, { stream: false }, { timeout: 30000 });
    if (current.status === "completed") {
      return current;
    }
    if (current.status === "failed" || current.status === "incomplete" || current.status === "cancelled") {
      throw new Error(formatResponseFailure(current));
    }
    delayMs = Math.min(10000, Math.round(delayMs * 1.5));
  }

  throw new Error("Background AI response timed out before completion.");
}

function formatResponseFailure(response: Response): string {
  const error = response.error;
  if (error?.message) return `AI response failed: ${error.message}`;
  const reason = response.incomplete_details?.reason;
  if (reason) return `AI response incomplete: ${reason}`;
  return "AI response failed before producing output.";
}

function isRightCodeProvider(provider: string, baseURL: string): boolean {
  return provider.toLowerCase() === RIGHTCODE_PROVIDER || /right\.codes\/codex\/v1\/?$/i.test(baseURL);
}

function normalizeReasoningEffort(value: unknown): ReasoningEffort | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.toLowerCase();
  if (["none", "minimal", "low", "medium", "high", "xhigh"].includes(normalized)) {
    return normalized as ReasoningEffort;
  }
  return undefined;
}

function normalizeVerbosity(value: unknown): TextVerbosity | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.toLowerCase();
  if (["low", "medium", "high"].includes(normalized)) {
    return normalized as TextVerbosity;
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseJsonResponse<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = codeBlockMatch
      ? codeBlockMatch[1].trim()
      : (text.match(/(\{[\s\S]*\}|\[[\s\S]*\])/) || [""])[0];

    if (!candidate) throw new Error("AI response did not contain JSON.");
    return JSON.parse(candidate) as T;
  }
}
