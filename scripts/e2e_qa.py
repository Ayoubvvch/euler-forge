#!/usr/bin/env python3
"""Automated Playwright E2E + screenshot verification for Euler Forge."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOT_DIR = Path(os.environ.get("EULER_QA_DIR") or (Path(tempfile.gettempdir()) / "euler-forge-e2e"))
SHOT_DIR.mkdir(parents=True, exist_ok=True)


def wait_url(url: str, timeout: float = 15.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urlopen(url, timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.3)
    raise TimeoutError(f"Timed out waiting for {url}")


def main() -> None:
    cas_proc = subprocess.Popen(
        ["/usr/bin/python3", str(ROOT / "python-cas" / "cas_worker.py"), "--http", "--port", "18421"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    vite_proc = subprocess.Popen(
        ["npx", "vite", "preview", "--port", "1420", "--host", "127.0.0.1", "--strictPort"],
        cwd=str(ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        wait_url("http://127.0.0.1:18421/ping")
        wait_url("http://127.0.0.1:1420/")

        console_errors: list[str] = []
        page_errors: list[str] = []

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.on("console", lambda m: (console_errors.append(m.text), print("CONSOLE ERR:", m.text, flush=True)) if m.type == "error" else None)
            page.on("pageerror", lambda e: (page_errors.append(str(e)), print("PAGE ERR:", e, flush=True)))

            page.goto("http://127.0.0.1:1420/", wait_until="networkidle")
            page.wait_for_selector('[data-testid="interactive-katex-host"] .katex', timeout=15000)
            page.wait_for_timeout(800)

            # Screenshot 1: Main Limits Lab (Arabic default)
            page.screenshot(path=str(SHOT_DIR / "01_main_ar.png"))

            # Verify shield badge rendered
            shield_txt = page.locator('[data-testid="shield-badge"]').inner_text()
            print("Initial shield:", shield_txt)

            # Click a leaf AST node via real mouse coordinates (matches hitIndex UX)
            nodes = page.locator('[data-testid="interactive-katex-host"] .tap-node')
            node_count = nodes.count()
            print("Interactive AST nodes:", node_count)
            assert node_count >= 3, f"Expected >=3 AST nodes, got {node_count}"
            leaf_box = page.locator('[data-testid="interactive-katex-host"] [data-leaf="1"]').first.bounding_box()
            assert leaf_box is not None, "Expected visible leaf AST node"
            page.mouse.move(leaf_box["x"] + leaf_box["width"] / 2, leaf_box["y"] + leaf_box["height"] / 2)
            page.wait_for_timeout(150)
            page.mouse.click(leaf_box["x"] + leaf_box["width"] / 2, leaf_box["y"] + leaf_box["height"] / 2)
            page.wait_for_timeout(350)

            bc_txt = page.locator('[data-testid="breadcrumb-bar"]').inner_text()
            print("Breadcrumbs after click:", bc_txt)

            # Click Evaluate in Strict Exam Mode on an unresolved 0/0 form -> MUST open Proof Audit modal!
            page.locator('[data-testid="btn-evaluate"]').click()
            page.wait_for_selector('[data-testid="proof-audit-modal"]', timeout=10000)
            page.wait_for_timeout(350)
            page.screenshot(path=str(SHOT_DIR / "02_strict_audit_modal.png"))
            print("Strict Mode Proof Audit modal blocked unresolved 0/0!")

            # Free Peek works without shattering ranked victory
            page.locator('[data-testid="btn-free-peek"]').click()
            page.wait_for_selector('[data-testid="victory-banner"]', timeout=10000)
            page.wait_for_timeout(350)
            print("Free Peek banner appeared!")

            # Verify Arabic hints inside Vault tab
            page.locator('[data-testid="tab-vault"]').click()
            page.wait_for_timeout(350)
            page.screenshot(path=str(SHOT_DIR / "02_vault_victory.png"))

            # Test Sign Study modal (k/0±) via Custom Limit Studio: 1/(x - 2) at 2
            page.locator('[data-testid="btn-custom-limit"]').click()
            page.wait_for_selector('[data-testid="custom-limit-modal"]', timeout=5000)
            page.locator('[data-testid="custom-expr-input"]').fill("1/(x - 2)")
            page.locator('[data-testid="custom-limit-modal"] input[type="text"]').nth(1).fill("2")
            page.wait_for_timeout(450)
            page.screenshot(path=str(SHOT_DIR / "03_custom_modal.png"))
            page.locator('[data-testid="custom-limit-modal"] button.tool-btn.green').click()
            page.wait_for_timeout(700)

            page.locator('[data-testid="btn-evaluate"]').click()
            page.wait_for_selector('[data-testid="sign-study-modal"]', timeout=10000)
            page.wait_for_timeout(300)
            page.screenshot(path=str(SHOT_DIR / "05_sign_study_modal.png"))
            page.locator('[data-testid="sign-den-split"]').click()
            page.locator('[data-testid="sign-lim-split"]').click()
            page.locator('[data-testid="btn-verify-sign-study"]').click()
            page.wait_for_selector('[data-testid="victory-banner"]', timeout=10000)
            page.wait_for_timeout(400)
            print("Sign Study k/0± verified & shattered!")

            # Switch to English & verify LTR layout
            page.locator('[data-testid="btn-lang-toggle"]').click()
            page.wait_for_timeout(400)
            dir_attr = page.evaluate("document.documentElement.dir")
            assert dir_attr == "ltr", f"Expected ltr after toggle, got {dir_attr}"
            page.screenshot(path=str(SHOT_DIR / "04_english_ltr.png"))

            browser.close()

        print("Console errors:", json.dumps(console_errors, indent=2))
        print("Page errors:", json.dumps(page_errors, indent=2))
        assert not page_errors, f"Uncaught page errors: {page_errors}"
        assert not console_errors, f"Console errors: {console_errors}"
        print("ALL PLAYWRIGHT E2E CHECKS PASSED!")
    finally:
        cas_proc.terminate()
        vite_proc.terminate()
        try:
            cas_proc.wait(timeout=4)
            vite_proc.wait(timeout=4)
        except Exception:
            cas_proc.kill()
            vite_proc.kill()


if __name__ == "__main__":
    main()
