#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Download a paper PDF and extract text for AI note generation."""

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

try:
    import fitz
except ImportError:
    fitz = None

try:
    import requests
except ImportError:
    requests = None

try:
    from PyPDF2 import PdfReader
except ImportError:
    PdfReader = None


MAX_PDF_BYTES = 80 * 1024 * 1024


def safe_name(value):
    return re.sub(r"[^a-zA-Z0-9._-]+", "_", value or "paper").strip("_") or "paper"


def default_pdf_url(paper_id):
    return f"https://arxiv.org/pdf/{paper_id}" if paper_id else ""


def download_pdf(pdf_url, pdf_path):
    if requests is None:
        raise RuntimeError("Missing dependency: requests. Run `pip install -r requirements.txt`.")

    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    headers = {
        "User-Agent": "evil-read-arxiv/1.0 (+https://arxiv.org; paper note generator)",
        "Accept": "application/pdf,*/*",
    }

    with requests.get(pdf_url, headers=headers, stream=True, timeout=(10, 60)) as response:
        response.raise_for_status()
        total = 0
        with pdf_path.open("wb") as fh:
            for chunk in response.iter_content(chunk_size=1024 * 256):
                if not chunk:
                    continue
                total += len(chunk)
                if total > MAX_PDF_BYTES:
                    raise RuntimeError(f"PDF too large: exceeded {MAX_PDF_BYTES} bytes")
                fh.write(chunk)

    if pdf_path.stat().st_size < 1024:
        raise RuntimeError("Downloaded PDF is unexpectedly small")


def extract_text(pdf_path):
    if fitz is not None:
        return extract_text_with_fitz(pdf_path)
    if PdfReader is not None:
        return extract_text_with_pypdf2(pdf_path)

    pdftotext = shutil.which("pdftotext")
    if pdftotext:
        return extract_text_with_pdftotext(pdf_path, pdftotext)

    raise RuntimeError(
        "No PDF text extractor available. Install PyMuPDF with `pip install -r requirements.txt`, "
        "or install a `pdftotext` command."
    )


def extract_text_with_fitz(pdf_path):
    pieces = []
    with fitz.open(pdf_path) as doc:
        page_count = len(doc)
        for index, page in enumerate(doc, start=1):
            text = page.get_text("text", sort=True).strip()
            if text:
                pieces.append(f"\n\n--- Page {index} ---\n{text}")
    return "\n".join(pieces).strip(), page_count


def extract_text_with_pypdf2(pdf_path):
    pieces = []
    reader = PdfReader(str(pdf_path))
    for index, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pieces.append(f"\n\n--- Page {index} ---\n{text}")
    return "\n".join(pieces).strip(), len(reader.pages)


def extract_text_with_pdftotext(pdf_path, command):
    result = subprocess.run(
        [command, "-layout", str(pdf_path), "-"],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=90,
    )
    text = result.stdout.strip()
    return text, None


def main():
    parser = argparse.ArgumentParser(description="Download a PDF and extract its text.")
    parser.add_argument("--paper-id", required=True, help="arXiv ID or stable paper ID")
    parser.add_argument("--pdf-url", default="", help="PDF URL. Defaults to arXiv PDF URL.")
    parser.add_argument("--cache-dir", required=True, help="Project data cache directory")
    parser.add_argument("--force", action="store_true", help="Re-download and re-extract even if cached")
    args = parser.parse_args()

    paper_key = safe_name(args.paper_id)
    cache_root = Path(args.cache_dir)
    pdf_dir = cache_root / "pdf_cache"
    text_dir = cache_root / "pdf_text_cache"
    pdf_path = pdf_dir / f"{paper_key}.pdf"
    text_path = text_dir / f"{paper_key}.txt"
    pdf_url = args.pdf_url.strip() or default_pdf_url(args.paper_id)

    try:
        if not pdf_url:
            raise RuntimeError("No PDF URL available")

        cached_text = text_path.exists() and text_path.stat().st_size > 0 and not args.force
        if cached_text:
            text = text_path.read_text(encoding="utf-8", errors="replace")
            print(json.dumps({
                "success": True,
                "cached": True,
                "paper_id": args.paper_id,
                "pdf_url": pdf_url,
                "pdf_path": str(pdf_path),
                "text_path": str(text_path),
                "chars": len(text),
                "page_count": None,
            }, ensure_ascii=False))
            return

        if args.force or not pdf_path.exists() or pdf_path.stat().st_size == 0:
            download_pdf(pdf_url, pdf_path)

        text, page_count = extract_text(pdf_path)
        if not text:
            raise RuntimeError("No extractable text found in PDF")

        text_dir.mkdir(parents=True, exist_ok=True)
        text_path.write_text(text, encoding="utf-8")

        print(json.dumps({
            "success": True,
            "cached": False,
            "paper_id": args.paper_id,
            "pdf_url": pdf_url,
            "pdf_path": str(pdf_path),
            "text_path": str(text_path),
            "chars": len(text),
            "page_count": page_count,
        }, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({
            "success": False,
            "paper_id": args.paper_id,
            "pdf_url": pdf_url,
            "error": str(exc),
        }, ensure_ascii=False))
        sys.exit(0)


if __name__ == "__main__":
    main()
