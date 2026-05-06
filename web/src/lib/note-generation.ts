import { execFile } from "child_process";
import { promises as fs } from "fs";
import { promisify } from "util";
import path from "path";
import { BEST_AI_MODEL, generateJson, generateText, parseJsonResponse } from "./ai";
import { isArxivId } from "./paper-ids";
import type { PaperTableRow, ResearchConfig } from "./types";

const execFileAsync = promisify(execFile);
const PROJECT_ROOT = path.join(process.cwd(), "..");
const DATA_DIR = path.join(PROJECT_ROOT, "data");
const GENERATE_NOTE_SCRIPT = path.join(
  PROJECT_ROOT,
  "paper-analyze",
  "scripts",
  "generate_note.py"
);
const EXTRACT_PDF_TEXT_SCRIPT = path.join(
  PROJECT_ROOT,
  "paper-analyze",
  "scripts",
  "extract_pdf_text.py"
);
const MAX_PDF_CONTEXT_CHARS = 9000;
const FALLBACK_PDF_CONTEXT_CHARS = 5000;
const NOTE_AI_TIMEOUT_MS = 60000;

export interface NoteGenerationResult {
  title: string;
  arxiv_id: string;
  path?: string;
  error?: string;
}

interface CompactNoteDraft {
  background: string;
  problem_definition: string;
  method: string;
  deliverables: string;
}

interface DraftGenerationOutcome {
  draft: CompactNoteDraft;
  error?: string;
}

interface PdfTextContext {
  text: string;
  chars?: number;
  pageCount?: number | null;
  cached?: boolean;
  pdfUrl?: string;
  textPath?: string;
  error?: string;
}

