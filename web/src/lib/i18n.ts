export type Language = "zh" | "en";

const translations: Record<Language, Record<string, string>> = {
  zh: {
    // Nav
    "nav.papers": "论文",
    "nav.table": "表格",
    "nav.seed": "引文",
    "nav.favorites": "收藏",
    "nav.settings": "设置",

    // Paper card sections
    "paper.coreContribution": "核心贡献",
    "paper.innovation": "创新点",
    "paper.methodSummary": "方法概要",
    "paper.keyResults": "关键结果",
    "paper.deepDive": "深入了解",
    "paper.loadingAnalysis": "正在分析...",

    // Feedback buttons
    "feedback.like": "喜欢",
    "feedback.neutral": "一般",
    "feedback.dislike": "不感兴趣",
    "feedback.viewOriginal": "原文",

    // Papers page
    "papers.today": "今天",
    "papers.thisWeek": "最近一周",
    "papers.thisMonth": "最近一个月",
    "papers.searchPlaceholder": "今天想看什么方向？例如：多模态大模型、机器人抓取...",
    "papers.searchPlaceholderCompact": "今天想看什么方向？",
    "papers.filtering": "筛选中...",
    "papers.filter": "筛选",
    "papers.filterInResults": "在当前结果中筛选",
    "papers.searching": "搜索中...",
    "papers.search": "搜索",
    "papers.searchAgain": "重新搜索",
    "papers.currentDirection": "当前方向：",
    "papers.clear": "清除",
    "papers.searchingFocus": "正在搜索「{focus}」相关论文...",
    "papers.loadingDate": "正在加载 {date} 的论文...",
    "papers.retry": "重试",
    "papers.noResultsFocus": "没有找到「{focus}」相关论文，试试其他方向？",
    "papers.noResultsDate": "{date} 暂无论文",
    "papers.updatingPrefs": "正在更新偏好...",
    "papers.updatingPrefsFromFeedback": "正在根据你的反馈更新偏好...",

    // Favorites page
    "favorites.title": "收藏夹",
    "favorites.count": "{count} 篇",
    "favorites.folderName": "文件夹名称",
    "favorites.confirm": "确定",
    "favorites.cancel": "取消",
    "favorites.newFolder": "+ 新建文件夹",
    "favorites.empty": "还没有收藏的论文，去看看今天的推荐吧",
    "favorites.dragHint": "拖拽论文到此文件夹",
    "favorites.uncategorized": "未分类",
    "favorites.all": "全部收藏",
    "favorites.removeFavorite": "取消收藏",
    "favorites.rename": "重命名",
    "favorites.deleteFolder": "删除文件夹",

    // Settings page
    "settings.aiConfig": "Codex / OpenAI 模型配置",
    "settings.aiConfigDesc": "使用 OpenAI-compatible Responses API。可填写官方 OpenAI 或兼容服务的模型、Key 和 Base URL。",
    "settings.modelSelection": "模型选择",
    "settings.apiKeyLabel": "API Key",
    "settings.apiKeyPlaceholder": "OPENAI_API_KEY 或兼容服务 Key",
    "settings.baseUrlLabel": "Base URL",
    "settings.researchInterests": "研究兴趣",
    "settings.delete": "删除",
    "settings.priority": "优先级: {value}",
    "settings.keywords": "关键词",
    "settings.arxivCategories": "arXiv 分类",
    "settings.addDomain": "+ 添加新领域",
    "settings.generalSettings": "通用设置",
    "settings.language": "语言 / Language",
    "settings.optional": "可选",
    "settings.preferenceUpdate": "偏好更新",
    "settings.triggerPreferenceAnalysis": "手动触发偏好分析",
    "settings.saving": "保存中...",
    "settings.saveSettings": "保存设置",
    "settings.newDomainPrompt": "新领域名称:",
    "settings.saved": "Settings saved!",
    "settings.failedToLoad": "Failed to load settings",
  },
  en: {
    // Nav
    "nav.papers": "Papers",
    "nav.table": "Table",
    "nav.seed": "Seed",
    "nav.favorites": "Favorites",
    "nav.settings": "Settings",

    // Paper card sections
    "paper.coreContribution": "Core Contribution",
    "paper.innovation": "Innovation",
    "paper.methodSummary": "Method Overview",
    "paper.keyResults": "Key Results",
    "paper.deepDive": "Deep Dive",
    "paper.loadingAnalysis": "Analyzing...",

    // Feedback buttons
    "feedback.like": "Like",
    "feedback.neutral": "OK",
    "feedback.dislike": "Not Interested",
    "feedback.viewOriginal": "Paper",

    // Papers page
    "papers.today": "Today",
    "papers.thisWeek": "This Week",
    "papers.thisMonth": "This Month",
    "papers.searchPlaceholder": "What topics interest you? e.g., multimodal LLM, robot grasping...",
    "papers.searchPlaceholderCompact": "What topics interest you?",
    "papers.filtering": "Filtering...",
    "papers.filter": "Filter",
    "papers.filterInResults": "Filter current results",
    "papers.searching": "Searching...",
    "papers.search": "Search",
    "papers.searchAgain": "Search Again",
    "papers.currentDirection": "Current topic: ",
    "papers.clear": "Clear",
    "papers.searchingFocus": "Searching for papers on \"{focus}\"...",
    "papers.loadingDate": "Loading papers for {date}...",
    "papers.retry": "Retry",
    "papers.noResultsFocus": "No papers found for \"{focus}\". Try a different topic?",
    "papers.noResultsDate": "No papers for {date}",
    "papers.updatingPrefs": "Updating preferences...",
    "papers.updatingPrefsFromFeedback": "Updating preferences based on your feedback...",

    // Favorites page
    "favorites.title": "Favorites",
    "favorites.count": "{count} papers",
    "favorites.folderName": "Folder name",
    "favorites.confirm": "OK",
    "favorites.cancel": "Cancel",
    "favorites.newFolder": "+ New Folder",
    "favorites.empty": "No favorite papers yet. Check out today's recommendations!",
    "favorites.dragHint": "Drag papers to this folder",
    "favorites.uncategorized": "Uncategorized",
    "favorites.all": "All Favorites",
    "favorites.removeFavorite": "Remove from favorites",
    "favorites.rename": "Rename",
    "favorites.deleteFolder": "Delete folder",

    // Settings page
    "settings.aiConfig": "Codex / OpenAI Model Configuration",
    "settings.aiConfigDesc": "Uses an OpenAI-compatible Responses API. Configure the official OpenAI endpoint or another compatible service.",
    "settings.modelSelection": "Model",
    "settings.apiKeyLabel": "API Key",
    "settings.apiKeyPlaceholder": "OPENAI_API_KEY or compatible service key",
    "settings.baseUrlLabel": "Base URL",
    "settings.researchInterests": "Research Interests",
    "settings.delete": "Delete",
    "settings.priority": "Priority: {value}",
    "settings.keywords": "Keywords",
    "settings.arxivCategories": "arXiv Categories",
    "settings.addDomain": "+ Add New Domain",
    "settings.generalSettings": "General Settings",
    "settings.language": "Language",
    "settings.optional": "Optional",
    "settings.preferenceUpdate": "Preference Update",
    "settings.triggerPreferenceAnalysis": "Trigger Preference Analysis",
    "settings.saving": "Saving...",
    "settings.saveSettings": "Save Settings",
    "settings.newDomainPrompt": "New domain name:",
    "settings.saved": "Settings saved!",
    "settings.failedToLoad": "Failed to load settings",
  },
};

