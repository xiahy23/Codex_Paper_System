import { promises as fs } from "fs";
import path from "path";
import yaml from "js-yaml";
import type {
  FeedbackData,
  FeedbackEntry,
  Preferences,
  PapersResponse,
  Paper,
  PaperAnalysis,
  PaperImage,
  PaperLibraryData,
  PaperTableRow,
  LibraryPaperPatch,
  ResearchConfig,
  FavoritesData,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "..", "data");
const CACHE_DIR = path.join(DATA_DIR, "papers_cache");
const ANALYSIS_CACHE_DIR = path.join(DATA_DIR, "analysis_cache");
const IMAGES_DIR = path.join(DATA_DIR, "paper_images");
const CONFIG_PATH = path.join(process.cwd(), "..", "config.yaml");
const LIBRARY_PATH = path.join(DATA_DIR, "paper_library.json");

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(filePath: string, data: unknown) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
}

// --- Feedback ---

export async function getFeedback(): Promise<FeedbackData> {
  return readJson(path.join(DATA_DIR, "feedback.json"), { feedback: [] });
}

async function saveFeedback(data: FeedbackData) {
  await writeJson(path.join(DATA_DIR, "feedback.json"), data);
}

export async function addFeedback(entry: FeedbackEntry): Promise<number> {
  const data = await getFeedback();
  const idx = data.feedback.findIndex(
    (f) => f.arxiv_id === entry.arxiv_id && f.date === entry.date
  );
  if (idx >= 0) {
    data.feedback[idx] = entry;
  } else {
    data.feedback.push(entry);
  }
  await saveFeedback(data);
  const prefs = await getPreferences();
  const lastUpdate = prefs.last_updated;
  const unprocessed = data.feedback.filter(
    (f) => !lastUpdate || f.date >= lastUpdate
  );
  return unprocessed.length;
}

// --- Preferences ---

export async function getPreferences(): Promise<Preferences> {
  return readJson(path.join(DATA_DIR, "preferences.json"), {
    last_updated: null,
    keyword_weights: {},
    domain_weights: {},
    category_weights: {},
    update_history: [],
  });
}

export async function savePreferences(prefs: Preferences) {
  await writeJson(path.join(DATA_DIR, "preferences.json"), prefs);
}

// --- Papers Cache ---

export async function getCachedPapers(
  date: string
): Promise<PapersResponse | null> {
  const filePath = path.join(CACHE_DIR, `${date}.json`);
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw) as PapersResponse;
  } catch {
    return null;
  }
}

export async function cachePapers(date: string, data: PapersResponse) {
  await ensureDir(CACHE_DIR);
  await writeJson(path.join(CACHE_DIR, `${date}.json`), data);
}

// --- Curated Paper Library ---

export async function getPaperLibrary(): Promise<PaperLibraryData> {
  return readJson(LIBRARY_PATH, { papers: [] });
}

export async function savePaperLibrary(data: PaperLibraryData) {
  await writeJson(LIBRARY_PATH, data);
}

export async function addPapersToLibrary(
  papers: PaperTableRow[],
  source: string = "manual"
): Promise<PaperLibraryData> {
  const library = await getPaperLibrary();
  const existing = new Map(library.papers.map((paper) => [paper.arxiv_id, paper]));
  const now = new Date().toISOString();

  for (const paper of papers) {
    if (!paper.arxiv_id) continue;
    const current = existing.get(paper.arxiv_id);
    existing.set(paper.arxiv_id, {
      ...paper,
      ...current,
      ...paper,
      year: paper.year ?? getYearFromDate(paper.published_date),
      added_at: current?.added_at || now,
      read: current?.read ?? false,
      status: paper.status || current?.status || "to-read",
      citekey: paper.citekey || current?.citekey,
      zotero_uri: paper.zotero_uri || current?.zotero_uri,
      note_path: current?.note_path,
      note_error: current?.note_error,
      feedback: paper.feedback ?? current?.feedback,
      library_source: current?.library_source || source,
    });
  }

  library.papers = Array.from(existing.values()).sort((a, b) => {
    const byScore = b.scores.recommendation - a.scores.recommendation;
    if (byScore !== 0) return byScore;
    return (b.year || 0) - (a.year || 0);
  });
  await savePaperLibrary(library);
  return library;
}

export async function removeLibraryPaper(arxivId: string): Promise<PaperTableRow | null> {
  const library = await getPaperLibrary();
  const index = library.papers.findIndex((paper) => paper.arxiv_id === arxivId);
  if (index < 0) return null;

  const [removed] = library.papers.splice(index, 1);
  await savePaperLibrary(library);
  return removed || null;
}

export async function updateLibraryPaper(
  arxivId: string,
  patch: LibraryPaperPatch
): Promise<PaperTableRow | null> {
  const library = await getPaperLibrary();
  const index = library.papers.findIndex((paper) => paper.arxiv_id === arxivId);
  if (index < 0) return null;

  const current = library.papers[index];
  const hasFeedbackPatch = Object.prototype.hasOwnProperty.call(patch, "feedback");
  const { feedback, ...rowPatch } = patch;
  const updated: PaperTableRow = {
    ...current,
    ...rowPatch,
    year: patch.year ?? current.year,
  };

  if (hasFeedbackPatch) {
    if (feedback) {
      updated.feedback = feedback;
    } else {
      delete updated.feedback;
    }
  }

  library.papers[index] = updated;
  await savePaperLibrary(library);

  if (hasFeedbackPatch) {
    if (feedback === "like") {
      await addFeedback({
        arxiv_id: updated.arxiv_id,
        title: updated.title,
        rating: "like",
        date: new Date().toISOString().slice(0, 10),
        domain: updated.matched_domain,
        keywords: updated.matched_keywords,
        categories: updated.categories,
      });
    } else {
      await removeFavoriteRecords(updated.arxiv_id);
    }
  }

  return updated;
}

