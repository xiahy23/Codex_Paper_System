# evil-read-arxiv Web

Next.js 16 paper recommendation app using an OpenAI-compatible Responses API for summaries, deep analysis, semantic filtering, and preference updates.

## Stack

| Layer | Tech |
|------|------|
| Framework | Next.js 16 App Router |
| Frontend | React 19, TypeScript 5 |
| Table | TanStack Table |
| Styling | TailwindCSS 4 + CSS variables |
| AI | OpenAI SDK / Responses API |
| Backend bridge | Python subprocess calling `search_arxiv.py` |
| Storage | JSON cache + YAML config |

## Routes

| Route | Purpose |
|------|---------|
| `/papers` | Recommendations, search, deep analysis, feedback learning, and manual add-to-table |
| `/table` | Curated paper-library data grid with domain/year/score filters, favorite star, manual score editing, read checkbox, status, citekey/Zotero URI, note generation, and delete |
| `/seed` | Collect references/citations from pi0.7 or another seed paper, select candidates, add them to the table, and generate notes |
| `/favorites` | Favorite papers and folders |
| `/settings` | Model, API key, base URL, and research interests |

## API Configuration

Recommended `../data/api_settings.json`:

```json
{
  "provider": "openai-compatible",
  "model": "gpt-5.4-mini",
  "api_key": "YOUR_OPENAI_API_KEY",
  "base_url": "https://api.openai.com/v1"
}
```

Environment variables are also supported:

```bash
OPENAI_API_KEY=your-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-5.4-mini
```

## Run

```bash
cd web
npm install
npm run dev
```

Production checks:

```bash
npm run lint
npm run build
```

## Key Files

- `src/lib/ai.ts`: unified AI provider wrapper for Responses API text and structured JSON output.
- `../tools/search_arxiv.py`: arXiv/Semantic Scholar search and scoring bridge used by `/papers`.
- `../tools/extract_images.py`: optional arXiv image extraction helper.
- `../paper-analyze/scripts/extract_pdf_text.py`: downloads PDFs and extracts text for AI note drafting.
- `src/app/api/papers/route.ts`: paper search and batch summaries.
- `src/app/api/papers/filter/route.ts`: semantic filtering.
- `src/app/api/papers/[id]/analyze/route.ts`: deep paper analysis.
- `src/app/api/library/route.ts`: curated library add/update API.
- `src/app/api/library/generate-notes/route.ts`: generate Obsidian notes for selected library rows.
- `src/app/api/papers/table/route.ts`: curated table data source.
- `src/app/table/page.tsx`: TanStack Table grid.
- `src/app/api/seed/collect/route.ts`: seed-paper references/citations collection.
- `src/app/seed/page.tsx`: pi0.7 / seed-paper literature graph page.