export async function generateNoteForLibraryPaper(
  paper: PaperTableRow,
  config: ResearchConfig
): Promise<NoteGenerationResult> {
  const paperId = String(paper.arxiv_id || "").trim();
  if (!paperId) {
    return {
      title: paper.title,
      arxiv_id: paperId,
      error: "Skipped: no stable paper ID.",
    };
  }

  if (!String(config.vault_path || "").trim()) {
    return {
      title: paper.title,
      arxiv_id: paperId,
      error: "Skipped: Obsidian vault path is not configured.",
    };
  }

  const language = config.language === "en" ? "en" : "zh";
  const pdfContext = await extractPdfTextForPaper(paper);
  const draftOutcome = await generateCompactNoteDraft(paper, language, pdfContext);
  const draft = draftOutcome.draft;

  const noteInput = {
    vault: config.vault_path,
    papers_dir: resolvePapersDir(config),
    paper_id: paperId,
    title: paper.title,
    authors: (paper.authors || []).join(", ") || "Unknown",
    domain: paper.matched_domain || "VLA模型",
    language,
    status: paper.status || "to-read",
    citekey: paper.citekey || "",
    zotero_uri: paper.zotero_uri || "",
    venue: paper.categories?.[0] || "",
    year: paper.year || undefined,
    doi: paper.doi || "",
    paper_url: resolvePaperUrl(paper),
    pdf_url: resolveDirectPdfUrl(paper),
    background: draft.background,
    problem_definition: draft.problem_definition,
    method: draft.method,
    deliverables: draft.deliverables,
  };

  let jobDir: string | null = null;

  try {
    const inputFile = await writeNoteInputFile(noteInput);
    jobDir = path.dirname(inputFile);
    const args = [
      GENERATE_NOTE_SCRIPT,
      "--input-json",
      inputFile,
      "--json",
    ];

    const { stdout } = await execFileAsync(resolvePythonCommand(), args, {
      cwd: PROJECT_ROOT,
      timeout: 60000,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      windowsHide: true,
    });
    const notePath = parseGeneratedNotePath(stdout);
    if (!notePath) {
      return {
        title: paper.title,
        arxiv_id: paperId,
        error: "Note script completed but did not return a note path.",
      };
    }
    return {
      title: paper.title,
      arxiv_id: paperId,
      path: notePath,
      error: draftOutcome.error,
    };
  } catch (error) {
    return {
      title: paper.title,
      arxiv_id: paperId,
      error: formatExecError(error),
    };
  } finally {
    if (jobDir) {
      await fs.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

function resolvePapersDir(config: ResearchConfig): string {
  return typeof config.papers_dir === "string" ? config.papers_dir.trim() : "";
}

async function generateCompactNoteDraft(
  paper: PaperTableRow,
  language: "zh" | "en",
  pdfContext: PdfTextContext
): Promise<DraftGenerationOutcome> {
  const prompt = buildCompactNotePrompt(paper, language, {
    ...pdfContext,
    text: buildPdfReadingContext(pdfContext.text).slice(0, FALLBACK_PDF_CONTEXT_CHARS),
  });

  try {
    const draft = await generateJson<CompactNoteDraft>(
      prompt,
      {
        instructions: language === "zh"
          ? "只输出有效 JSON，必须包含 background、problem_definition、method、deliverables 四个键。每个值都用中文 Markdown 分点字符串表示，每条以 '- ' 开头。不要包裹 markdown 代码块，不要添加额外说明。"
          : "Return only valid JSON matching the requested keys. Each value must be a concise Markdown bullet-list string. Do not wrap it in markdown or add extra commentary.",
        maxOutputTokens: 1200,
        timeoutMs: NOTE_AI_TIMEOUT_MS,
        maxRetries: 1,
        model: resolveNoteModel(),
        schemaName: "paper_note_draft",
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            background: { type: "string" },
            problem_definition: { type: "string" },
            method: { type: "string" },
            deliverables: { type: "string" },
          },
          required: ["background", "problem_definition", "method", "deliverables"],
        },
      }
    );
    return { draft };
  } catch (error) {
    const strictMessage = formatUnknownError(error);
    try {
      const looseText = await generateText(prompt, {
        instructions:
          language === "zh"
            ? "只输出一个 JSON 对象，包含 background、problem_definition、method、deliverables 四个键。每个值都写成简短的中文 Markdown 分点字符串，使用 '- ' 开头。不要输出代码块、解释或额外文字。"
            : "Return only one JSON object with keys background, problem_definition, method, deliverables. Each value must be a short Markdown bullet-list string. Do not output code fences, explanation, or extra text.",
        maxOutputTokens: 1200,
        timeoutMs: NOTE_AI_TIMEOUT_MS,
        maxRetries: 1,
        model: resolveNoteModel(),
      });
      return { draft: parseJsonResponse<CompactNoteDraft>(looseText) };
    } catch (looseError) {
      const looseMessage = formatUnknownError(looseError);
      console.warn("AI note draft failed, using fallback draft:", strictMessage, looseMessage);
      return {
        draft: createExtractiveDraft(paper, language, pdfContext),
        error: `AI note draft failed: ${strictMessage || looseMessage}. Generated an extractive PDF-based draft instead.`,
      };
    }
  }
}

function buildCompactNotePrompt(
  paper: PaperTableRow,
  language: "zh" | "en",
  pdfContext: PdfTextContext
): string {
  const abstract = (paper.original_abstract || paper.summary || "").slice(0, 900);
  const keywords = (paper.matched_keywords?.join(", ") || "").slice(0, 220);
  const authors = paper.authors?.slice(0, 3).join(", ") || "Unknown";
  const venue = paper.categories?.slice(0, 1).join(", ") || "";
  const pdfReadingContext = buildPdfReadingContext(pdfContext.text);
  const pdfStatus = pdfReadingContext
    ? `success, ${pdfContext.chars ?? pdfContext.text.length} extracted characters${pdfContext.cached ? ", cached" : ""}`
    : `failed: ${pdfContext.error || "no extractable PDF text"}`;

  if (language === "zh") {
    return `你是 Codex 论文阅读助手。请根据下面论文元信息，为 Obsidian 笔记生成简约正文首稿，内容要可直接写入笔记。

要求：
- 只输出 JSON，不要 markdown 代码块。
- 必须使用中文输出；除论文术语、模型名、benchmark 名外不要用英文整句。
- 四个字段都要填写；每个字段的值必须是 Markdown 分点字符串，包含 2-4 条 bullet，每条都以 "- " 开头。
- 每条 bullet 尽量短，优先写事实、机制、约束和可复用信息，不要空泛评价。
- 必须优先依据 PDF 正文上下文；摘要只作为辅助。不要只根据摘要推断。
- 不要复述论文标题、作者、链接、citekey；这些已在 YAML frontmatter 中。
- 不要扩写成综述；只写对后续阅读和复用有帮助的信息。
- 如果 PDF 正文没有说明某项交付物、代码或实验细节，要明确写“正文未说明”，不要编造。
- “严格定义”要尽量写清输入、输出、目标、约束或评价标准。
- “交付功能”要写作者交付的模型、数据、代码、benchmark、系统或能力，以及我可能怎么用。

论文标题: ${paper.title}
作者: ${authors}
年份: ${paper.year || "unknown"}
领域: ${paper.matched_domain || "VLA模型"}
venue: ${venue}
关键词: ${keywords}
摘要: ${abstract}
PDF 状态: ${pdfStatus}
PDF 上下文:
${pdfReadingContext || "[PDF 正文未能自动读取；只能基于摘要生成，并需在正文中说明这一点。]"}

输出 JSON：
{
  "background": "- 背景要点 1\n- 背景要点 2",
  "problem_definition": "- 输入/输出/目标\n- 约束或评价指标",
  "method": "- 架构或核心机制\n- 训练或推理流程",
  "deliverables": "- 交付物或能力\n- 可能的复用方式"
}`;
  }

  return `You are Codex, a paper-reading assistant. Generate a compact first-draft body for an Obsidian paper note from the metadata below.

Requirements:
- Output JSON only, no markdown code block.
- Fill all four fields. Each value should be short and directly useful for note-taking.
- Prioritize the extracted PDF text context. The abstract is only auxiliary; do not rely on the abstract alone.
- Do not repeat title, authors, links, or citekey; those live in YAML frontmatter.
- Do not expand into a survey. Keep only information useful for reading and reuse.
- If the PDF text does not specify deliverables, code, or experiment details, say so explicitly instead of inventing details.
- The strict definition should state inputs, outputs, objective, constraints, or evaluation criteria when possible.
- Delivered functions should cover models, data, code, benchmarks, systems, or capabilities and how I might reuse them.

Title: ${paper.title}
Authors: ${authors}
Year: ${paper.year || "unknown"}
Domain: ${paper.matched_domain || "Embodied AI"}
Venue: ${venue}
Keywords: ${keywords}
Abstract: ${abstract}
PDF status: ${pdfStatus}
PDF context:
${pdfReadingContext || "[PDF text could not be read automatically; generate from the abstract and explicitly mention this limitation.]"}

Output JSON:
{
  "background": "Background: current state and gap",
  "problem_definition": "Strict problem definition",
  "method": "Method used to solve the problem",
  "deliverables": "Delivered functions and possible reuse"
}`;
}

function createExtractiveDraft(
  paper: PaperTableRow,
  language: "zh" | "en",
  pdfContext: PdfTextContext
): CompactNoteDraft {
  const source = (buildPdfReadingContext(pdfContext.text) || paper.original_abstract || paper.summary || "")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = splitSentences(source);
  const background = pickSentences(sentences, [
    "we present",
    "we introduce",
    "foundation model",
    "robotic foundation",
    "out-of-the-box",
    "generalist",
    "具身",
    "机器人",
  ], 3);
  const problem = pickSentences(sentences, [
    "challenge",
    "problem",
    "task",
    "goal",
    "enable",
    "zero-shot",
    "cross-embodiment",
    "language instructions",
    "任务",
    "目标",
  ], 3);
  const method = pickSentences(sentences, [
    "method",
    "approach",
    "main idea",
    "conditioning",
    "prompt",
    "training",
    "architecture",
    "model",
    "方法",
    "训练",
  ], 3);
  const deliverables = pickSentences(sentences, [
    "experiments",
    "evaluate",
    "benchmark",
    "data",
    "dataset",
    "code",
    "model",
    "system",
    "capabilities",
    "robots",
    "实验",
    "评测",
  ], 3);

  const fallback = source
    ? source.slice(0, 600)
    : language === "zh"
      ? "PDF 与摘要内容均缺失，需要阅读全文后补充。"
      : "Both PDF text and abstract are missing; fill this after reading the paper.";

  if (language === "zh") {
    return {
      background: toBulletList(background, `这篇论文属于 ${paper.matched_domain || "具身智能/VLA"} 方向。${fallback}`),
      problem_definition: toBulletList(problem, "正文未能抽取到完整的形式化定义；请阅读全文后补齐输入、输出、任务目标、约束和评价指标。"),
      method: toBulletList(method, "正文未能抽取到完整方法描述；请基于 method/approach/system 部分补充架构、训练流程和推理流程。"),
      deliverables: toBulletList(deliverables, pdfContext.error ? `PDF 读取问题：${pdfContext.error}。` : "正文未明确抽取到交付物；请检查模型、代码、数据集、benchmark、真实机器人系统或可复用模块。"),
    };
  }

  return {
    background: toBulletList(background, `This paper is in ${paper.matched_domain || "embodied AI/VLA"}. ${fallback}`),
    problem_definition: toBulletList(problem, "The extractor did not find a complete formal definition; fill in inputs, outputs, objectives, constraints, and metrics after reading."),
    method: toBulletList(method, "The extractor did not find a complete method description; fill in architecture, training flow, and inference flow from the method sections."),
    deliverables: toBulletList(deliverables, pdfContext.error ? `PDF read issue: ${pdfContext.error}.` : "The extractor did not find explicit deliverables; check for models, code, datasets, benchmarks, robot systems, or reusable modules."),
  };
}

async function extractPdfTextForPaper(paper: PaperTableRow): Promise<PdfTextContext> {
  const pdfUrl = resolveDirectPdfUrl(paper);
  if (!pdfUrl) {
    return { text: "", error: "No direct PDF URL available" };
  }

  const args = [
    EXTRACT_PDF_TEXT_SCRIPT,
    "--paper-id",
    paper.arxiv_id,
    "--pdf-url",
    pdfUrl,
    "--cache-dir",
    DATA_DIR,
  ];

  try {
    const { stdout } = await execFileAsync(resolvePythonCommand(), args, {
      cwd: PROJECT_ROOT,
      timeout: 120000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      windowsHide: true,
    });
    const result = JSON.parse(stdout.trim() || "{}") as {
      success?: boolean;
      cached?: boolean;
      text_path?: string;
      chars?: number;
      page_count?: number | null;
      pdf_url?: string;
      error?: string;
    };

    if (!result.success || !result.text_path) {
      return {
        text: "",
        pdfUrl,
        error: result.error || "PDF text extraction failed",
      };
    }

    const textPath = path.isAbsolute(result.text_path)
      ? result.text_path
      : path.join(PROJECT_ROOT, result.text_path);
    const text = await fs.readFile(textPath, "utf-8");
    return {
      text,
      chars: result.chars ?? text.length,
      pageCount: result.page_count,
      cached: result.cached,
      pdfUrl: result.pdf_url || pdfUrl,
      textPath,
    };
  } catch (error) {
    return {
      text: "",
      pdfUrl,
      error: error instanceof Error ? error.message : "Unknown PDF extraction error",
    };
  }
}

async function writeNoteInputFile(input: Record<string, unknown>): Promise<string> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const jobDir = await fs.mkdtemp(path.join(DATA_DIR, "note_job_"));
  const inputPath = path.join(jobDir, "input.json");
  await fs.writeFile(inputPath, JSON.stringify(input, null, 2), "utf-8");
  return inputPath;
}