export function translate(
  lang: Language,
  key: string,
  params?: Record<string, string | number>
): string {
  const str = translations[lang]?.[key] ?? translations.zh[key] ?? key;
  if (!params) return str;
  return str.replace(/\{(\w+)\}/g, (_, k) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`
  );
}

// --- Server-side prompt templates ---

export const prompts = {
  summary: {
    zh: (title: string, abstract: string) =>
      `你是一个具身智能、VLA模型和机器人学习方向的论文阅读助手。请用中文总结以下论文，并优先关注它对机器人任务、观测模态、动作空间、数据来源、泛化能力和真实机器人实验的意义。

论文标题：${title}
论文摘要：${abstract}

请严格按以下格式输出（纯文本，不要markdown）：
主要内容：[2-3句话概括论文做了什么，解决了什么具身智能/机器人问题]
关键创新：[1-2个核心创新点，说明是否涉及VLA、机器人基础模型、操作策略、触觉/多模态或sim-to-real]
阅读价值：[一句话判断这篇论文是否值得深入读，以及为什么]`,
    en: (title: string, abstract: string) =>
      `You are a paper reading assistant focused on embodied AI, VLA models, and robot learning. Summarize the following paper in English, prioritizing robot tasks, observation modalities, action spaces, data sources, generalization, and real-robot evaluation.

Paper title: ${title}
Paper abstract: ${abstract}

Please output in the following format (plain text, no markdown):
Main content: [2-3 sentences summarizing what the paper does and what embodied AI/robotics problem it solves]
Key innovation: [1-2 core innovations, noting VLA, robot foundation models, policy learning, tactile/multimodal sensing, or sim-to-real when relevant]
Reading value: [one sentence on whether it deserves a deep read and why]`,
  },

  analyze: {
    zh: (title: string, abstract: string) =>
      `你是一位具身智能、VLA模型和机器人学习方向的论文分析专家。请仔细阅读以下论文的标题和摘要，用中文生成一份结构化深度分析。优先分析任务设定、机器人形态、观测模态、动作表示、数据来源、训练策略、评测基准、真实机器人结果和局限。

## 论文标题
${title}

## 论文摘要
${abstract}

## 要求
请输出一个JSON对象，包含以下字段（全部用中文回答）：
{
  "contribution": "核心贡献（2-3句话，说明解决的具身智能/机器人问题，以及提出的方法或系统）",
  "innovation": "创新点（2-3句话，说明相比已有VLA、机器人基础模型、模仿学习或操作策略工作的新增量）",
  "method": "方法概要（3-4句话，描述架构、输入输出、策略学习方式、数据和训练/推理流程）",
  "results": "关键结果（2-3句话，描述主要实验、机器人任务、评测指标、泛化或sim-to-real结果）"
}

只输出JSON对象，不要包含markdown代码块或其他说明。`,
    en: (title: string, abstract: string) =>
      `You are a paper analysis expert focused on embodied AI, VLA models, and robot learning. Read the following title and abstract carefully and generate a structured in-depth analysis in English. Prioritize task setup, embodiment, observation modalities, action representation, data sources, training strategy, benchmarks, real-robot results, and limitations.

## Paper Title
${title}

## Paper Abstract
${abstract}

## Requirements
Please output a JSON object with the following fields (all in English):
{
  "contribution": "Core contribution (2-3 sentences, explain the embodied AI/robotics problem and the proposed method or system)",
  "innovation": "Innovation (2-3 sentences, explain novelty over VLA, robot foundation model, imitation learning, or manipulation policy work)",
  "method": "Method overview (3-4 sentences, describe architecture, inputs/outputs, policy learning, data, and train/inference flow)",
  "results": "Key results (2-3 sentences, describe tasks, metrics, robot experiments, generalization, or sim-to-real results)"
}

Only output the JSON object, no markdown code blocks or other text.`,
  },

  filter: {
    zh: (focus: string, paperList: string) =>
      `你是一位具身智能/VLA论文筛选专家。用户今天想看的方向是：「${focus}」

以下是今日的论文列表，每篇有编号、标题和摘要：

${paperList}

请根据用户兴趣为每篇论文打相关性分数（0-10），10表示高度相关。优先考虑VLA、具身智能、机器人操作、机器人基础模型、模仿学习、触觉/多模态、sim-to-real、真实机器人实验；泛泛LLM或纯视觉论文除非明确服务机器人任务，否则降权。
只输出JSON对象：{"rankings":[{"index": 编号, "score": 分数}]}，按分数从高到低排序。
只输出JSON，不要其他文字。`,
    en: (focus: string, paperList: string) =>
      `You are an embodied AI/VLA paper filtering expert. The user is interested in: "${focus}"

Below is today's paper list, each with an index, title, and summary:

${paperList}

Rate each paper's relevance from 0-10, where 10 means highly relevant. Prioritize VLA, embodied AI, robot manipulation, robot foundation models, imitation learning, tactile/multimodal sensing, sim-to-real, and real-robot evaluation. Down-rank generic LLM or pure vision papers unless they clearly support robot tasks.
Output only a JSON object: {"rankings":[{"index": number, "score": number}]}, sorted by score from high to low.
Output only JSON, no other text.`,
  },

  domain: {
    zh: (focus: string, sampleTitles: string) =>
      `用户搜索了新的研究方向「${focus}」，并找到了以下相关论文：
${sampleTitles}

请为这个研究方向生成一个用于后续自动搜索的配置。默认将领域归入具身智能、VLA模型、机器人学习、机器人操作或机器人基础模型语境，除非样例论文明显属于其他方向。输出JSON：
{
  "domain_name": "简短的中文领域名（2-6个字）",
  "keywords": ["8-15个英文搜索关键词，包含VLA/embodied AI/robot learning相关核心术语"],
  "arxiv_categories": ["相关的arXiv分类，如cs.RO, cs.AI, cs.CV, cs.LG, cs.CL，1-5个"]
}
只输出JSON，不要其他文字。`,
    en: (focus: string, sampleTitles: string) =>
      `The user searched for a new research direction "${focus}" and found the following related papers:
${sampleTitles}

Generate a configuration for future automatic searches. Default to an embodied AI, VLA, robot learning, robot manipulation, or robot foundation model framing unless the sample papers clearly indicate another area. Output JSON:
{
  "domain_name": "Short domain name (2-6 words)",
  "keywords": ["8-15 English search keywords covering VLA/embodied AI/robot learning terms"],
  "arxiv_categories": ["Related arXiv categories, e.g. cs.RO, cs.AI, cs.CV, cs.LG, cs.CL, 1-5 items"]
}
Output only JSON, no other text.`,
  },

  translateFocus: {
    zh: (focus: string) =>
      `将以下中文研究方向翻译为英文搜索关键词（用逗号分隔，3-6个关键词，只输出关键词）。如果方向和具身智能、VLA、机器人学习相关，请保留这些核心术语：
${focus}`,
    en: (focus: string) =>
      `Convert the following research topic into English search keywords (comma-separated, 3-6 keywords, output only keywords). Preserve embodied AI, VLA, and robot learning terms when relevant:
${focus}`,
  },
};
