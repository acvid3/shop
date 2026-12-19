# acvid3 shop

Single public repository for free demo builds of ready-to-use automation tools by Andrii Chekh.

Each product lives in its own folder under `products/<slug>/` with full documentation in `README.md`.
Demo archives are published as GitHub Releases in this repository, so every download is served directly from GitHub.

## Structure

```text
products/
  _template/          # template for a new product (not released)
  <slug>/             # one demo product
    README.md         # full product documentation + frontmatter metadata
    ...               # demo source code, .env.example, docs, assets
scripts/              # local demo release helper (zip + GitHub Release)
```

## How to publish a demo

1. Create a product folder from `products/_template/`:

   ```bash
   cp -R products/_template products/<slug>
   ```

2. Implement the demo and fill in `products/<slug>/README.md`:
   - frontmatter (`slug`, `title`, `title_uk`, `subtitle`, `subtitle_uk`, `category`, `tags`, `demo_version`, `github_tag`, etc.)
   - what the demo does and what is limited
   - installation and configuration instructions
   - what the Full Version / Custom service adds
   - license and changelog

3. Screenshots: put them under `products/<slug>/assets/` and list them in
   frontmatter (`image` for cover, `screenshots` as a comma-separated list of relative paths).
   The publish tool converts them to `raw.githubusercontent.com` URLs for the site gallery.

4. Never commit secrets: only `.env.example`, no `.env`, no API keys, no customer data.

5. Push `main` and publish the demo release archive.

   **Option A (recommended) — GitHub Actions:** open Actions → **Release demo** →
   Run workflow and enter the product `slug` (version is optional and defaults to
   `demo_version` in `README.md`). The workflow validates the folder, blocks
   secret `.env` files, builds `<slug>-demo.zip` and creates a GitHub Release.

   **Option B — local fallback:**

   ```bash
   git add products/<slug>
   git commit -m "feat(demo): add <slug>"
   git push origin main
   ./scripts/release-demo.sh <slug>
   ```

   The script reads `demo_version` from `README.md`, creates the git tag
   `demo-<slug>-v<version>`, packages `products/<slug>` into `<slug>-demo.zip`
   and uploads it as a GitHub Release asset via `gh`.
   Download URL pattern:

   ```text
   https://github.com/acvid3/shop/releases/download/demo-<slug>-v<version>/<slug>-demo.zip
   ```

6. Publish the product page on `acvid3.com` from the README using the site publish tool
   (`portfolio-hub/tools/shop-publish`). The agent reads `README.md`, generates EN/UA
   product descriptions, and creates/updates the Store product linked to the GitHub release.

## Product README frontmatter

```yaml
---
slug: ai-email-prioritizer
title: AI Email Prioritizer
title_uk: AI Email Prioritizer
subtitle: Prioritize incoming emails with a local AI classifier
subtitle_uk: Пріоритизація вхідних листів локальним AI-класифікатором
category: ai-automation
tags: python, llm, email, automation
demo_version: 1.0.0
github_repo: acvid3/shop
github_path: products/ai-email-prioritizer
github_tag: demo-ai-email-prioritizer-v1.0.0
license: Free Demo License
image: assets/cover.png
screenshots: assets/screen-1.png, assets/screen-2.png
ui_demo_url: https://demo.acvid3.com/ai-email-prioritizer
---
```

Supported categories: `ai-automation`, `n8n-workflows`, `backend-templates`, `ai-rag-tools`, `other`.

## License

Each demo is provided as a free evaluation build under the license stated in its own
`README.md` and `LICENSE` file. Full versions and custom integrations are provided
separately after contacting the author.
