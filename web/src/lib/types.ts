export interface Paper {
  arxiv_id: string;
  title: string;
  authors: string[];
  affiliations: string[];
  summary: string;
  original_abstract: string;
  highlights?: PaperAnalysis;
  images?: PaperImage[];
  published_date: string;
  categories: string[];
  matched_domain: string;
  matched_keywords: string[];
  scores: {
    relevance: number;
    recency: number;
    popularity: number;
    quality: number;
    recommendation: number;
  };
  pdf_url: string;
  arxiv_url: string;
  paper_url?: string;
  doi?: string;
  semantic_scholar_id?: string;
  feedback?: "like" | "neutral" | "dislike";
}

export interface PaperAnalysis {
  contribution: string;
  innovation: string;
  method: string;
  results: string;
}

export interface PaperImage {
  filename: string;
  url: string;
  source: string;
}

export interface PapersResponse {
  date: string;
  papers: Paper[];
  total: number;
}

export interface PaperTableRow extends Paper {
  cache_key?: string;
  source_date?: string;
  year: number | null;
  added_at?: string;
  read?: boolean;
  status?: string;
  citekey?: string;
  zotero_uri?: string;
  note_path?: string;
  note_error?: string;
  library_source?: string;
}

export interface PaperLibraryData {
  papers: PaperTableRow[];
}

export type LibraryPaperPatch = Omit<Partial<PaperTableRow>, "feedback"> & {
  feedback?: PaperTableRow["feedback"] | null;
};

export type SeedRelation = "references" | "citations" | "both";

export interface SeedCandidate {
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  arxiv_id: string;
  doi: string;
  url: string;
  semantic_scholar_id: string;
  abstract: string;
  relation: "seed" | "reference" | "citation";
  matched_keywords: string[];
  vla_score: number;
  domain: string;
  selected: boolean;
  citekey: string;
  zotero_uri: string;
  status: string;
}

export interface SeedCollectResult {
  seed: SeedCandidate;
  relation: SeedRelation;
  papers: SeedCandidate[];
}

export interface SeedNoteResult {
  success: boolean;
  generated: {
    title: string;
    arxiv_id: string;
    path?: string;
    error?: string;
  }[];
}

export interface ManualPaperInput {
  source?: string;
  title?: string;
  authors?: string;
  abstract?: string;
  score?: number | null;
  year?: number | null;
  venue?: string;
  arxiv_id?: string;
  doi?: string;
  url?: string;
  pdf_url?: string;
  domain?: string;
  citekey?: string;
  zotero_uri?: string;
  status?: string;
}

export interface ManualPaperResolveResult {
  success: boolean;
  paper: PaperTableRow;
  source_type: string;
  warnings: string[];
}

export interface FeedbackEntry {
  arxiv_id: string;
  title: string;
  rating: "like" | "neutral" | "dislike";
  date: string;
  domain: string;
  keywords: string[];
  categories: string[];
}

export interface FeedbackData {
  feedback: FeedbackEntry[];
}

export interface Preferences {
  last_updated: string | null;
  keyword_weights: Record<string, number>;
  domain_weights: Record<string, number>;
  category_weights: Record<string, number>;
  update_history: {
    date: string;
    summary: string;
    changes: Record<string, unknown>;
  }[];
}

export interface PreferenceUpdateResult {
  success: boolean;
  changes: {
    added_keywords: string[];
    removed_keywords: string[];
    priority_changes: { domain: string; old: number; new: number }[];
    summary: string;
  };
}

export interface ResearchDomain {
  keywords: string[];
  arxiv_categories: string[];
  priority: number;
}

export interface ResearchConfig {
  language: string;
  vault_path: string;
  papers_dir: string;
  research_domains: Record<string, ResearchDomain>;
  excluded_keywords: string[];
  semantic_scholar_api_key?: string;
}

export interface FavoriteFolder {
  id: string;
  name: string;
  paperIds: string[];
}

export interface FavoritesData {
  folders: FavoriteFolder[];
}

export interface AppSettings {
  ai: {
    provider: string;
    model: string;
    api_key: string;
    base_url: string;
    model_reasoning_effort: string;
    model_verbosity: string;
    disable_response_storage: boolean;
    wire_api: string;
    requires_openai_auth: boolean;
    max_tokens: number;
  };
  research: ResearchConfig;
  general: {
    language: string;
    daily_paper_count: number;
    obsidian_sync: boolean;
    semantic_scholar_api_key: string;
  };
}
