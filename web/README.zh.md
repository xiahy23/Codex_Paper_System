# evil-read-arxiv Web

基于 Next.js 16 的论文推荐 Web 应用，使用 OpenAI-compatible Responses API 生成摘要、深度分析、语义筛选和偏好更新。

## 技术栈

| 层级 | 技术 |
|------|------|
| 框架 | Next.js 16 App Router |
| 前端 | React 19, TypeScript 5 |
| 表格 | TanStack Table |
| 样式 | TailwindCSS 4 + CSS Variables |
| AI | OpenAI SDK / Responses API |
| 后端桥接 | Python 子进程调用 `search_arxiv.py` |
| 存储 | JSON cache + YAML config |

## 页面

| 页面 | 说明 |
|------|------|
| `/papers` | 推荐论文浏览、搜索、深度分析、反馈学习，可手动加入表格 |
| `/table` | 人工挑选后的论文库 Data Grid，支持 domain/year/score 筛选排序、收藏星标、手动分数、read 勾选、status、citekey/Zotero URI、笔记生成和删除 |
| `/seed` | 输入 pi0.7/arXiv ID，收集 references/citations，勾选候选论文后加入表格或生成笔记 |
| `/favorites` | 收藏论文和文件夹管理 |
| `/settings` | 模型、API Key、Base URL、研究兴趣配置 |

## 配置 API

推荐在项目根目录的 `data/api_settings.json` 中配置：

```json
{
  "provider": "openai-compatible",
  "model": "gpt-5.4-mini",
  "api_key": "YOUR_OPENAI_API_KEY",
  "base_url": "https://api.openai.com/v1"
}
```

也支持环境变量：

```bash
OPENAI_API_KEY=your-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-5.4-mini
```

## 运行

```bash
cd web
npm install
npm run dev
```

生产验证：

```bash
npm run lint
npm run build
```

## 数据目录

数据位于项目根目录 `data/`：

- `papers_cache/`：论文列表和摘要缓存
- `analysis_cache/`：深度分析缓存
- `paper_images/`：论文插图
- `pdf_cache/`：自动下载的论文 PDF
- `pdf_text_cache/`：从 PDF 抽取出的正文文本，供 AI 生成简约笔记正文
- `paper_library.json`：人工挑选后的表格论文库
- `feedback.json`：用户反馈
- `preferences.json`：偏好权重
- `api_settings.json`：AI provider 配置

## 实现要点

- `src/lib/ai.ts`：统一 AI provider，封装 Responses API 文本和结构化 JSON 输出。
- `../tools/search_arxiv.py`：`/papers` 使用的 arXiv/Semantic Scholar 搜索和评分桥接脚本。
- `../tools/extract_images.py`：可选的 arXiv 论文图片提取脚本。
- `src/app/api/papers/route.ts`：论文搜索和批量摘要。
- `src/app/api/papers/filter/route.ts`：AI 语义筛选。
- `src/app/api/papers/[id]/analyze/route.ts`：单篇论文深度分析。
- `src/app/api/library/route.ts`：人工论文库新增和更新 API。
- `src/app/api/library/generate-notes/route.ts`：为表格中选中的论文生成 Obsidian 笔记。
- `src/app/api/papers/table/route.ts`：Data Grid 数据源，读取人工论文库。
- `src/app/table/page.tsx`：TanStack Table 表格视图。
- `src/app/api/seed/collect/route.ts`：种子论文 references/citations 收集。
- `src/app/seed/page.tsx`：pi0.7 / seed paper 引文网络页面。
- `../paper-analyze/scripts/extract_pdf_text.py`：下载 PDF 并抽取正文文本，生成笔记前自动调用。