function parseGeneratedNotePath(stdout: string): string | undefined {
  const trimmed = stdout.trim();
  if (!trimmed) return undefined;

  try {
    const result = JSON.parse(trimmed) as { note_path?: string; path?: string };
    return result.note_path || result.path;
  } catch {
    const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const result = JSON.parse(jsonMatch[0]) as { note_path?: string; path?: string };
        return result.note_path || result.path;
      } catch {
        // Fall through to the legacy human-readable output parser.
      }
    }
  }

  const match = trimmed.match(/(?:笔记已生成|Note generated):\s*(.+)/);
  return match ? match[1].trim() : undefined;
}

function formatExecError(error: unknown): string {
  if (!(error instanceof Error)) return "Unknown error";
  const details = error as Error & { stderr?: string; stdout?: string; code?: number | string };
  const stderr = String(details.stderr || "").trim();
  const stdout = String(details.stdout || "").trim();

  if (stdout) {
    try {
      const parsed = JSON.parse(stdout) as { error?: string };
      if (parsed.error) return parsed.error;
    } catch {
      // Keep the normal stderr/message path for non-JSON output.
    }
  }

  const message = stderr || stdout || error.message;
  const prefix = details.code !== undefined ? `Python exited with ${details.code}: ` : "";
  return `${prefix}${message}`.slice(0, 2000);
}

