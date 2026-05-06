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

interface SemanticScholarSeed extends SemanticScholarPaper {
  references?: { citedPaper?: SemanticScholarPaper | null }[];
  citations?: { citingPaper?: SemanticScholarPaper | null }[];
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
  const fields = buildFields(options.relation);
  const url = `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(
    resolved.semanticScholarId
  )}?fields=${encodeURIComponent(fields)}`;

  const headers: Record<string, string> = {};
  if (options.semanticScholarApiKey) {
    headers["x-api-key"] = options.semanticScholarApiKey;
  }

  const response = await fetch(url, { headers, next: { revalidate: 3600 } });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    if (response.status === 429) {
      throw new Error(
        "Semantic Scholar rate limit hit. Add semantic_scholar_api_key in Settings/config.yaml, then retry."
      );
    }
    throw new Error(`Semantic Scholar request failed (${response.status}): ${text || response.statusText}`);
  }

  const seedPaper = (await response.json()) as SemanticScholarSeed;
  const candidates = [
    seedCandidateFromPaper(seedPaper, "seed", options.domain),
    ...collectCandidates(seedPaper, options.relation, options.domain),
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

function buildFields(relation: SeedRelation): string {
  const base = [
    "paperId",
    "title",
    "abstract",
    "year",
    "venue",
    "url",
    "externalIds",
    "authors",
  ];
  const reference = [
    "references.citedPaper.paperId",
    "references.citedPaper.title",
    "references.citedPaper.abstract",
    "references.citedPaper.year",
    "references.citedPaper.venue",
    "references.citedPaper.url",
    "references.citedPaper.externalIds",
    "references.citedPaper.authors",
  ];
  const citation = [
    "citations.citingPaper.paperId",
    "citations.citingPaper.title",
    "citations.citingPaper.abstract",
    "citations.citingPaper.year",
    "citations.citingPaper.venue",
    "citations.citingPaper.url",
    "citations.citingPaper.externalIds",
    "citations.citingPaper.authors",
  ];

  if (relation === "references") return [...base, ...reference].join(",");
  if (relation === "citations") return [...base, ...citation].join(",");
  return [...base, ...reference, ...citation].join(",");
}

function collectCandidates(
  seedPaper: SemanticScholarSeed,
  relation: SeedRelation,
  domain: string
): SeedCandidate[] {
  const candidates: SeedCandidate[] = [];

  if (relation === "references" || relation === "both") {
    for (const item of seedPaper.references || []) {
      const candidate = seedCandidateFromPaper(item.citedPaper, "reference", domain);
      if (candidate) candidates.push(candidate);
    }
  }

  if (relation === "citations" || relation === "both") {
    for (const item of seedPaper.citations || []) {
      const candidate = seedCandidateFromPaper(item.citingPaper, "citation", domain);
      if (candidate) candidates.push(candidate);
    }
  }

  return candidates;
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
