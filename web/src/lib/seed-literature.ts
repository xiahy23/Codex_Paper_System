import type { Paper, SeedCandidate, SeedCollectResult, SeedRelation } from "./types";
import { buildStablePaperId, isArxivId } from "./paper-ids";

const PI07_ARXIV_ID = "2604.15483";

const VLA_KEYWORDS = [
  "vision-language-action",
  "vision language action",
  "vla",
  "robot foundation model",
  "robotic foundation model",
  "generalist robot policy",
  "language-conditioned",
  "language conditioned",
  "robot transformer",
  "robot learning",
  "robotic manipulation",
  "dexterous manipulation",
  "mobile manipulation",
  "visuomotor",
  "imitation learning",
  "behavior cloning",
  "diffusion policy",
  "openvla",
  "rt-1",
  "rt-2",
  "octo",
  "pi0",
  "π0",
  "embodied ai",
  "embodied agent",
  "sim-to-real",
  "tactile",
  "real robot",
];

interface SemanticScholarAuthor {
  name?: string;
}

interface SemanticScholarPaper {
  paperId?: string;
  title?: string;
  abstract?: string | null;
  year?: number | null;
  venue?: string | null;
  url?: string | null;
  externalIds?: {
    ArXiv?: string;
    DOI?: string;
    [key: string]: string | undefined;
  } | null;
  authors?: SemanticScholarAuthor[];
}

interface SemanticScholarReference {
  citedPaper?: SemanticScholarPaper | null;
}

interface SemanticScholarCitation {
  citingPaper?: SemanticScholarPaper | null;
}

interface SemanticScholarPage<T> {
  data?: T[];
  next?: number;
}

interface CollectOptions {
  seed: string;
  relation: SeedRelation;
  domain: string;
  maxPapers: number;
  minScore: number;
  semanticScholarApiKey?: string;
}

export function resolveSeedIdentifier(seed: string): {
  semanticScholarId: string;
  arxivId?: string;
  normalizedSeed: string;
} {
  const raw = seed.trim();
  const lower = raw.toLowerCase();
  const arxivMatch = raw.match(/\b(\d{4}\.\d{4,5})(v\d+)?\b/);

  if (
    lower.includes("pi0.7") ||
    lower.includes("pi 0.7") ||
    lower.includes("pi07") ||
    lower.includes("π0.7") ||
    lower.includes("π_0.7")
  ) {
    return {
      semanticScholarId: `ARXIV:${PI07_ARXIV_ID}`,
      arxivId: PI07_ARXIV_ID,
      normalizedSeed: PI07_ARXIV_ID,
    };
  }

  if (arxivMatch) {
    return {
      semanticScholarId: `ARXIV:${arxivMatch[1]}`,
      arxivId: arxivMatch[1],
      normalizedSeed: arxivMatch[1],
    };
  }

  return {
    semanticScholarId: raw,
    normalizedSeed: raw,
  };
}

export function isSeedQuery(focus: string): boolean {
  const lower = focus.trim().toLowerCase();
  return (
    /\b\d{4}\.\d{4,5}(v\d+)?\b/.test(lower) ||
    lower.includes("pi0.7") ||
    lower.includes("pi 0.7") ||
    lower.includes("pi07") ||
    lower.includes("π0.7") ||
    lower.includes("π_0.7")
  );
}