function formatUnknownError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const details = error as Error & {
    status?: number;
    code?: string;
    error?: { message?: string };
    response?: { status?: number; data?: unknown };
    stderr?: string;
    stdout?: string;
  };
  const stderr = String(details.stderr || "").trim();
  const psMatch = stderr.match(/PowerShell OpenAI request failed[^\r\n]*/);
  const providerMessage = details.error?.message || stringifyErrorData(details.response?.data);
  const combined = `${details.message || ""}\n${providerMessage}\n${stderr}\n${details.stdout || ""}`;
  const authMatch = combined.match(/\b(401|403)\b/);
  if (authMatch) {
    return `AI provider rejected the request (${authMatch[1]}). ${providerMessage || "Check the API key, model access, and base URL in Settings."}`;
  }
  if (/timed out|timeout/i.test(combined)) {
    return "OpenAI API request timed out. Check network/DNS/proxy settings or use a faster note-generation model.";
  }
  const parts = [
    details.status ? `status ${details.status}` : "",
    details.code || "",
    providerMessage,
    psMatch?.[0] || "",
    details.message,
  ].filter(Boolean);
  return Array.from(new Set(parts))
    .join(": ")
    .replace(/\s+/g, " ")
    .slice(0, 600);
}

function stringifyErrorData(data: unknown): string {
  if (!data) return "";
  if (typeof data === "string") return data.slice(0, 600);
  try {
    return JSON.stringify(data).slice(0, 600);
  } catch {
    return "";
  }
}

