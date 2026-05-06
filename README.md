# Codex Paper System

> 面向 Obsidian、Zotero 和 VLA / 具身智能文献管理的 Web 应用。

这个项目把“找论文 -> 人工筛选 -> 收藏/评分 -> 生成中文结构化笔记 -> 写入 Obsidian”串成一个可重复工作流。Web 应用使用 arXiv、Semantic Scholar 和手动录入来源获取论文，并通过 OpenAI-compatible Responses API 生成摘要、深度分析、语义筛选和论文笔记草稿。

## 核心功能

- Web `/papers`：浏览推荐论文、搜索论文、查看 AI 摘要/深度分析，并把值得读的论文加入正式表格。
- Web `/table`：正式论文库 Data Grid，支持搜索、domain/year/status/score 筛选、排序、阅读状态、收藏星标、手动分数、citekey、Zotero URI 和删除条目。
- Web `/table` 的 `Add Paper`：支持粘贴 arXiv 链接、arXiv ID、DOI、BibTeX / Better BibTeX，或手动填写标题、作者、摘要、年份、领域、分数、citekey 和 Zotero URI。
- Web `/seed`：从一篇种子论文收集 references/citations，筛选 VLA 相关文献，再加入表格或批量生成笔记。
- Web `/favorites`：管理表格或浏览页收藏的论文，并按文件夹整理。
- Web `/settings`：配置模型、API Key、Base URL、Responses API 兼容参数和研究领域。
- Obsidian 笔记：为表格中选中的论文下载 PDF、抽取正文、调用 AI 生成中文分点笔记，并写入配置的 vault。

## 环境要求

- Python 3.8+
- Node.js 20+
- Obsidian vault
- Zotero + Better BibTeX（推荐，用于 citekey 和 `zotero://select/...`）
- OpenAI API Key 或兼容 Responses API 的服务

## 安装

```bash
pip install -r requirements.txt

cd web
npm install
```

如果 Windows 上 `npm install` 因默认缓存目录权限失败，可以使用项目内缓存：

```bash
npm.cmd install --cache .npm-cache
```

## 配置

复制并编辑研究兴趣配置：

```bash
cp config.example.yaml config.yaml
```

重点调整：

- `vault_path`：Obsidian vault 路径
- `papers_dir`：论文笔记目录，例如 `VLA模型`
- `research_domains`：研究领域、关键词、arXiv 分类和优先级
- `semantic_scholar_api_key`：可选，用于降低 Semantic Scholar 429 风险

AI provider 配置保存在 `data/api_settings.json`，也可以在 Web `/settings` 页面填写。示例：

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

`config.yaml`、`data/api_settings.json`、`data/paper_library.json`、feedback/preferences/cache 等本地数据默认不会提交到 Git。

## 运行

```bash
cd web
npm run dev
```

打开 `http://localhost:3000`。

常用路径：

- `/papers`：搜索和浏览候选论文；只有点击加入表格后才进入正式论文库。
- `/table`：正式论文库；可手动改分、收藏、删除、编辑 citekey/Zotero URI，并批量生成 Obsidian 笔记。
- `/seed`：从种子论文扩展 references/citations。
- `/favorites`：收藏夹。
- `/settings`：模型和研究配置。

## 笔记生成

从 `/table` 勾选论文后点击 `Generate Obsidian Notes`。应用会：

1. 根据表格条目的 PDF/arXiv/DOI 信息定位论文。
2. 下载 PDF 到 `data/pdf_cache/`。
3. 抽取正文到 `data/pdf_text_cache/`。
4. 用当前 AI provider 生成中文、分点式笔记草稿。
5. 写入 `vault_path/papers_dir/...`，并把 `note_path` 写回表格。

为了避免误覆盖，生成笔记前会弹窗确认；如果条目已有 `note_path`，确认文案会明确提示可能覆盖你手动修改过的 Markdown。

笔记 frontmatter 包含 Dataview/Zotero 友好的字段，例如 `type`、`domain`、`year`、`score`、`citekey`、`zotero_uri`、`arxiv_url`、`pdf_url` 和 `tags`。

## 验证

```bash
cd web
npm run lint
npm run build
```

Python 脚本语法检查：

```bash
cd ..
python -m py_compile tools/search_arxiv.py tools/extract_images.py paper-analyze/scripts/generate_note.py paper-analyze/scripts/extract_pdf_text.py
```
