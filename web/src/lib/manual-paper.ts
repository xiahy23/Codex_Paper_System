import { buildStablePaperId, isArxivId } from "./paper-ids";
import type { ManualPaperInput, ManualPaperResolveResult, PaperTableRow, ResearchConfig } from "./types";

interface ArxivMetadata {
  arxivId: string;
  title: string;
  authors: string[];
  abstract: string;
  publishedDate: string;
  categories: string[];
  doi?: string;
  pdfUrl: string;
  arxivUrl: string;
  year: number | null;
}

interface CrossrefAuthor {
  given?: string;
  family?: string;
  name?: string;
}

interface CrossrefWork {
  title?: string[];
  abstract?: string;
  author?: CrossrefAuthor[];
  DOI?: string;
  URL?: string;
  published?: { "date-parts"?: number[][] };
  "published-print"?: { "date-parts"?: number[][] };
  "published-online"?: { "date-parts"?: number[][] };
  "container-title"?: string[];
}

interface BibtexFields {
  citekey?: string;
  title?: string;
  author?: string;
  year?: string;
  doi?: string;
  url?: string;
  eprint?: string;
  archiveprefix?: string;
  journal?: string;
  booktitle?: string;
  abstract?: string;
}

export async function resolveManualPaper(
  input: ManualPaperInput,
  config: ResearchConfig
): Promise<ManualPaperResolveResult> {
  const normalizedInput = normalizeManualInput(input);
  const parsed = parseSource(normalizedInput.source || "");
  const mergedInput = {
    ...normalizedInput,
    arxiv_id: normalizedInput.arxiv_id || parsed.arxiv_id,
    doi: normalizedInput.doi || parsed.doi,
    url: normalizedInput.url || parsed.url,
    citekey: normalizedInput.citekey || parsed.citekey,
    title: normalizedInput.title || parsed.title,
    authors: normalizedInput.authors || parsed.authors,
    abstract: normalizedInput.abstract || parsed.abstract,
    score: normalizedInput.score ?? parsed.score,
    year: normalizedInput.year ?? parsed.year,
    venue: normalizedInput.venue || parsed.venue,
  };

  const warnings: string[] = [];
  const domain = mergedInput.domain || defaultDomain(config);

  if (mergedInput.arxiv_id) {
    const arxiv = await fetchArxivMetadata(mergedInput.arxiv_id);
    if (arxiv) {
      return {
        success: true,
        source_type: "arxiv",
        warnings,
        paper: buildPaperRow({
          title: mergedInput.title || arxiv.title,
          authors: parseAuthors(mergedInput.authors) || arxiv.authors,
          abstract: mergedInput.abstract || arxiv.abstract,
          year: mergedInput.year ?? arxiv.year,
          venue: mergedInput.venue || arxiv.categories[0] || "",
          arxivId: arxiv.arxivId,
          doi: mergedInput.doi || arxiv.doi || "",
          url: mergedInput.url || arxiv.arxivUrl,
          pdfUrl: mergedInput.pdf_url || arxiv.pdfUrl,
          categories: arxiv.categories,
          publishedDate: arxiv.publishedDate,
          domain,
          citekey: mergedInput.citekey || "",
          zoteroUri: mergedInput.zotero_uri || "",
          status: mergedInput.status || "to-read",
          score: mergedInput.score,
        }),
      };
    }
    warnings.push("arXiv metadata could not be fetched; using manually provided fields.");
  }

  if (mergedInput.doi) {
    const crossref = await fetchCrossrefWork(mergedInput.doi);
    if (crossref) {
      const year = mergedInput.year ?? crossrefYear(crossref);
      const authors = parseAuthors(mergedInput.authors) || crossrefAuthors(crossref);
      const title = mergedInput.title || crossref.title?.[0] || "";
      const venue = mergedInput.venue || crossref["container-title"]?.[0] || "";
      return {
        success: true,
        source_type: "doi",
        warnings,
        paper: buildPaperRow({
          title,
          authors,
          abstract: mergedInput.abstract || cleanCrossrefAbstract(crossref.abstract || ""),
          year,
          venue,
          arxivId: mergedInput.arxiv_id || "",
          doi: crossref.DOI || mergedInput.doi,
          url: mergedInput.url || crossref.URL || `https://doi.org/${mergedInput.doi}`,
          pdfUrl: mergedInput.pdf_url || "",
          categories: venue ? [venue] : [],
          publishedDate: year ? `${year}-01-01` : "",
          domain,
          citekey: mergedInput.citekey || "",
          zoteroUri: mergedInput.zotero_uri || "",
          status: mergedInput.status || "to-read",
          score: mergedInput.score,
        }),
      };
    }
    warnings.push("DOI metadata could not be fetched; using manually provided fields.");
  }

  const authors = parseAuthors(mergedInput.authors) || [];
  const title = mergedInput.title || "";
  if (!title) {
    throw new Error("Title is required when arXiv/DOI metadata cannot be resolved.");
  }

  return {
    success: true,
    source_type: parsed.sourceType || "manual",
    warnings,
    paper: buildPaperRow({
      title,
      authors,
      abstract: mergedInput.abstract || "",
      year: mergedInput.year ?? null,
      venue: mergedInput.venue || "",
      arxivId: mergedInput.arxiv_id || "",
      doi: mergedInput.doi || "",
      url: mergedInput.url || "",
      pdfUrl: mergedInput.pdf_url || "",
      categories: mergedInput.venue ? [mergedInput.venue] : [],
      publishedDate: mergedInput.year ? `${mergedInput.year}-01-01` : "",
      domain,
      citekey: mergedInput.citekey || "",
      zoteroUri: mergedInput.zotero_uri || "",
      status: mergedInput.status || "to-read",
      score: mergedInput.score,
    }),
  };
}

