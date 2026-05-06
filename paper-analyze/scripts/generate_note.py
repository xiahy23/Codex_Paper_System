#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Obsidian paper note generator.

The frontmatter is generated with PyYAML so Dataview, Zotero Integration,
and Better BibTeX can read stable scalar/list fields.
"""

import argparse
import json
import logging
import os
import re
import sys
from datetime import datetime
from pathlib import Path

try:
    import yaml
except ImportError:
    yaml = None

logger = logging.getLogger(__name__)


def get_vault_path(cli_vault=None):
    """从 CLI 参数或环境变量获取 vault 路径。"""
    if cli_vault:
        return cli_vault
    env_path = os.environ.get("OBSIDIAN_VAULT_PATH")
    if env_path:
        return env_path
    logger.error("未指定 vault 路径。请通过 --vault 参数或 OBSIDIAN_VAULT_PATH 环境变量设置。")
    sys.exit(1)


def title_to_note_filename(title):
    """与 Web 表格和搜索流程中的文件名规则保持一致。"""
    return safe_path_component(title, "paper", max_length=160, space_replacement="_")


def safe_path_component(value, fallback, max_length=120, space_replacement=None):
    """Return a single Windows/macOS/Linux-safe path component."""
    text = str(value or "").strip()
    text = re.sub(r"[\x00-\x1f<>:\"/\\|?*]+", "_", text)
    if space_replacement is None:
        text = re.sub(r"\s+", " ", text)
    else:
        text = re.sub(r"\s+", space_replacement, text)
        if space_replacement == "_":
            text = re.sub(r"_+", "_", text)
    text = text.strip(" ._")
    text = text.replace("..", "_")
    if not text:
        text = fallback

    reserved = {
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    }
    if text.upper() in reserved:
        text = f"{text}_note"

    if len(text) > max_length:
        text = text[:max_length].rstrip(" ._")
    return text or fallback


def safe_join_under(root, *parts):
    """Join path parts and ensure the final path stays under root."""
    root_path = Path(root).expanduser().resolve()
    candidate = root_path.joinpath(*parts).resolve()
    try:
        candidate.relative_to(root_path)
    except ValueError as exc:
        raise RuntimeError(f"Resolved note path escapes vault: {candidate}") from exc
    return candidate


def is_arxiv_id(paper_id):
    value = (paper_id or "").strip()
    return bool(
        re.match(r"^\d{4}\.\d{4,5}(v\d+)?$", value, re.IGNORECASE)
        or re.match(r"^[a-z.-]+/\d{7}(v\d+)?$", value, re.IGNORECASE)
    )


def semantic_scholar_id(paper_id):
    value = (paper_id or "").strip()
    return value[3:] if value.startswith("s2:") else None


def parse_authors(authors):
    parts = [part.strip() for part in re.split(r"\s*[,;]\s*", authors or "") if part.strip()]
    return parts or ["Unknown"]


def infer_year(paper_id, explicit_year, date):
    if explicit_year:
        return explicit_year

    match = re.match(r"^(\d{2})(\d{2})\.", paper_id or "")
    if match:
        yy = int(match.group(1))
        return 2000 + yy if yy < 90 else 1900 + yy

    return int(date[:4])


def normalize_optional(value):
    value = (value or "").strip()
    return value or None


def normalize_body_section(value, fallback):
    value = (value or "").strip()
    if not value:
        return fallback
    return re.sub(r"\n{3,}", "\n\n", value)


def apply_input_json(args):
    """Load long note-generation fields from a JSON file.

    This avoids Windows command-line length limits when the Web app passes
    generated note sections, long author lists, and URLs to this script.
    """
    if not args.input_json:
        return

    input_path = Path(args.input_json)
    try:
        data = json.loads(input_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise RuntimeError(f"Failed to read --input-json {input_path}: {exc}") from exc

    key_map = {
        "paper_id": "paper_id",
        "title": "title",
        "authors": "authors",
        "domain": "domain",
        "vault": "vault",
        "papers_dir": "papers_dir",
        "language": "language",
        "citekey": "citekey",
        "doi": "doi",
        "venue": "venue",
        "year": "year",
        "zotero_uri": "zotero_uri",
        "code_url": "code_url",
        "project_url": "project_url",
        "paper_url": "paper_url",
        "pdf_url": "pdf_url",
        "status": "status",
        "background": "background",
        "problem_definition": "problem_definition",
        "method": "method",
        "deliverables": "deliverables",
    }

    for json_key, attr in key_map.items():
        if json_key in data and data[json_key] is not None:
            setattr(args, attr, data[json_key])


def domain_tags(domain, language):
    domain_lower = domain.lower()
    tags = ["paper-notes"]

    if language == "zh":
        tags.extend(["论文笔记"])

    if "vla" in domain_lower or "VLA" in domain:
        tags.extend(["vla", "vision-language-action", "robot-learning"])
    if "具身" in domain or "embodied" in domain_lower:
        tags.extend(["embodied-ai", "robotics"])
    if "灵巧" in domain or "dexterous" in domain_lower or "抓取" in domain:
        tags.extend(["dexterous-manipulation", "robot-manipulation"])
    if "触觉" in domain or "tactile" in domain_lower:
        tags.extend(["tactile-sensing", "multimodal"])
    if "世界模型" in domain or "world model" in domain_lower:
        tags.extend(["world-model", "physical-reasoning"])
    if "基础模型" in domain or "foundation" in domain_lower:
        tags.extend(["robot-foundation-model"])

    tags.append(domain)
    seen = set()
    return [tag for tag in tags if not (tag in seen or seen.add(tag))]


def build_frontmatter(
    paper_id,
    title,
    authors,
    domain,
    date,
    language,
    citekey="",
    doi="",
    venue="",
    year=None,
    zotero_uri="",
    code_url="",
    project_url="",
    paper_url="",
    pdf_url="",
    status="reading",
):
    citekey = normalize_optional(citekey)
    year_value = infer_year(paper_id, year, date)
    has_arxiv_id = is_arxiv_id(paper_id)
    arxiv_url = f"https://arxiv.org/abs/{paper_id}" if has_arxiv_id else None
    resolved_paper_url = normalize_optional(paper_url) or arxiv_url
    resolved_pdf_url = normalize_optional(pdf_url) or (
        f"https://arxiv.org/pdf/{paper_id}" if has_arxiv_id else None
    )

    frontmatter = {
        "type": "paper",
        "status": status,
        "created": date,
        "updated": date,
        "date": date,
        "year": year_value,
        "paper_id": paper_id,
        "arxiv_id": paper_id if has_arxiv_id else None,
        "semantic_scholar_id": semantic_scholar_id(paper_id),
        "title": title,
        "authors": parse_authors(authors),
        "domain": domain,
        "citekey": citekey,
        "citation": f"[@{citekey}]" if citekey else None,
        "zotero_uri": normalize_optional(zotero_uri),
        "zotero_link": normalize_optional(zotero_uri),
        "doi": normalize_optional(doi),
        "venue": normalize_optional(venue),
        "publication": normalize_optional(venue),
        "arxiv_url": arxiv_url,
        "paper_url": resolved_paper_url,
        "pdf_url": resolved_pdf_url,
        "code_url": normalize_optional(code_url),
        "project_url": normalize_optional(project_url),
        "score": None,
        "relevance": None,
        "quality_score": None,
        "tags": domain_tags(domain, language),
        "related_papers": [],
    }

    return dump_frontmatter(frontmatter)


def dump_frontmatter(frontmatter):
    if yaml is not None:
        return yaml.safe_dump(
            frontmatter,
            allow_unicode=True,
            sort_keys=False,
            default_flow_style=False,
        ).strip()

    return "\n".join(
        dump_yaml_field(key, value)
        for key, value in frontmatter.items()
    )


def dump_yaml_field(key, value):
    if isinstance(value, list):
        if not value:
            return f"{key}: []"
        lines = [f"{key}:"]
        for item in value:
            lines.append(f"  - {yaml_scalar(item)}")
        return "\n".join(lines)
    return f"{key}: {yaml_scalar(value)}"


def yaml_scalar(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    return json.dumps(str(value), ensure_ascii=False)


def generate_note_content(
    paper_id,
    title,
    authors,
    domain,
    date,
    language="zh",
    citekey="",
    doi="",
    venue="",
    year=None,
    zotero_uri="",
    code_url="",
    project_url="",
    paper_url="",
    pdf_url="",
    status="reading",
    background="",
    problem_definition="",
    method="",
    deliverables="",
):
    """生成 Dataview/Zotero 友好的 Markdown 笔记。"""
    frontmatter = build_frontmatter(
        paper_id=paper_id,
        title=title,
        authors=authors,
        domain=domain,
        date=date,
        language=language,
        citekey=citekey,
        doi=doi,
        venue=venue,
        year=year,
        zotero_uri=zotero_uri,
        code_url=code_url,
        project_url=project_url,
        paper_url=paper_url,
        pdf_url=pdf_url,
        status=status,
    )

    if language == "zh":
        section_background = normalize_body_section(
            background,
            "[待补充：用 2-4 句说明该方向的现状、主流做法，以及这篇论文要面对的核心问题。]",
        )
        section_problem = normalize_body_section(
            problem_definition,
            "[待补充：严格写清楚输入、输出、任务目标、约束条件和评价标准。]",
        )
        section_method = normalize_body_section(
            method,
            "[待补充：简要说明本文的方法组件、训练/推理流程，以及它为什么能解决上面的问题。]",
        )
        section_deliverables = normalize_body_section(
            deliverables,
            "[待补充：列出作者交付的模型、数据、代码、系统、benchmark 或能力，以及我可能如何复用。]",
        )
        body = f"""# {title}