export async function collectSeedLiterature(
  options: CollectOptions
): Promise<SeedCollectResult> {
  const resolved = resolveSeedIdentifier(options.seed);
  const headers: Record<string, string> = {};
  if (options.semanticScholarApiKey) {
    headers["x-api-key"] = options.semanticScholarApiKey;
  }

  const seedPaper = await fetchSemanticScholarJson<SemanticScholarPaper>(
    buildPaperDetailUrl(resolved.semanticScholarId),
    headers
  );
  const relatedPapers = await fetchRelatedPapers({
    semanticScholarId: resolved.semanticScholarId,
    relation: options.relation,
    headers,
    limit: Math.max(1, options.maxPapers),
  });
  const candidates = [
    seedCandidateFromPaper(seedPaper, "seed", options.domain),
    ...relatedPapers.map(({ paper, relation }) =>
      seedCandidateFromPaper(paper, relation, options.domain)
    ),
  ]
    .filter((candidate): candidate is SeedCandidate => Boolean(candidate))
    .filter((candidate) => candidate.relation === "seed" || candidate.vla_score >= options.minScore)
    .sort((a, b) => {
      if (a.relation === "seed") return -1;
      if (b.relation === "seed") return 1;
      const byScore = b.vla_score - a.vla_score;
      if (byScore !== 0) return byScore;
      return (b.year || 0) - (a.year || 0);
    })
    .slice(0, Math.max(1, options.maxPapers));

  return {
    seed: seedCandidateFromPaper(seedPaper, "seed", options.domain) || {
      title: options.seed,
      authors: [],
      year: null,
      venue: "",
      arxiv_id: resolved.arxivId || "",
      doi: "",
      url: "",
      semantic_scholar_id: resolved.semanticScholarId,
      abstract: "",
      relation: "seed",
      matched_keywords: [],
      vla_score: 0,
      domain: options.domain,
      selected: true,
      citekey: "",
      zotero_uri: "",
      status: "to-read",
    },
    relation: options.relation,
    papers: dedupeCandidates(candidates),
  };
}

export function seedCandidateToPaper(candidate: SeedCandidate): Paper {
  const arxivId = buildStablePaperId({
    arxivId: candidate.arxiv_id,
    semanticScholarId: candidate.semantic_scholar_id,
    doi: candidate.doi,
    title: candidate.title,
  });
  const score = Math.min(10, candidate.vla_score);
  const isArxiv = isArxivId(candidate.arxiv_id);
  return {
    arxiv_id: arxivId,
    title: candidate.title,
    authors: candidate.authors,
    affiliations: [],
    summary: candidate.abstract || candidate.venue || "",
    original_abstract: candidate.abstract || "",
    published_date: candidate.year ? `${candidate.year}-01-01` : "",
    categories: candidate.venue ? [candidate.venue] : isArxiv ? ["cs.RO"] : [],
    matched_domain: candidate.domain,
    matched_keywords: candidate.matched_keywords,
    scores: {
      relevance: score,
      recency: 0,
      popularity: 0,
      quality: 0,
      recommendation: score,
    },
    pdf_url: isArxiv ? `https://arxiv.org/pdf/${candidate.arxiv_id}` : "",
    arxiv_url: isArxiv ? `https://arxiv.org/abs/${candidate.arxiv_id}` : candidate.url,
    paper_url: candidate.url,
    doi: candidate.doi,
    semantic_scholar_id: candidate.semantic_scholar_id,
  };
}

function seedCandidateFromPaper(
  paper: SemanticScholarPaper | null | undefined,
  relation: SeedCandidate["relation"],
  domain: string
): SeedCandidate | null {
  if (!paper?.title) return null;

  const { score, matched } = scorePaper(paper);
  return {
    title: paper.title,
    authors: (paper.authors || []).map((author) => author.name || "").filter(Boolean),
    year: paper.year || null,
    venue: paper.venue || "",
    arxiv_id: paper.externalIds?.ArXiv || "",
    doi: paper.externalIds?.DOI || "",
    url: paper.url || "",
    semantic_scholar_id: paper.paperId || "",
    abstract: paper.abstract || "",
    relation,
    matched_keywords: matched,
    vla_score: relation === "seed" ? Math.max(score, 10) : score,
    domain,
    selected: relation === "seed" || score >= 2,
    citekey: "",
    zotero_uri: "",
    status: relation === "seed" ? "reading" : "to-read",
  };
}

function scorePaper(paper: SemanticScholarPaper): { score: number; matched: string[] } {
  const title = paper.title || "";
  const abstract = paper.abstract || "";
  const text = `${title} ${abstract} ${paper.venue || ""}`.toLowerCase();
  const titleLower = title.toLowerCase();
  const matched: string[] = [];
  let score = 0;

  for (const keyword of VLA_KEYWORDS) {
    const lower = keyword.toLowerCase();
    if (text.includes(lower)) {
      matched.push(keyword);
      score += titleLower.includes(lower) ? 3 : 1;
    }
  }

  if (paper.externalIds?.ArXiv) score += 1;
  return { score: Math.min(score, 10), matched };
}

function dedupeCandidates(candidates: SeedCandidate[]): SeedCandidate[] {
  const seen = new Set<string>();
  const deduped: SeedCandidate[] = [];

  for (const candidate of candidates) {
    const key =
      candidate.arxiv_id ||
      candidate.doi ||
      candidate.semantic_scholar_id ||
      candidate.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(candidate);
  }

  return deduped;
}