function getYearFromDate(date: string): number | null {
  const match = date?.match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}

export async function listCachedDates(): Promise<string[]> {
  await ensureDir(CACHE_DIR);
  const files = await fs.readdir(CACHE_DIR);
  return files
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(".json", ""))
    .sort()
    .reverse();
}

// --- Research Config (YAML) ---

export async function getResearchConfig(): Promise<ResearchConfig> {
  const raw = await fs.readFile(CONFIG_PATH, "utf-8");
  return yaml.load(raw) as ResearchConfig;
}

export async function saveResearchConfig(config: ResearchConfig) {
  const yamlStr = yaml.dump(config, { lineWidth: 120, noRefs: true });
  await fs.writeFile(CONFIG_PATH, yamlStr, "utf-8");
}

// --- Merge feedback into papers ---

export function mergeFeedback(
  papers: Paper[],
  feedback: FeedbackData
): Paper[] {
  const feedbackMap = new Map(
    feedback.feedback.map((f) => [f.arxiv_id, f.rating])
  );
  return papers.map((p) => ({
    ...p,
    feedback: feedbackMap.get(p.arxiv_id) ?? p.feedback,
  }));
}

// --- Analysis Cache ---

export async function getCachedAnalysis(
  arxivId: string
): Promise<PaperAnalysis | null> {
  const safe = arxivId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = path.join(ANALYSIS_CACHE_DIR, `${safe}.json`);
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw) as PaperAnalysis;
  } catch {
    return null;
  }
}

export async function cacheAnalysis(
  arxivId: string,
  analysis: PaperAnalysis
) {
  const safe = arxivId.replace(/[^a-zA-Z0-9._-]/g, "_");
  await ensureDir(ANALYSIS_CACHE_DIR);
  await writeJson(path.join(ANALYSIS_CACHE_DIR, `${safe}.json`), analysis);
}

// --- Paper Images ---

export function getImagesDir(arxivId: string): string {
  const safe = arxivId.replace(/[^a-zA-Z0-9._-]/g, "_");
  return path.join(IMAGES_DIR, safe);
}

export async function getCachedImages(
  arxivId: string
): Promise<PaperImage[] | null> {
  const dir = getImagesDir(arxivId);
  const indexPath = path.join(dir, "index.json");
  try {
    const raw = await fs.readFile(indexPath, "utf-8");
    return JSON.parse(raw) as PaperImage[];
  } catch {
    return null;
  }
}

export async function cacheImages(
  arxivId: string,
  images: PaperImage[]
) {
  const dir = getImagesDir(arxivId);
  await ensureDir(dir);
  await writeJson(path.join(dir, "index.json"), images);
}

// --- Favorites (liked papers) ---

const FOLDERS_PATH = path.join(DATA_DIR, "favorites_folders.json");

export async function getFavoriteFolders(): Promise<FavoritesData> {
  return readJson(FOLDERS_PATH, { folders: [] });
}

export async function saveFavoriteFolders(data: FavoritesData) {
  await writeJson(FOLDERS_PATH, data);
}

export async function removeFavorite(arxivId: string) {
  await removeFavoriteRecords(arxivId);

  const library = await getPaperLibrary();
  const paper = library.papers.find((item) => item.arxiv_id === arxivId);
  if (paper?.feedback === "like") {
    delete paper.feedback;
    await savePaperLibrary(library);
  }
}

async function removeFavoriteRecords(arxivId: string) {
  const data = await getFeedback();
  data.feedback = data.feedback.filter(
    (f) => !(f.arxiv_id === arxivId && f.rating === "like")
  );
  await saveFeedback(data);

  // Also remove from any folders
  const folders = await getFavoriteFolders();
  let changed = false;
  for (const folder of folders.folders) {
    const idx = folder.paperIds.indexOf(arxivId);
    if (idx >= 0) {
      folder.paperIds.splice(idx, 1);
      changed = true;
    }
  }
  if (changed) await saveFavoriteFolders(folders);
}

export async function getFavoritePapers(): Promise<Paper[]> {
  const feedback = await getFeedback();
  const likedIds = new Set(
    feedback.feedback
      .filter((f) => f.rating === "like")
      .map((f) => f.arxiv_id)
  );

  if (likedIds.size === 0) return [];

  const allPapers: Paper[] = [];
  const seenIds = new Set<string>();
  const library = await getPaperLibrary();

  for (const paper of library.papers) {
    if (likedIds.has(paper.arxiv_id) && !seenIds.has(paper.arxiv_id)) {
      seenIds.add(paper.arxiv_id);
      allPapers.push({ ...paper, feedback: "like" });
    }
  }

  if (seenIds.size >= likedIds.size) return allPapers;

  const dates = await listCachedDates();
  for (const date of dates) {
    const cached = await getCachedPapers(date);
    if (!cached) continue;
    for (const paper of cached.papers) {
      if (likedIds.has(paper.arxiv_id) && !seenIds.has(paper.arxiv_id)) {
        seenIds.add(paper.arxiv_id);
        allPapers.push({ ...paper, feedback: "like" });
      }
    }
    if (seenIds.size >= likedIds.size) break;
  }

  return allPapers;
}
