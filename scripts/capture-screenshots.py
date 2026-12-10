#!/usr/bin/env python3
"""Regenerates the documentation screenshots (docs/images/*.png) and the social preview (site/assets/og.png).

It starts the demo gateway from testkit/seed.mjs (fake providers, nothing real) and drives the dashboard in a browser.

    python3 -m pip install playwright
    python3 -m playwright install chromium
    python3 scripts/capture-screenshots.py

Set CHROME_PATH to use an existing Chrome or Chromium binary instead of the one Playwright installs.
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
IMAGES = ROOT / "docs" / "images"
IMAGES.mkdir(parents=True, exist_ok=True)

env = dict(os.environ, SEED_STORE="firestore")  # the Firebase-backed demo shows the sync panel and the verify dialog
seed = subprocess.Popen(["node", "testkit/seed.mjs"], cwd=ROOT, env=env, stdout=subprocess.PIPE, text=True)
try:
    info = json.loads(seed.stdout.readline())
    base = info["base"]
    with sync_playwright() as p:
        launch = {"args": ["--no-sandbox"] if hasattr(os, "geteuid") and os.geteuid() == 0 else []}
        if os.environ.get("CHROME_PATH"):
            launch["executable_path"] = os.environ["CHROME_PATH"]
        browser = p.chromium.launch(**launch)
        page = browser.new_context(viewport={"width": 1280, "height": 800}).new_page()
        page.goto(base + "/")
        page.fill("#login-token", "admin-secret")
        page.click("#login-form button")
        page.wait_for_selector("#shell:not([hidden])")
        page.wait_for_selector("#recent table")
        time.sleep(4)  # let the pulse line fill with demo traffic

        def shot(name):
            page.screenshot(path=str(IMAGES / f"{name}.png"))
            print("wrote", f"docs/images/{name}.png")

        shot("overview")

        page.goto(base + "/ui/#/providers")
        page.wait_for_selector(".drawer")
        page.click(".drawer-head >> nth=0")
        page.click(".drawer-head >> nth=1")
        time.sleep(0.4)
        shot("providers")

        page.click("text=Add provider >> nth=0")
        page.wait_for_selector("dialog[open]")
        page.locator("dialog select").first.select_option("xiaomi-mimo")
        time.sleep(0.3)
        shot("add-provider")
        page.keyboard.press("Escape")

        page.goto(base + "/ui/#/routes")
        page.wait_for_selector(".route")
        shot("routes")

        page.goto(base + "/ui/#/settings")
        page.wait_for_selector("form.panel")
        shot("settings")
        page.click('button:has-text("Verify where my keys are stored")')
        page.wait_for_selector("dialog[open] tbody tr")
        time.sleep(0.4)
        shot("verify")
        page.keyboard.press("Escape")

        # social preview card, rendered from a small inline page so it matches the site's look
        card = browser.new_context(viewport={"width": 1200, "height": 630}).new_page()
        beat = "l 40 0 l 6 -6 l 6 6 l 10 0 l 6 4 l 8 -34 l 8 46 l 8 -16 l 12 0 l 14 -8 l 14 8 l 32 0"
        card.set_content(f"""<!doctype html><meta charset="utf-8"><style>
        html,body{{margin:0;background:#1a2220;color:#e8e4d4;width:1200px;height:630px;overflow:hidden;
          font-family:'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif}}
        .g{{position:absolute;inset:0;background-image:linear-gradient(rgba(232,228,212,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(232,228,212,.04) 1px,transparent 1px);background-size:24px 24px}}
        .w{{position:absolute;left:72px;top:64px;font-size:40px;font-weight:600}}
        .w span{{font:600 15px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;color:#9fa9a3;border:1px solid #3b4944;border-radius:5px;padding:5px 8px;margin-left:12px;vertical-align:middle}}
        h1{{position:absolute;left:72px;top:170px;margin:0;font-size:104px;line-height:1.02;font-weight:600;letter-spacing:-.015em;width:900px}}
        p{{position:absolute;left:72px;bottom:150px;margin:0;font:30px system-ui,Segoe UI,Roboto,sans-serif;color:#9fa9a3}}
        svg{{position:absolute;left:0;bottom:44px}}path{{fill:none;stroke:#d8b04a;stroke-width:2.2;stroke-linejoin:round}}
        </style><div class="g"></div><div class="w">horrorX<span>UAKS</span></div>
        <h1>Make any agent work infinitely</h1><p>One OpenAI-compatible address for every AI key you own.</p>
        <svg width="1200" height="80" viewBox="0 0 1200 80"><path d="M0 40 {' '.join([beat] * 8)}"/></svg>""")
        card.screenshot(path=str(ROOT / "site" / "assets" / "og.png"))
        print("wrote site/assets/og.png")
        browser.close()
finally:
    seed.terminate()
