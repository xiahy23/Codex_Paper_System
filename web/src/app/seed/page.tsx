"use client";

import { useMemo, useState } from "react";
import type { SeedCandidate, SeedCollectResult, SeedNoteResult, SeedRelation } from "@/lib/types";
import { addPapersToLibrary, collectSeedLiterature, generateSeedNotes } from "@/lib/api";
import { useLanguage } from "@/components/LanguageContext";

export default function SeedPage() {
  const { t } = useLanguage();
  const [seed, setSeed] = useState("2604.15483");
  const [relation, setRelation] = useState<SeedRelation>("references");
  const [domain, setDomain] = useState("VLA模型");
  const [maxPapers, setMaxPapers] = useState(50);
  const [minScore, setMinScore] = useState(1);
  const [result, setResult] = useState<SeedCollectResult | null>(null);
  const [papers, setPapers] = useState<SeedCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [noteResult, setNoteResult] = useState<SeedNoteResult | null>(null);

  const selectedCount = useMemo(
    () => papers.filter((paper) => paper.selected).length,
    [papers]
  );

  async function handleCollect() {
    setLoading(true);
    setMessage(null);
    setNoteResult(null);
    try {
      const data = await collectSeedLiterature({
        seed,
        relation,
        domain,
        max_papers: maxPapers,
        min_score: minScore,
      });
      setResult(data);
      setPapers(data.papers);
      setMessage(`Collected ${data.papers.length} papers.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Collection failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateNotes() {
    const selected = papers.filter((paper) => paper.selected);
    if (selected.length === 0) return;
    const confirmed = window.confirm(
      [
        `即将为 ${selected.length} 篇选中的论文生成 Obsidian 笔记。`,
        "如果目标 Markdown 文件已经存在，会被重新写入，可能覆盖你手工修改过的内容。",
        "确认继续生成吗？",
      ].join("\n\n")
    );
    if (!confirmed) return;
    setGenerating(true);
    setMessage(null);
    setNoteResult(null);
    try {
      const data = await generateSeedNotes({ papers: selected });
      setNoteResult(data);
      const failed = data.generated.filter((item) => item.error).length;
      const generated = data.generated.filter((item) => item.path).length;
      setMessage(
        failed
          ? `Generated ${generated} notes, ${failed} need attention. ${data.generated.find((item) => item.error)?.error || ""}`
          : `Generated ${generated} notes.`
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Note generation failed");
    } finally {
      setGenerating(false);
    }
  }

  async function handleAddToTable() {
    setAdding(true);
    setMessage(null);
    try {
      const selected = papers.filter((paper) => paper.selected);
      const data = await addPapersToLibrary({ papers: selected, source: "seed" });
      setMessage(`Added ${selected.length} selected papers to table. Library total: ${data.total}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Add to table failed");
    } finally {
      setAdding(false);
    }
  }

  function updatePaper(index: number, patch: Partial<SeedCandidate>) {
    setPapers((prev) =>
      prev.map((paper, i) => (i === index ? { ...paper, ...patch } : paper))
    );
  }

  function setAllSelected(selected: boolean) {
    setPapers((prev) => prev.map((paper) => ({ ...paper, selected })));
  }

  return (
    <div className="h-full min-h-0 flex flex-col bg-[var(--bg-primary)]">
      <div className="flex-shrink-0 border-b border-[var(--border)] px-4 py-3 lg:px-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-base font-semibold text-[var(--text-primary)]">
                {t("nav.seed")}
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Collect references or citations from a seed paper, filter VLA work, and generate Obsidian notes.
              </p>
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              {selectedCount} selected / {papers.length} collected
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 lg:grid-cols-[1.2fr_.8fr_.8fr_.6fr_.6fr_auto] lg:items-end">
            <Field label="Seed">
              <input
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder="2604.15483, pi0.7, DOI, or Semantic Scholar ID"
                className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
              />
            </Field>
            <Field label="Relation">
              <select
                value={relation}
                onChange={(e) => setRelation(e.target.value as SeedRelation)}
                className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1.5 text-xs outline-none"
              >
                <option value="references">References</option>
                <option value="citations">Citations</option>
                <option value="both">Both</option>
              </select>
            </Field>
            <Field label="Domain">
              <input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
              />
            </Field>
            <Field label="Max">
              <input
                type="number"
                min={1}
                max={200}
                value={maxPapers}
                onChange={(e) => setMaxPapers(Number(e.target.value))}
                className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none"
              />
            </Field>
            <Field label="Min score">
              <input
                type="number"
                min={0}
                max={10}
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none"
              />
            </Field>
            <button
              onClick={handleCollect}
              disabled={loading || !seed.trim()}
              className="col-span-2 rounded bg-[var(--accent-blue)] px-4 py-1.5 text-xs font-semibold text-[var(--bg-primary)] disabled:opacity-50 lg:col-span-1"
            >
              {loading ? "Collecting..." : "Collect"}
            </button>
          </div>

          {message && (
            <div className="rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              {message}
            </div>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-shrink-0 items-center justify-between border-b border-[var(--border)] px-4 py-2">
          <div className="text-xs text-[var(--text-secondary)]">
            {result?.seed.title || "No seed collected yet."}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setAllSelected(true)}
              disabled={papers.length === 0}
              className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-secondary)] disabled:opacity-50"
            >
              Select all
            </button>
            <button
              onClick={() => setAllSelected(false)}
              disabled={papers.length === 0}
              className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-secondary)] disabled:opacity-50"
            >
              Clear
            </button>
            <button
              onClick={handleAddToTable}
              disabled={adding || selectedCount === 0}
              className="rounded bg-[var(--accent-green)] px-3 py-1 text-xs font-semibold text-[var(--bg-primary)] disabled:opacity-50"
            >
              {adding ? "Adding..." : "Add to Table"}
            </button>
            <button
              onClick={handleGenerateNotes}
              disabled={generating || selectedCount === 0}
              className="rounded bg-[var(--accent-blue)] px-3 py-1 text-xs font-semibold text-[var(--bg-primary)] disabled:opacity-50"
            >
              {generating ? "Generating..." : "Generate Notes"}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[var(--bg-secondary)]">
              <tr>
                <Header className="w-10">Use</Header>
                <Header>Paper</Header>
                <Header>Rel</Header>
                <Header>Score</Header>
                <Header>Year</Header>
                <Header>arXiv</Header>
                <Header>Citekey</Header>
                <Header>Zotero URI</Header>
                <Header>Status</Header>
              </tr>
            </thead>
            <tbody>
              {papers.map((paper, index) => (
                <tr key={`${paper.semantic_scholar_id || paper.title}-${index}`} className="hover:bg-[var(--bg-secondary)]/70">
                  <Cell>
                    <input
                      type="checkbox"
                      checked={paper.selected}
                      onChange={(e) => updatePaper(index, { selected: e.target.checked })}
                    />
                  </Cell>
                  <Cell>
                    <div className="min-w-[320px] max-w-[560px]">
                      <a
                        href={paper.arxiv_id ? `https://arxiv.org/abs/${paper.arxiv_id}` : paper.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)]"
                      >
                        {paper.title}
                      </a>
                      <div className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                        {paper.authors.slice(0, 4).join(", ")}
                        {paper.authors.length > 4 ? " et al." : ""}
                      </div>
                      <div className="mt-1 flex max-w-[520px] flex-wrap gap-1">
                        {paper.matched_keywords.slice(0, 5).map((kw) => (
                          <span key={kw} className="rounded bg-[var(--bg-card)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                            {kw}
                          </span>
                        ))}
                      </div>
                    </div>
                  </Cell>
                  <Cell>{paper.relation}</Cell>
                  <Cell>
                    <span className={`font-semibold tabular-nums ${scoreTone(paper.vla_score)}`}>
                      {paper.vla_score}
                    </span>
                  </Cell>
                  <Cell>{paper.year || "-"}</Cell>
                  <Cell>
                    {paper.arxiv_id ? (
                      <a
                        href={`https://arxiv.org/abs/${paper.arxiv_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--accent-blue)]"
                      >
                        {paper.arxiv_id}
                      </a>
                    ) : (
                      <span className="text-[var(--text-secondary)]">-</span>
                    )}
                  </Cell>
                  <Cell>
                    <input
                      value={paper.citekey}
                      onChange={(e) => updatePaper(index, { citekey: e.target.value })}
                      placeholder="author2026paper"
                      className="w-44 rounded border border-[var(--border)] bg-[var(--bg-primary)] px-2 py-1 text-xs outline-none focus:border-[var(--accent-blue)]"
                    />
                  </Cell>
                  <Cell>
                    <input
                      value={paper.zotero_uri}
                      onChange={(e) => updatePaper(index, { zotero_uri: e.target.value })}
                      placeholder="zotero://select/library/items/..."
                      className="w-64 rounded border border-[var(--border)] bg-[var(--bg-primary)] px-2 py-1 text-xs outline-none focus:border-[var(--accent-blue)]"
                    />
                  </Cell>
                  <Cell>
                    <select
                      value={paper.status}
                      onChange={(e) => updatePaper(index, { status: e.target.value })}
                      className="rounded border border-[var(--border)] bg-[var(--bg-primary)] px-2 py-1 text-xs outline-none"
                    >
                      <option value="to-read">to-read</option>
                      <option value="reading">reading</option>
                      <option value="done">done</option>
                    </select>
                  </Cell>
                </tr>
              ))}
            </tbody>
          </table>
          {papers.length === 0 && (
            <div className="py-10 text-center text-sm text-[var(--text-secondary)]">
              Enter a seed paper and collect its literature graph.
            </div>
          )}
        </div>

        {noteResult && (
          <div className="max-h-40 flex-shrink-0 overflow-auto border-t border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-2 text-xs">
            {noteResult.generated.map((item) => (
              <div key={`${item.arxiv_id}-${item.title}`} className={item.error ? "text-[var(--accent-red)]" : "text-[var(--text-secondary)]"}>
                {item.error ? "Skipped" : "Generated"}: {item.title}
                {item.path ? ` -> ${item.path}` : ""}
                {item.error ? ` (${item.error})` : ""}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] text-[var(--text-secondary)]">
        {label}
      </span>
      {children}
    </label>
  );
}

function Header({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th className={`whitespace-nowrap border-b border-[var(--border)] px-3 py-2 font-semibold text-[var(--text-secondary)] ${className}`}>
      {children}
    </th>
  );
}

function Cell({ children }: { children: React.ReactNode }) {
  return (
    <td className="border-b border-[var(--border)] px-3 py-2 align-top">
      {children}
    </td>
  );
}

function scoreTone(score: number): string {
  if (score >= 8) return "text-[var(--accent-green)]";
  if (score >= 4) return "text-[var(--accent-orange)]";
  return "text-[var(--accent-red)]";
}
