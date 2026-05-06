"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  addPapersToLibrary,
  deleteLibraryPaper,
  fetchPaperTable,
  generateLibraryNotes,
  resolveManualPaper,
  updateLibraryPaper,
} from "@/lib/api";
import type { LibraryPaperPatch, ManualPaperInput, PaperTableRow, SeedNoteResult } from "@/lib/types";
import { useLanguage } from "@/components/LanguageContext";

const EMPTY_MANUAL_FORM: ManualPaperInput = {
  source: "",
  title: "",
  authors: "",
  abstract: "",
  score: null,
  year: null,
  venue: "",
  arxiv_id: "",
  doi: "",
  url: "",
  pdf_url: "",
  domain: "",
  citekey: "",
  zotero_uri: "",
  status: "to-read",
};

export default function TablePage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<PaperTableRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("all");
  const [year, setYear] = useState("all");
  const [status, setStatus] = useState("all");
  const [minScore, setMinScore] = useState("0");
  const [showAddPaper, setShowAddPaper] = useState(false);
  const [manualForm, setManualForm] = useState<ManualPaperInput>(EMPTY_MANUAL_FORM);
  const [manualPreview, setManualPreview] = useState<PaperTableRow | null>(null);
  const [manualWarnings, setManualWarnings] = useState<string[]>([]);
  const [manualError, setManualError] = useState<string | null>(null);
  const [resolvingManual, setResolvingManual] = useState(false);
  const [addingManual, setAddingManual] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "score", desc: true },
  ]);

  const reload = useCallback(() => {
    setLoading(true);
    fetchPaperTable()
      .then((data) => setRows(data.papers))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const domains = useMemo(
    () => Array.from(new Set(rows.map((p) => p.matched_domain).filter(Boolean))).sort(),
    [rows]
  );

  const years = useMemo(
    () =>
      Array.from(new Set(rows.map((p) => p.year).filter(Boolean) as number[]))
        .sort((a, b) => b - a),
    [rows]
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = Number(minScore) || 0;

    return rows.filter((paper) => {
      if (domain !== "all" && paper.matched_domain !== domain) return false;
      if (year !== "all" && String(paper.year) !== year) return false;
      if (status !== "all" && (paper.status || "to-read") !== status) return false;
      if (paper.scores.recommendation < min) return false;
      if (!q) return true;

      const haystack = [
        paper.title,
        paper.summary,
        paper.matched_domain,
        paper.authors.join(" "),
        paper.matched_keywords.join(" "),
        paper.categories.join(" "),
        paper.citekey || "",
      ].join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }, [domain, minScore, query, rows, status, year]);

  const selectedVisibleCount = filteredRows.filter((paper) => selected.has(paper.arxiv_id)).length;

  const patchPaper = useCallback(async (arxivId: string, patch: LibraryPaperPatch) => {
    setRows((prev) =>
      prev.map((paper) => (paper.arxiv_id === arxivId ? applyPaperPatch(paper, patch) : paper))
    );
    try {
      const result = await updateLibraryPaper(arxivId, patch);
      setRows((prev) =>
        prev.map((paper) => (paper.arxiv_id === arxivId ? result.paper : paper))
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Update failed");
      reload();
    }
  }, [reload]);

  const toggleSelected = useCallback((arxivId: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(arxivId);
      else next.delete(arxivId);
      return next;
    });
  }, []);

  const toggleAllVisible = useCallback((checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const paper of filteredRows) {
        if (checked) next.add(paper.arxiv_id);
        else next.delete(paper.arxiv_id);
      }
      return next;
    });
  }, [filteredRows]);

  function openAddPaper() {
    const fallbackDomain = domain !== "all"
      ? domain
      : domains[0] || rows[0]?.matched_domain || "VLA模型";
    setManualForm({ ...EMPTY_MANUAL_FORM, domain: fallbackDomain });
    setManualPreview(null);
    setManualWarnings([]);
    setManualError(null);
    setShowAddPaper(true);
  }

  function updateManualForm(patch: Partial<ManualPaperInput>) {
    setManualForm((prev) => ({ ...prev, ...patch }));
    setManualPreview(null);
    setManualWarnings([]);
    setManualError(null);
  }

  async function resolveCurrentManualForm(): Promise<PaperTableRow | null> {
    setResolvingManual(true);
    setManualError(null);
    try {
      const result = await resolveManualPaper(manualForm);
      setManualPreview(result.paper);
      setManualWarnings(result.warnings);
      return result.paper;
    } catch (error) {
      setManualError(error instanceof Error ? error.message : "Resolve failed");
      return null;
    } finally {
      setResolvingManual(false);
    }
  }

  async function handleAddManualPaper() {
    setAddingManual(true);
    setManualError(null);
    try {
      const paper = manualPreview || await resolveCurrentManualForm();
      if (!paper) return;
      const result = await addPapersToLibrary({ papers: [paper], source: "manual" });
      setMessage(`Added paper to table. Library total: ${result.total}.`);
      setSelected((prev) => {
        const next = new Set(prev);
        next.add(paper.arxiv_id);
        return next;
      });
      setShowAddPaper(false);
      reload();
    } catch (error) {
      setManualError(error instanceof Error ? error.message : "Add failed");
    } finally {
      setAddingManual(false);
    }
  }

  const handleDeletePaper = useCallback(async (paper: PaperTableRow) => {
    const confirmed = window.confirm(
      `Delete "${paper.title}" from the paper table?\n\nThis removes the library entry but does not delete the Obsidian note file.`
    );
    if (!confirmed) return;

    try {
      await deleteLibraryPaper(paper.arxiv_id);
      setRows((prev) => prev.filter((item) => item.arxiv_id !== paper.arxiv_id));
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(paper.arxiv_id);
        return next;
      });
      setMessage(`Deleted "${paper.title}" from the table.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed");
    }
  }, []);

  async function handleGenerateNotes() {
    const arxivIds = Array.from(selected);
    if (arxivIds.length === 0) return;
    const selectedRows = rows.filter((paper) => selected.has(paper.arxiv_id));
    const existingNotes = selectedRows.filter((paper) => paper.note_path).length;
    const confirmed = window.confirm(
      [
        `即将为 ${arxivIds.length} 篇论文生成 Obsidian 笔记。`,
        existingNotes > 0
          ? `其中 ${existingNotes} 篇已经有 note_path，重新生成会覆盖对应 Markdown 文件，可能覆盖你手工修改过的内容。`
          : "如果目标 Markdown 文件已经存在，也会被重新写入。",
        "确认继续生成吗？",
      ].join("\n\n")
    );
    if (!confirmed) return;
    setGenerating(true);
    setMessage(null);
    try {
      const result: SeedNoteResult = await generateLibraryNotes(arxivIds);
      const failed = result.generated.filter((item) => item.error).length;
      const generated = result.generated.filter((item) => item.path).length;
      setMessage(
        failed
          ? `Generated ${generated} notes, ${failed} need attention. ${result.generated.find((item) => item.error)?.error || ""}`
          : `Generated ${generated} notes.`
      );
      reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Note generation failed");
    } finally {
      setGenerating(false);
    }
  }

  const columns = useMemo<ColumnDef<PaperTableRow>[]>(
    () => [
      {
        id: "select",
        enableSorting: false,
        header: () => (
          <input
            type="checkbox"
            checked={filteredRows.length > 0 && selectedVisibleCount === filteredRows.length}
            onChange={(e) => toggleAllVisible(e.target.checked)}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            checked={selected.has(row.original.arxiv_id)}
            onChange={(e) => toggleSelected(row.original.arxiv_id, e.target.checked)}
          />
        ),
      },
      {
        id: "favorite",
        header: "Fav",
        enableSorting: false,
        cell: ({ row }) => {
          const paper = row.original;
          const favorited = paper.feedback === "like";
          return (
            <button
              type="button"
              aria-label={favorited ? "Remove from favorites" : "Add to favorites"}
              title={favorited ? "Remove from favorites" : "Add to favorites"}
              onClick={() => patchPaper(paper.arxiv_id, { feedback: favorited ? null : "like" })}
              className={`h-7 w-7 rounded border text-base leading-none transition-colors ${
                favorited
                  ? "border-[var(--accent-orange)]/60 bg-[var(--accent-orange)]/10 text-[var(--accent-orange)]"
                  : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--accent-orange)]/60 hover:text-[var(--accent-orange)]"
              }`}
            >
              {favorited ? "★" : "☆"}
            </button>
          );
        },
      },
      {
        id: "read",
        header: "Read",
        accessorKey: "read",
        cell: ({ row }) => (
          <input
            type="checkbox"
            checked={!!row.original.read}
            onChange={(e) =>
              patchPaper(row.original.arxiv_id, {
                read: e.target.checked,
                status: e.target.checked ? "done" : row.original.status || "to-read",
              })
            }
          />
        ),
      },
      {
        id: "title",
        header: "Paper",
        accessorKey: "title",
        cell: ({ row }) => {
          const paper = row.original;
          return (
            <div className="min-w-[320px] max-w-[560px]">
              <a
                href={paper.arxiv_url || paper.pdf_url}
                target="_blank"
                rel="noreferrer"
                className="text-[var(--text-primary)] hover:text-[var(--accent-blue)] font-medium leading-snug line-clamp-2"
              >
                {paper.title}
              </a>
              <div className="mt-1 text-[11px] text-[var(--text-secondary)] truncate">
                {paper.authors.slice(0, 3).join(", ")}
                {paper.authors.length > 3 ? " et al." : ""}
              </div>
              {paper.note_path && (
                <div className="mt-1 truncate text-[10px] text-[var(--accent-green)]">
                  Note: {paper.note_path}
                </div>
              )}
              {paper.note_error && (
                <div className="mt-1 truncate text-[10px] text-[var(--accent-red)]">
                  {paper.note_error}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: "domain",
        header: "Domain",
        accessorKey: "matched_domain",
        cell: ({ getValue }) => (
          <span className="inline-flex max-w-[150px] rounded border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--accent-blue)] truncate">
            {String(getValue() || "-")}
          </span>
        ),
      },
      {
        id: "year",
        header: "Year",
        accessorKey: "year",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{String(getValue() || "-")}</span>
        ),
      },
      {
        id: "score",
        header: "Score",
        accessorFn: (row) => row.scores.recommendation,
        cell: ({ row }) => (
          <ScoreInput
            key={`${row.original.arxiv_id}-${row.original.scores.recommendation}`}
            paper={row.original}
            onCommit={(score) =>
              patchPaper(row.original.arxiv_id, {
                scores: {
                  ...row.original.scores,
                  recommendation: score,
                },
              })
            }
          />
        ),
      },
      {
        id: "status",
        header: "Status",
        accessorKey: "status",
        cell: ({ row }) => (
          <select
            value={row.original.status || "to-read"}
            onChange={(e) => patchPaper(row.original.arxiv_id, { status: e.target.value })}
            className="rounded border border-[var(--border)] bg-[var(--bg-primary)] px-2 py-1 text-xs outline-none"
          >
            <option value="to-read">to-read</option>
            <option value="reading">reading</option>
            <option value="done">done</option>
          </select>
        ),
      },
      {
        id: "citekey",
        header: "Citekey",
        accessorKey: "citekey",
        cell: ({ row }) => (
          <input
            value={row.original.citekey || ""}
            onChange={(e) => patchPaper(row.original.arxiv_id, { citekey: e.target.value })}
            placeholder="citekey"
            className="w-40 rounded border border-[var(--border)] bg-[var(--bg-primary)] px-2 py-1 text-xs outline-none focus:border-[var(--accent-blue)]"
          />
        ),
      },
      {
        id: "zotero",
        header: "Zotero",
        accessorKey: "zotero_uri",
        cell: ({ row }) => (
          <input
            value={row.original.zotero_uri || ""}
            onChange={(e) => patchPaper(row.original.arxiv_id, { zotero_uri: e.target.value })}
            placeholder="zotero://select/..."
            className="w-52 rounded border border-[var(--border)] bg-[var(--bg-primary)] px-2 py-1 text-xs outline-none focus:border-[var(--accent-blue)]"
          />
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <button
            onClick={() => handleDeletePaper(row.original)}
            className="rounded border border-[var(--accent-red)]/50 px-2 py-1 text-[11px] font-semibold text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10"
          >
            Delete
          </button>
        ),
      },
      {
        id: "keywords",
        header: "Keywords",
        accessorFn: (row) => row.matched_keywords.join(", "),
        cell: ({ row }) => (
          <div className="flex max-w-[260px] flex-wrap gap-1">
            {row.original.matched_keywords.slice(0, 4).map((kw) => (
              <span
                key={kw}
                className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]"
              >
                {kw}
              </span>
            ))}
          </div>
        ),
      },
    ],
    [
      filteredRows.length,
      handleDeletePaper,
      patchPaper,
      selected,
      selectedVisibleCount,
      toggleAllVisible,
      toggleSelected,
    ]
  );

  // TanStack Table intentionally returns callback-heavy objects; this warning is
  // about React Compiler memoization, not a runtime issue for this table.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: filteredRows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[var(--accent-blue)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center text-[var(--accent-red)]">
        {error}
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 flex flex-col bg-[var(--bg-primary)]">
      <div className="flex-shrink-0 border-b border-[var(--border)] px-4 py-3 lg:px-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h1 className="text-base font-semibold text-[var(--text-primary)]">
                {t("nav.table")}
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                {filteredRows.length} / {rows.length} papers · {selected.size} selected
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={openAddPaper}
                className="rounded border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-blue)]"
              >
                Add Paper
              </button>
              <button
                onClick={handleGenerateNotes}
                disabled={generating || selected.size === 0}
                className="rounded bg-[var(--accent-green)] px-3 py-1.5 text-xs font-semibold text-[var(--bg-primary)] disabled:opacity-50"
              >
                {generating ? "Generating..." : "Generate Obsidian Notes"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 lg:flex lg:items-center">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, author, keyword, citekey"
              className="col-span-2 lg:w-72 rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
            />
            <select value={domain} onChange={(e) => setDomain(e.target.value)} className="rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1.5 text-xs outline-none">
              <option value="all">All domains</option>
              {domains.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1.5 text-xs outline-none">
              <option value="all">All years</option>
              {years.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1.5 text-xs outline-none">
              <option value="all">All status</option>
              <option value="to-read">to-read</option>
              <option value="reading">reading</option>
              <option value="done">done</option>
            </select>
            <select value={minScore} onChange={(e) => setMinScore(e.target.value)} className="rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1.5 text-xs outline-none">
              <option value="0">Score {">="} 0</option>
              <option value="5">Score {">="} 5</option>
              <option value="7">Score {">="} 7</option>
              <option value="8">Score {">="} 8</option>
            </select>
          </div>

          {message && (
            <div className="rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              {message}
            </div>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[var(--bg-secondary)]">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="whitespace-nowrap border-b border-[var(--border)] px-3 py-2 font-semibold text-[var(--text-secondary)]">
                    {header.isPlaceholder ? null : header.column.getCanSort() ? (
                      <button onClick={header.column.getToggleSortingHandler()} className="flex items-center gap-1 hover:text-[var(--text-primary)]">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <span className="w-3 text-[10px]">
                          {{ asc: "↑", desc: "↓" }[header.column.getIsSorted() as string] ?? ""}
                        </span>
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--border)] hover:bg-[var(--bg-secondary)]/70">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="border-b border-[var(--border)] px-3 py-2 align-top">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {table.getRowModel().rows.length === 0 && (
          <div className="py-10 text-center text-sm text-[var(--text-secondary)]">
            No selected papers yet. Add papers from /papers or /seed.
          </div>
        )}
      </div>

      {showAddPaper && (
        <AddPaperModal
          form={manualForm}
          domains={domains}
          preview={manualPreview}
          warnings={manualWarnings}
          error={manualError}
          resolving={resolvingManual}
          adding={addingManual}
          onChange={updateManualForm}
          onClose={() => setShowAddPaper(false)}
          onResolve={resolveCurrentManualForm}
          onAdd={handleAddManualPaper}
        />
      )}
    </div>
  );
}

function AddPaperModal({
  form,
  domains,
  preview,
  warnings,
  error,
  resolving,
  adding,
  onChange,
  onClose,
  onResolve,
  onAdd,
}: {
  form: ManualPaperInput;
  domains: string[];
  preview: PaperTableRow | null;
  warnings: string[];
  error: string | null;
  resolving: boolean;
  adding: boolean;
  onChange: (patch: Partial<ManualPaperInput>) => void;
  onClose: () => void;
  onResolve: () => void;
  onAdd: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-3 py-4">
      <div className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Add paper</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Paste an arXiv link, DOI, BibTeX, or fill metadata manually.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          <div className="grid gap-3">
            <label className="block">
              <span className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                Source
              </span>
              <textarea
                value={form.source || ""}
                onChange={(e) => onChange({ source: e.target.value })}
                rows={4}
                placeholder="https://arxiv.org/abs/2604.15483, DOI, or Better BibTeX entry"
                className="w-full resize-y rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-2 text-xs outline-none focus:border-[var(--accent-blue)]"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <ManualField label="Domain">
                <input
                  list="manual-paper-domains"
                  value={form.domain || ""}
                  onChange={(e) => onChange({ domain: e.target.value })}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
                <datalist id="manual-paper-domains">
                  {domains.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </ManualField>
              <ManualField label="Status">
                <select
                  value={form.status || "to-read"}
                  onChange={(e) => onChange({ status: e.target.value })}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none"
                >
                  <option value="to-read">to-read</option>
                  <option value="reading">reading</option>
                  <option value="done">done</option>
                </select>
              </ManualField>
              <ManualField label="Year">
                <input
                  type="number"
                  min={1900}
                  max={2100}
                  value={form.year ?? ""}
                  onChange={(e) => onChange({ year: e.target.value ? Number(e.target.value) : null })}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
              <ManualField label="Score">
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.1}
                  value={form.score ?? ""}
                  onChange={(e) => onChange({ score: e.target.value ? clampScore(Number(e.target.value)) : null })}
                  placeholder="0-10"
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
            </div>

            <ManualField label="Title">
              <input
                value={form.title || ""}
                onChange={(e) => onChange({ title: e.target.value })}
                className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
              />
            </ManualField>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <ManualField label="Authors">
                <input
                  value={form.authors || ""}
                  onChange={(e) => onChange({ authors: e.target.value })}
                  placeholder="Separate authors with semicolons"
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
              <ManualField label="Venue">
                <input
                  value={form.venue || ""}
                  onChange={(e) => onChange({ venue: e.target.value })}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <ManualField label="arXiv ID">
                <input
                  value={form.arxiv_id || ""}
                  onChange={(e) => onChange({ arxiv_id: e.target.value })}
                  placeholder="2604.15483"
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
              <ManualField label="DOI">
                <input
                  value={form.doi || ""}
                  onChange={(e) => onChange({ doi: e.target.value })}
                  placeholder="10.xxxx/xxxxx"
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <ManualField label="Paper URL">
                <input
                  value={form.url || ""}
                  onChange={(e) => onChange({ url: e.target.value })}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
              <ManualField label="PDF URL">
                <input
                  value={form.pdf_url || ""}
                  onChange={(e) => onChange({ pdf_url: e.target.value })}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <ManualField label="Better BibTeX citekey">
                <input
                  value={form.citekey || ""}
                  onChange={(e) => onChange({ citekey: e.target.value })}
                  placeholder="author2026paper"
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
              <ManualField label="Zotero URI">
                <input
                  value={form.zotero_uri || ""}
                  onChange={(e) => onChange({ zotero_uri: e.target.value })}
                  placeholder="zotero://select/library/items/..."
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-blue)]"
                />
              </ManualField>
            </div>

            <ManualField label="Abstract">
              <textarea
                value={form.abstract || ""}
                onChange={(e) => onChange({ abstract: e.target.value })}
                rows={4}
                className="w-full resize-y rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-2.5 py-2 text-xs outline-none focus:border-[var(--accent-blue)]"
              />
            </ManualField>

            {error && (
              <div className="rounded border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 px-3 py-2 text-xs text-[var(--accent-red)]">
                {error}
              </div>
            )}

            {warnings.length > 0 && (
              <div className="rounded border border-[var(--accent-orange)]/40 bg-[var(--accent-orange)]/10 px-3 py-2 text-xs text-[var(--text-secondary)]">
                {warnings.join(" ")}
              </div>
            )}

            {preview && (
              <div className="rounded border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-xs">
                <div className="font-semibold text-[var(--text-primary)] line-clamp-2">
                  {preview.title}
                </div>
                <div className="mt-1 text-[var(--text-secondary)]">
                  {preview.authors.slice(0, 4).join(", ")}
                  {preview.authors.length > 4 ? " et al." : ""}
                </div>
                <div className="mt-1 text-[var(--text-secondary)]">
                  ID: {preview.arxiv_id} | Domain: {preview.matched_domain} | Year: {preview.year || "-"} | Score: {preview.scores.recommendation.toFixed(1)}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] px-4 py-3">
          <button
            onClick={onClose}
            disabled={resolving || adding}
            className="rounded border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onResolve}
            disabled={resolving || adding}
            className="rounded border border-[var(--accent-blue)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-blue)] disabled:opacity-50"
          >
            {resolving ? "Resolving..." : "Resolve metadata"}
          </button>
          <button
            onClick={onAdd}
            disabled={resolving || adding}
            className="rounded bg-[var(--accent-green)] px-3 py-1.5 text-xs font-semibold text-[var(--bg-primary)] disabled:opacity-50"
          >
            {adding ? "Adding..." : "Add to table"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ManualField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] text-[var(--text-secondary)]">
        {label}
      </span>
      {children}
    </label>
  );
}

function ScoreInput({
  paper,
  onCommit,
}: {
  paper: PaperTableRow;
  onCommit: (score: number) => void;
}) {
  const score = paper.scores.recommendation;
  const [draft, setDraft] = useState(score.toFixed(1));

  function commit() {
    const nextScore = clampScore(Number(draft));
    setDraft(nextScore.toFixed(1));
    if (nextScore !== score) onCommit(nextScore);
  }

  return (
    <input
      type="number"
      min={0}
      max={10}
      step={0.1}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(score.toFixed(1));
      }}
      className={`w-16 rounded border border-[var(--border)] bg-[var(--bg-primary)] px-2 py-1 text-xs font-semibold tabular-nums outline-none focus:border-[var(--accent-blue)] ${scoreTone(clampScore(Number(draft)))}`}
    />
  );
}

function applyPaperPatch(paper: PaperTableRow, patch: LibraryPaperPatch): PaperTableRow {
  const { feedback, ...rowPatch } = patch;
  const next: PaperTableRow = {
    ...paper,
    ...rowPatch,
    scores: patch.scores ? { ...paper.scores, ...patch.scores } : paper.scores,
  };

  if (Object.prototype.hasOwnProperty.call(patch, "feedback")) {
    if (feedback) {
      next.feedback = feedback;
    } else {
      delete next.feedback;
    }
  }

  return next;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(10, Math.max(0, Math.round(value * 10) / 10));
}

function scoreTone(score: number): string {
  if (score >= 8) return "text-[var(--accent-green)]";
  if (score >= 6) return "text-[var(--accent-orange)]";
  return "text-[var(--accent-red)]";
}
