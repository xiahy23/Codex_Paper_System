export function isArxivId(value?: string | null): boolean {
  const id = String(value || "").trim();
  return (
    /^\d{4}\.\d{4,5}(v\d+)?$/i.test(id) ||
    /^[a-z.-]+\/\d{7}(v\d+)?$/i.test(id)
  );
}

export function buildStablePaperId(input: {
  arxivId?: string | null;
  semanticScholarId?: string | null;
  doi?: string | null;
  title?: string | null;
}): string {
  const arxivId = String(input.arxivId || "").trim();
  if (arxivId) return arxivId;

  const semanticScholarId = String(input.semanticScholarId || "").trim();
  if (semanticScholarId) {
    return semanticScholarId.startsWith("s2:")
      ? semanticScholarId
      : `s2:${semanticScholarId}`;
  }

  const doi = String(input.doi || "").trim();
  if (doi) return `doi:${doi}`;

  const titleSlug = String(input.title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);

  return titleSlug ? `title:${titleSlug}` : "";
}
