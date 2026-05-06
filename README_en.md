# Codex Paper System

> A Web app for Obsidian/Zotero-centered VLA and embodied AI paper workflows.

The app connects paper discovery, manual curation, favorites, scoring, Chinese structured note drafting, and Obsidian writing into one repeatable workflow. It uses arXiv, Semantic Scholar, seed-paper citation graphs, and manual paper input, then calls an OpenAI-compatible Responses API for summaries, deep analysis, semantic filtering, and note drafts.

## Features

- Web `/papers`: browse recommendations, search papers, view AI summaries/deep analysis, and add selected papers to the curated table.
- Web `/table`: curated paper Data Grid with search, domain/year/status/score filters, sorting, read status, favorite star, manually editable score, citekey, Zotero URI, note generation, and delete.
- Web `/table` `Add Paper`: paste an arXiv URL/ID, DOI, BibTeX / Better BibTeX, or manually enter title, authors, abstract, year, domain, score, citekey, and Zotero URI.
- Web `/seed`: collect references/citations from a seed paper, filter VLA-related candidates, add them to the table, or generate notes.
- Web `/favorites`: organize favorited papers into folders.
- Web `/settings`: configure model, API key, base URL, Responses API options, and research domains.
- Obsidian notes: download PDFs, extract paper text, ask the configured AI provider for Chinese bullet-point note drafts, and write Markdown into the configured vault.

## Requirements

- Python 3.8+
- Node.js 20+
- Obsidian vault
- Zotero + Better BibTeX recommended for citekeys and `zotero://select/...`
- OpenAI API key or a compatible Responses API service

## Install

```bash
pip install -r requirements.txt

cd web
npm install
```

On Windows, if the default npm cache directory has permission issues:

```bash
npm.cmd install --cache .npm-cache
```

## Configure

```bash
cp config.example.yaml config.yaml
```

Edit:

- `vault_path`: Obsidian vault path
- `papers_dir`: note directory, for example `VLA模型`
- `research_domains`: domains, keywords, arXiv categories, and priorities
- `semantic_scholar_api_key`: optional, helps reduce Semantic Scholar 429s

AI provider settings live in `data/api_settings.json` or can be edited in Web `/settings`:

```json
{
  "provider": "rightcode",
  "model": "gpt-5.5",
  "api_key": "YOUR_API_KEY",
  "base_url": "https://right.codes/codex/v1",
  "wire_api": "responses",
  "requires_openai_auth": true,
  "model_reasoning_effort": "xhigh",
  "model_verbosity": "high",
  "disable_response_storage": true,
  "max_tokens": 6000
}
```

Local config and data files such as `config.yaml`, `data/api_settings.json`, `data/paper_library.json`, feedback, preferences, and caches are git-ignored.

## Run

```bash
cd web
npm run dev
```

Open `http://localhost:3000`.

Routes:

- `/papers`: browse/search candidate papers. Papers enter the curated library only after you add them.
- `/table`: curated paper library with manual scoring, favorites, deletion, citekey/Zotero URI editing, and batch note generation.
- `/seed`: expand a seed paper through references/citations.
- `/favorites`: favorite folders.
- `/settings`: model and research configuration.

## Note Generation

Select papers in `/table` and click `Generate Obsidian Notes`. The app will:

1. Resolve each table row's PDF/arXiv/DOI metadata.
2. Download PDFs into `data/pdf_cache/`.
3. Extract full text into `data/pdf_text_cache/`.
4. Generate a Chinese bullet-point note draft with the configured AI provider.
5. Write Markdown into `vault_path/papers_dir/...` and update each row's `note_path`.

The app asks for confirmation before writing notes. If any selected row already has `note_path`, the confirmation text explicitly warns that Markdown files may be overwritten.

Generated frontmatter includes Dataview/Zotero-friendly fields such as `type`, `domain`, `year`, `score`, `citekey`, `zotero_uri`, `arxiv_url`, `pdf_url`, and `tags`.

## Verify

```bash
cd web
npm run lint
npm run build
```

Python syntax check:

```bash
cd ..
python -m py_compile tools/search_arxiv.py tools/extract_images.py paper-analyze/scripts/generate_note.py paper-analyze/scripts/extract_pdf_text.py
```
