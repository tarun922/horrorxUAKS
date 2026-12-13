# Maintaining the repository

For the people who own the repository: first-time setup, publishing the website, and making a release.

## First-time setup

1. **Create the repository on GitHub and push the code.**
2. **Fill in the repository name.** The files ship with `tarun922/horrorxUAKS` placeholders. Replace them everywhere in one go:

   ```bash
   node scripts/set-repo.mjs your-name/your-repo
   git commit -am "Set repository name"
   ```

3. **Choose a license.** `LICENSE` ships as MIT, held by "horrorxUAKS contributors". Change it before publishing if you want something else, and keep `package.json` in step.
4. **Turn on GitHub Pages.** Settings, Pages, **Source: GitHub Actions**. The `Pages` workflow then builds and publishes the website on every push to `main`. The address is shown in the workflow run and in Settings, Pages.
5. **Turn on private vulnerability reporting.** Settings, Code security, **Private vulnerability reporting**. The security policy points reporters there.
6. **Add a description and topics** (for example `llm`, `openai-compatible`, `api-gateway`, `api-keys`, `firebase`, `cloudflare-tunnel`) and set the **social preview** to `site/assets/og.png`.
7. **Check that CI is green** on the Actions tab.

## The website

The website is built from the Markdown in this repository by `site/build.mjs`. There is no separate content to maintain.

| What | Where |
|---|---|
| Landing page text and the A to Z list | `site/landing.mjs` |
| Documentation pages | `docs/*.md` and the root files `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md` |
| Page order and sidebar groups | `site/nav.mjs` |
| Look and behaviour | `site/assets/site.css`, `site/assets/site.js` |
| Site settings | `site/site.config.json` |

Build and preview locally:

```bash
npm ci --prefix site
node site/build.mjs                 # writes site/dist
npx --yes serve site/dist           # or any static file server
```

The build **fails on broken internal links**, on pages without a title, and on a missing landing heading, so mistakes do not reach the live site.

### Custom domain

Add the domain in Settings, Pages. Set a repository **variable** named `SITE_URL` (for example `https://uaks.example.com`) so the canonical links and the sitemap use it. Without it the address is derived from the repository name.

### Screenshots

The images in `docs/images/` come from a demo gateway with fake providers. Regenerate them after UI changes:

```bash
python3 -m pip install playwright
python3 scripts/capture-screenshots.py
```

## Keeping the providers page current

`docs/providers.md` is generated from `src/providers/presets.js`:

```bash
node scripts/gen-providers-doc.mjs
```

CI fails if the file is out of date. Provider base URLs and free tiers change. Mark a preset `verified: true` only after comparing its base URL with the provider's own documentation, and update `CHECKED_ON`.

## Making a release

1. Update `CHANGELOG.md`: move the items under "Unreleased" to a new version heading.
2. Set the version in `package.json` and in `src/app.js` (`VERSION`). A test fails if they differ.
3. Run `npm test` and `node site/build.mjs`.
4. Commit, tag and push:

   ```bash
   git tag v0.2.0
   git push origin main --tags
   ```

5. Create a GitHub release from the tag and paste the changelog section.

## Dependabot

`.github/dependabot.yml` keeps the GitHub Actions versions and the site's two build dependencies up to date.
