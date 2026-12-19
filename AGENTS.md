# Agent guide: publishing a product from README.md

This repository is the source of truth for free demo builds.

When an agent is asked to prepare or publish a demo product:

1. Read `products/<slug>/README.md` completely — frontmatter and all documentation sections.
2. Make sure the README contains:
   - product problem and solution,
   - what works in the Free Demo and what is intentionally limited,
   - what the Full Version / Custom service adds,
   - requirements, installation and configuration steps,
   - `.env.example` variables (never real secrets),
   - license, changelog, and support/contact CTA.
3. Check that the demo contains no secrets (`.env`, keys, tokens, private data).
   Put product screenshots under `products/<slug>/assets/` and reference them in frontmatter:
   `image: assets/cover.png` and `screenshots: assets/screen-1.png, assets/screen-2.png`.
   Relative paths are resolved by the publish tool to raw.githubusercontent.com URLs.
4. Publish the demo release archive. Preferred: run the **Release demo** GitHub
   Actions workflow manually with `slug`. Local fallback (requires GitHub CLI auth):

   ```bash
   ./scripts/release-demo.sh <slug>
   ```

   Either way tag `demo-<slug>-v<version>` is created and `<slug>-demo.zip` is
   uploaded to GitHub Releases.
5. Generate polished EN and UA product page descriptions from the README:
   - keep the Ukrainian translation natural,
   - describe the business result, not only the technical stack,
   - show a clear Demo vs Full comparison,
   - mention that the demo is limited and the full version/custom work is available on request.
6. Publish the product to `acvid3.com` with the site tool:

   ```bash
   node ../tools/shop-publish/publish.mjs \
     --readme products/<slug>/README.md \
     --description-en /tmp/<slug>.en.md \
     --description-uk /tmp/<slug>.uk.md
   ```

   The script validates the README/frontmatter and local screenshots, derives the
   GitHub download URL, converts descriptions to HTML, and creates/updates the
   product in the site Store via admin API. Use `--dry-run` with admin credentials
   to preview the diff. README-managed fields update automatically; admin-managed
   `visible`, `sort_order` and manually uploaded media are kept unless
   `--sync-admin-fields` / `--sync-media` is passed.