function normalizeManualInput(input: ManualPaperInput): ManualPaperInput {
  return {
    source: clean(input.source),
    title: clean(input.title),
    authors: clean(input.authors),
    abstract: clean(input.abstract),
    score: clampScore(input.score),
    year: typeof input.year === "number" && Number.isFinite(input.year) ? input.year : null,
    venue: clean(input.venue),
    arxiv_id: normalizeArxivId(input.arxiv_id || ""),
    doi: normalizeDoi(input.doi || ""),
    url: clean(input.url),
    pdf_url: clean(input.pdf_url),
    domain: clean(input.domain),
    citekey: clean(input.citekey),
    zotero_uri: clean(input.zotero_uri),
    status: clean(input.status) || "to-read",
  };
}

function parseSource(source: string): ManualPaperInput & { sourceType?: string } {
  const trimmed = source.trim();
  if (!trimmed) return {};

  const bibtex = parseBibtex(trimmed);
  if (bibtex) {
    const arxivFromEprint = bibtex.eprint && /arxiv/i.test(bibtex.archiveprefix || "")
      ? normalizeArxivId(bibtex.eprint)
      : "";
    return {
      sourceType: "bibtex",
      citekey: bibtex.citekey,
      title: bibtex.title,
      authors: bibtex.author,
      year: parseYear(bibtex.year),
      doi: normalizeDoi(bibtex.doi || ""),
      url: bibtex.url,
      arxiv_id: arxivFromEprint || extractArxivId(trimmed),
      venue: bibtex.journal || bibtex.booktitle,
      abstract: bibtex.abstract,
    };
  }

  const arxivId = extractArxivId(trimmed);
  if (arxivId) return { sourceType: "arxiv", arxiv_id: arxivId, url: trimmed.startsWith("http") ? trimmed : "" };

  const doi = extractDoi(trimmed);
  if (doi) return { sourceType: "doi", doi, url: trimmed.startsWith("http") ? trimmed : "" };

  if (trimmed.startsWith("http")) return { sourceType: "url", url: trimmed };
  return { sourceType: "manual", title: trimmed };
}