function resolveNoteModel(): string {
  return BEST_AI_MODEL;
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?。！？])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 40 && sentence.length <= 420);
}

function pickSentences(sentences: string[], keywords: string[], limit: number): string[] {
  const picked: string[] = [];
  const lowerKeywords = keywords.map((keyword) => keyword.toLowerCase());
  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    if (!lowerKeywords.some((keyword) => lower.includes(keyword))) continue;
    if (picked.some((item) => item === sentence)) continue;
    picked.push(sentence);
    if (picked.length >= limit) break;
  }
  return picked;
}

function toBulletList(sentences: string[], fallback: string): string {
  const items = sentences.length > 0 ? sentences : [fallback];
  return items.map((item) => `- ${item}`).join("\n");
}

function resolvePaperUrl(paper: PaperTableRow): string {
  if (isArxivId(paper.arxiv_id)) {
    return paper.arxiv_url || `https://arxiv.org/abs/${paper.arxiv_id}`;
  }
  return paper.paper_url || paper.arxiv_url || "";
}

function resolveDirectPdfUrl(paper: PaperTableRow): string {
  if (isArxivId(paper.arxiv_id)) {
    return paper.pdf_url || `https://arxiv.org/pdf/${paper.arxiv_id}`;
  }

  const pdfUrl = String(paper.pdf_url || "").trim();
  if (!pdfUrl) return "";
  try {
    const parsed = new URL(pdfUrl);
    const pathname = parsed.pathname.toLowerCase();
    if (pathname.endsWith(".pdf")) return pdfUrl;
    if (parsed.hostname.endsWith("arxiv.org") && pathname.startsWith("/pdf/")) return pdfUrl;
  } catch {
    return "";
  }
  return "";
}

function buildPdfReadingContext(raw: string): string {
  const text = normalizePdfText(raw);
  if (!text) return "";
  if (text.length <= MAX_PDF_CONTEXT_CHARS) return text;

  const windows: { label: string; start: number; size: number }[] = [
    { label: "Paper opening", start: 0, size: 1600 },
  ];
  const sectionHints = [
    { label: "Abstract / Introduction", pattern: /\b(abstract|introduction|background)\b/i, size: 1800 },
    { label: "Problem / Formulation", pattern: /\b(problem|formulation|preliminaries|task definition|setup)\b/i, size: 1500 },
    { label: "Method / Approach", pattern: /\b(method|approach|system|model|architecture|training|context conditioning)\b/i, size: 2200 },
    { label: "Experiments / Evaluation", pattern: /\b(experiment|evaluation|benchmark|results|real[- ]?robot)\b/i, size: 1600 },
    { label: "Conclusion / Limitations", pattern: /\b(conclusion|discussion|limitation|future work)\b/i, size: 900 },
  ];

  for (const hint of sectionHints) {
    const match = hint.pattern.exec(text);
    if (match) {
      windows.push({ label: hint.label, start: match.index, size: hint.size });
    }
  }
  windows.push({ label: "Paper ending", start: Math.max(0, text.length - 800), size: 800 });

  const used: Array<[number, number]> = [];
  const snippets: string[] = [];
  for (const win of windows.sort((a, b) => a.start - b.start)) {
    const start = Math.max(0, win.start - 220);
    const end = Math.min(text.length, start + win.size);
    if (used.some(([uStart, uEnd]) => start < uEnd && end > uStart)) continue;
    used.push([start, end]);
    snippets.push(`[${win.label}]\n${text.slice(start, end)}`);
  }

  return snippets.join("\n\n").slice(0, MAX_PDF_CONTEXT_CHARS);
}

function normalizePdfText(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function resolvePythonCommand(): string {
  return process.env.PYTHON || "python";
}