## 1. 背景
{section_background}

## 2. 本文解决问题的严格定义
{section_problem}

## 3. 解决问题用的方法
{section_method}

## 4. 交付的东西有什么功能
{section_deliverables}
"""
    else:
        section_background = normalize_body_section(
            background,
            "[TODO: Describe the current state, dominant approaches, and the core gap this paper addresses in 2-4 sentences.]",
        )
        section_problem = normalize_body_section(
            problem_definition,
            "[TODO: Define inputs, outputs, objective, constraints, and evaluation criteria precisely.]",
        )
        section_method = normalize_body_section(
            method,
            "[TODO: Summarize the method components, training/inference flow, and why it solves the defined problem.]",
        )
        section_deliverables = normalize_body_section(
            deliverables,
            "[TODO: List delivered models, data, code, systems, benchmarks, or capabilities and how they may be reused.]",
        )
        body = f"""# {title}

## 1. Background
{section_background}

## 2. Strict Problem Definition
{section_problem}

## 3. Method
{section_method}

## 4. Delivered Functions
{section_deliverables}
"""

    return f"---\n{frontmatter}\n---\n\n{body}"


def main():
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(message)s",
        datefmt="%H:%M:%S",
        stream=sys.stderr,
    )

    parser = argparse.ArgumentParser(description="生成论文分析笔记 / Generate paper analysis notes")
    parser.add_argument("--input-json", type=str, default="", help="JSON file containing note generation arguments")
    parser.add_argument("--json", dest="json_output", action="store_true", help="Print machine-readable JSON")
    parser.add_argument("--paper-id", type=str, default="[PAPER_ID]", help="论文 arXiv ID / Paper arXiv ID")
    parser.add_argument("--title", type=str, default="[论文标题]", help="论文标题 / Paper title")
    parser.add_argument("--authors", type=str, default="[Authors]", help="论文作者 / Paper authors")
    parser.add_argument("--domain", type=str, default="具身智能", help="论文领域 / Paper domain")
    parser.add_argument("--vault", type=str, default=None, help="Obsidian vault 路径 / Obsidian vault path")
    parser.add_argument("--papers-dir", type=str, default="", help="Papers directory relative to vault; empty means vault root")
    parser.add_argument("--language", type=str, default="zh", choices=["zh", "en"], help="语言 / Language")
    parser.add_argument("--citekey", type=str, default="", help="Zotero/Better BibTeX citekey")
    parser.add_argument("--doi", type=str, default="", help="DOI")
    parser.add_argument("--venue", type=str, default="", help="Conference or journal")
    parser.add_argument("--year", type=int, default=None, help="Publication year")
    parser.add_argument("--zotero-uri", type=str, default="", help="Zotero select URI")
    parser.add_argument("--code-url", type=str, default="", help="Code repository URL")
    parser.add_argument("--project-url", type=str, default="", help="Project page URL")
    parser.add_argument("--paper-url", type=str, default="", help="Canonical paper URL")
    parser.add_argument("--pdf-url", type=str, default="", help="Direct PDF URL")
    parser.add_argument("--status", type=str, default="reading", help="Reading status for Dataview")
    parser.add_argument("--background", type=str, default="", help="简约正文：背景 / Body: background")
    parser.add_argument(
        "--problem-definition",
        type=str,
        default="",
        help="简约正文：严格问题定义 / Body: strict problem definition",
    )
    parser.add_argument("--method", type=str, default="", help="简约正文：方法 / Body: method")
    parser.add_argument(
        "--deliverables",
        type=str,
        default="",
        help="简约正文：交付物功能 / Body: delivered functions",
    )
    args = parser.parse_args()
    try:
        apply_input_json(args)
    except RuntimeError as exc:
        logger.error("%s", exc)
        if args.json_output:
            print(json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False))
        sys.exit(1)

    vault_root = get_vault_path(args.vault)
    date = datetime.now().strftime("%Y-%m-%d")

    paper_title_safe = title_to_note_filename(args.title)

    domain = safe_path_component(args.domain, "具身智能" if args.language == "zh" else "Embodied AI")
    if not domain:
        domain = "具身智能" if args.language == "zh" else "Embodied AI"

    try:
        note_dir = safe_join_under(vault_root, args.papers_dir, domain)
    except RuntimeError as exc:
        logger.error("%s", exc)
        if args.json_output:
            print(json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False))
        sys.exit(1)

    note_dir.mkdir(parents=True, exist_ok=True)

    note_path = note_dir / f"{paper_title_safe}.md"
    content = generate_note_content(
        paper_id=args.paper_id,
        title=args.title,
        authors=args.authors,
        domain=domain,
        date=date,
        language=args.language,
        citekey=args.citekey,
        doi=args.doi,
        venue=args.venue,
        year=args.year,
        zotero_uri=args.zotero_uri,
        code_url=args.code_url,
        project_url=args.project_url,
        paper_url=args.paper_url,
        pdf_url=args.pdf_url,
        status=args.status,
        background=args.background,
        problem_definition=args.problem_definition,
        method=args.method,
        deliverables=args.deliverables,
    )

    try:
        with open(note_path, "w", encoding="utf-8") as f:
            f.write(content)
    except IOError as e:
        logger.error("写入笔记失败: %s", e)
        if args.json_output:
            print(json.dumps({"success": False, "error": f"写入笔记失败: {e}"}, ensure_ascii=False))
        sys.exit(1)

    if args.json_output:
        print(json.dumps({
            "success": True,
            "note_path": str(note_path),
            "paper_id": args.paper_id,
            "title": args.title,
        }, ensure_ascii=False))
        return

    print(f"笔记已生成: {note_path}" if args.language == "zh" else f"Note generated: {note_path}")
    print(
        "正文已使用简约四节结构；请在 Zotero 中确认 citekey/zotero_uri。"
        if args.language == "zh"
        else "The body uses the compact four-section structure; please verify citekey/zotero_uri in Zotero."
    )


if __name__ == "__main__":
    main()