async function fetchArxivMetadata(arxivId: string): Promise<ArxivMetadata | null> {
  const id = normalizeArxivId(arxivId);
  if (!id || !isArxivId(id)) return null;

  try {
    const response = await fetch(
      `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`,
      { next: { revalidate: 3600 } }
    );
    if (!response.ok) return null;
    const xml = await response.text();
    const entry = (xml.match(/<entry>([\s\S]*?)<\/entry>/) || [])[1];
    if (!entry) return null;

    const title = decodeXml((entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "")
      .replace(/\s+/g, " ")
      .trim();
    const abstract = decodeXml((entry.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || "")
      .replace(/\s+/g, " ")
      .trim();
    const publishedDate = ((entry.match(/<published>([\s\S]*?)<\/published>/) || [])[1] || "")
      .slice(0, 10);
    const authors = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>\s*<\/author>/g))
      .map((match) => decodeXml(match[1].trim()))
      .filter(Boolean);
    const categories = Array.from(entry.matchAll(/<category[^>]*term="([^"]+)"/g))
      .map((match) => match[1])
      .filter(Boolean);
    const doi = decodeXml((entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/) || [])[1] || "")
      .trim();
    const pdfUrl = extractArxivPdfUrl(entry) || `https://arxiv.org/pdf/${id}`;

    return {
      arxivId: id,
      title,
      authors,
      abstract,
      publishedDate,
      categories,
      doi,
      pdfUrl,
      arxivUrl: `https://arxiv.org/abs/${id}`,
      year: parseYear(publishedDate),
    };
  } catch {
    return null;
  }
}

