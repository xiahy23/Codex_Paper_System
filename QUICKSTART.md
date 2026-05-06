# Quickstart

## 1. Install Dependencies

```bash
pip install -r requirements.txt

cd web
npm install
```

Windows npm cache permission workaround:

```bash
npm.cmd install --cache .npm-cache
```

## 2. Configure Research Interests

```bash
cp config.example.yaml config.yaml
```

Edit `config.yaml`:

- `vault_path`: your Obsidian vault
- `papers_dir`: where paper notes should live, for example `VLA模型`
- `research_domains`: VLA / embodied AI keywords and priorities
- `semantic_scholar_api_key`: optional

## 3. Configure AI

Create `data/api_settings.json`, or fill the same fields in `/settings`:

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

## 4. Start Web

```bash
cd web
npm run dev
```

Open `http://localhost:3000`.

Use:

- `/papers` for browsing/searching candidates and adding good papers to the table.
- `/table` for the curated paper list, favorite stars, manual scores, read/status tracking, citekey/Zotero URI editing, deletion, and Obsidian note generation.
- `/seed` for collecting seed-paper references/citations and adding selected candidates to the table.
- `/favorites` for organizing favorited papers.
- `/settings` to edit model and research domains.

## 5. Generate Notes

In `/table`, select rows and click `Generate Obsidian Notes`. Confirm the overwrite warning, then the app downloads PDFs, extracts text, asks the configured AI provider for a Chinese bullet-point note draft, writes Markdown into your vault, and records `note_path` back into the table.