const PAPER_FIELDS = [
  "paperId",
  "title",
  "abstract",
  "year",
  "venue",
  "url",
  "externalIds",
  "authors",
].join(",");

const RELATED_PAPER_FIELDS = [
  "paperId",
  "title",
  "abstract",
  "year",
  "venue",
  "url",
  "externalIds",
  "authors",
];

function buildPaperDetailUrl(paperId: string): string {
  const url = new URL(
    `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(paperId)}`
  );
  url.searchParams.set("fields", PAPER_FIELDS);
  return url.toString();
}

function buildRelatedUrl(
  paperId: string,
  relation: "references" | "citations",
  limit: number,
  offset: number
): string {
  const paperField =
    relation === "references" ? "citedPaper" : "citingPaper";
  const url = new URL(
    `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(paperId)}/${relation}`
  );
  url.searchParams.set(
    "fields",
    RELATED_PAPER_FIELDS.map((field) => `${paperField}.${field}`).join(",")
  );
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  return url.toString();
}

async function fetchRelatedPapers({
  semanticScholarId,
  relation,
  headers,
  limit,
}: {
  semanticScholarId: string;
  relation: SeedRelation;
  headers: Record<string, string>;
  limit: number;
}): Promise<
  { paper: SemanticScholarPaper | null | undefined; relation: "reference" | "citation" }[]
> {
  const relationLimit = relation === "both" ? Math.ceil(limit / 2) : limit;
  const tasks: Promise<
    { paper: SemanticScholarPaper | null | undefined; relation: "reference" | "citation" }[]
  >[] = [];

  if (relation === "references" || relation === "both") {
    tasks.push(fetchReferences(semanticScholarId, headers, relationLimit));
  }

  if (relation === "citations" || relation === "both") {
    tasks.push(fetchCitations(semanticScholarId, headers, relationLimit));
  }

  const results = await Promise.all(tasks);
  return results.flat();
}

async function fetchReferences(
  paperId: string,
  headers: Record<string, string>,
  limit: number
): Promise<
  { paper: SemanticScholarPaper | null | undefined; relation: "reference" }[]
> {
  const items = await fetchRelatedPage<SemanticScholarReference>(
    buildRelatedUrl(paperId, "references", Math.min(limit, 100), 0),
    headers
  );
  return items.map((item) => ({
    paper: item.citedPaper,
    relation: "reference",
  }));
}

async function fetchCitations(
  paperId: string,
  headers: Record<string, string>,
  limit: number
): Promise<
  { paper: SemanticScholarPaper | null | undefined; relation: "citation" }[]
> {
  const items = await fetchRelatedPage<SemanticScholarCitation>(
    buildRelatedUrl(paperId, "citations", Math.min(limit, 100), 0),
    headers
  );
  return items.map((item) => ({
    paper: item.citingPaper,
    relation: "citation",
  }));
}

async function fetchRelatedPage<T>(
  initialUrl: string,
  headers: Record<string, string>
): Promise<T[]> {
  const items: T[] = [];
  let url: string | null = initialUrl;

  while (url) {
    const currentUrl = url;
    const page = await fetchSemanticScholarJson<SemanticScholarPage<T>>(currentUrl, headers);
    items.push(...(page.data || []));

    if (typeof page.next !== "number" || page.next < 0) break;
    const nextUrl: URL = new URL(currentUrl);
    nextUrl.searchParams.set("offset", String(page.next));
    url = nextUrl.toString();

    const limit = Number(nextUrl.searchParams.get("limit")) || 0;
    if (limit > 0 && items.length >= limit) break;
  }

  return items;
}

async function fetchSemanticScholarJson<T>(
  url: string,
  headers: Record<string, string>
): Promise<T> {
  const response = await fetch(url, { headers, next: { revalidate: 3600 } });
  if (response.ok) return (await response.json()) as T;

  const text = await response.text().catch(() => "");
  if (response.status === 429) {
    throw new Error(
      "Semantic Scholar rate limit hit. Add semantic_scholar_api_key in Settings/config.yaml, then retry."
    );
  }
  throw new Error(
    `Semantic Scholar request failed (${response.status}): ${text || response.statusText}`
  );
}