async function fetchCrossrefWork(doi: string): Promise<CrossrefWork | null> {
  const normalizedDoi = normalizeDoi(doi);
  if (!normalizedDoi) return null;

  try {
    const response = await fetch(
      `https://api.crossref.org/works/${encodeURIComponent(normalizedDoi)}`,
      { next: { revalidate: 3600 } }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { message?: CrossrefWork };
    return data.message || null;
  } catch {
    return null;
  }
}

function buildPaperRow(input: {
  title: string;
  authors: string[];
  abstract: string;
  year: number | null;
  venue: string;
  arxivId: string;
  doi: string;
  url: string;
  pdfUrl: string;
  categories: string[];
  publishedDate: string;
  domain: string;
  citekey: string;
  zoteroUri: string;
  status: string;
  score?: number | null;
}): PaperTableRow {
  const arxivId = normalizeArxivId(input.arxivId);
  const doi = normalizeDoi(input.doi);
  const stableId = buildStablePaperId({
    arxivId,
    doi,
    title: input.title,
  });
  const hasArxivId = isArxivId(arxivId);
  const url = input.url || (hasArxivId ? `https://arxiv.org/abs/${arxivId}` : doi ? `https://doi.org/${doi}` : "");
  const year = input.year ?? parseYear(input.publishedDate);
  const score = clampScore(input.score) ?? 0;

  return {
    arxiv_id: stableId,
    title: input.title.trim(),
    authors: input.authors.length > 0 ? input.authors : ["Unknown"],
    affiliations: [],
    summary: input.abstract.trim(),
    original_abstract: input.abstract.trim(),
    published_date: input.publishedDate || (year ? `${year}-01-01` : ""),
    categories: input.categories.length > 0 ? input.categories : input.venue ? [input.venue] : [],
    matched_domain: input.domain,
    matched_keywords: [],
    scores: {
      relevance: score,
      recency: 0,
      popularity: 0,
      quality: 0,
      recommendation: score,
    },
    pdf_url: input.pdfUrl || (hasArxivId ? `https://arxiv.org/pdf/${arxivId}` : ""),
    arxiv_url: hasArxivId ? `https://arxiv.org/abs/${arxivId}` : url,
    paper_url: url,
    doi,
    year,
    read: false,
    status: input.status || "to-read",
    citekey: input.citekey,
    zotero_uri: input.zoteroUri,
  };
}

function defaultDomain(config: ResearchConfig): string {
  const domains = Object.keys(config.research_domains || {});
  return domains[0] || "VLA模型";
}

function parseAuthors(value?: string): string[] | null {
  const text = clean(value);
  if (!text) return null;
  const authors = text
    .split(/\s*(?:;|\n|\band\b)\s*|,(?=\s*[A-Z][^,]+(?:,|$))/)
    .map((item) => item.trim())
    .filter(Boolean);
  return authors.length > 0 ? authors : null;
}

function crossrefAuthors(work: CrossrefWork): string[] {
  return (work.author || [])
    .map((author) => {
      if (author.name) return author.name;
      return [author.given, author.family].filter(Boolean).join(" ");
    })
    .map((author) => author.trim())
    .filter(Boolean);
}

function crossrefYear(work: CrossrefWork): number | null {
  const parts =
    work.published?.["date-parts"] ||
    work["published-online"]?.["date-parts"] ||
    work["published-print"]?.["date-parts"] ||
    [];
  const year = parts[0]?.[0];
  return typeof year === "number" ? year : null;
}

function cleanCrossrefAbstract(value: string): string {
  return value
    .replace(/<\/?jats:[^>]+>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseBibtex(source: string): BibtexFields | null {
  const header = source.match(/@\w+\s*\{\s*([^,\s]+)\s*,/);
  if (!header) return null;

  const body = source.slice(header.index! + header[0].length, source.lastIndexOf("}") > 0 ? source.lastIndexOf("}") : undefined);
  const fields: BibtexFields = { citekey: header[1].trim() };
  const fieldPattern = /([a-zA-Z][\w-]*)\s*=\s*(\{(?:[^{}]|\{[^{}]*\})*\}|"[^"]*"|[^,\n]+)\s*,?/g;
  let match: RegExpExecArray | null;

  while ((match = fieldPattern.exec(body)) !== null) {
    const key = match[1].toLowerCase() as keyof BibtexFields;
    const value = unwrapBibtexValue(match[2]);
    fields[key] = value;
  }

  return fields;
}

function unwrapBibtexValue(value: string): string {
  let text = value.trim();
  if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith('"') && text.endsWith('"'))) {
    text = text.slice(1, -1);
  }
  return text
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractArxivId(value: string): string {
  const raw = value.trim();
  const modern = raw.match(/\b(\d{4}\.\d{4,5})(v\d+)?\b/i);
  if (modern) return `${modern[1]}${modern[2] || ""}`;
  const legacy = raw.match(/\b([a-z.-]+\/\d{7})(v\d+)?\b/i);
  if (legacy) return `${legacy[1]}${legacy[2] || ""}`;
  return "";
}

function normalizeArxivId(value: string): string {
  return extractArxivId(value) || value.trim();
}

function extractDoi(value: string): string {
  const match = value.match(/\b(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)\b/i);
  return match ? normalizeDoi(match[1]) : "";
}

function normalizeDoi(value: string): string {
  return clean(value)
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/[)\].,;]+$/g, "")
    .trim();
}

function parseYear(value?: string | number | null): number | null {
  const match = String(value || "").match(/\b(19|20)\d{2}\b/);
  return match ? Number(match[0]) : null;
}

function clampScore(value?: number | null): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(10, Math.max(0, Math.round(value * 10) / 10));
}

function extractArxivPdfUrl(entry: string): string {
  const link = Array.from(entry.matchAll(/<link\b([^>]+)>/g))
    .map((match) => match[1])
    .find((attrs) => /title="pdf"/i.test(attrs) || /type="application\/pdf"/i.test(attrs));
  if (!link) return "";
  const href = (link.match(/href="([^"]+)"/) || [])[1] || "";
  return decodeXml(href);
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function clean(value?: string | null): string {
  return String(value || "").trim();
}
