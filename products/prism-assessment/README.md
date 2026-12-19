---
slug: prism-assessment
title: Prism Assessment
title_uk: Prism Assessment
subtitle: AI-powered competency assessment and personalized growth intelligence
subtitle_uk: Інтелектуальна оцінка компетенцій та персональні плани розвитку
category: ai-automation
tags: assessment, competency-scoring, personalized-reports, knowledge-base, people-intelligence, demo
demo_version: 1.0.0
github_repo: acvid3/shop
github_path: products/prism-assessment
github_tag: demo-prism-assessment-v1.0.0
license: Free Demo License
image: assets/cover.png
screenshots: assets/screen-1.png, assets/screen-2.png, assets/screen-3.png, assets/screen-4.png, assets/screen-5-mobile.png, assets/screen-6-mobile-overview.png, assets/screen-7-tablet-landscape.png, assets/screen-8-tablet-portrait.png
ui_demo_url: https://prism.demo.acvid3.com
---

# Prism Assessment

Interactive demonstration of an AI-style competency assessment and personalized growth reporting platform: a guided
questionnaire with multiple question formats, transparent weighted scoring, a visual competency profile, an
immutable growth report snapshot and a moderated Collective Intelligence library of shared practices.

**Live demo:** https://prism.demo.acvid3.com

> This is an interactive frontend prototype. Scoring is computed in the browser with transparent rules, and the
> "AI-style" analysis uses deterministic fixtures. It is not a clinical or psychometric instrument, and no backend,
> real AI API calls or real PDF generation are included.

## Problem

Assessment and coaching products often stop at a score. People answer a questionnaire, receive a number and are
left wondering what it means and what to do next. Teams also keep reinventing questionnaires instead of building a
reusable assessment engine, and valuable qualitative insights disappear after each cohort.

Prism Assessment demonstrates a complete product journey:

- **Reflect** — answer 12 questions across multiple choice, situational judgment, rating scale and open reflection.
- **Discover** — see section ratings and an overall index on a clear six-axis competency map.
- **Understand** — read an explanation of strengths, development areas and score contributions.
- **Improve** — follow practical recommendations with actions, examples and timeframes.
- **Grow** — reuse anonymized, moderated practices from the Collective Intelligence library.

## What the demo shows

The demo has five views:

1. **My Development** — overall index, assessment catalog, recent report snapshots, competency radar preview and
   reusable platform architecture.
2. **Assessment Studio** — interactive 12-question assessment with four question formats, progress indicator,
   question navigator, in-memory autosave and disabled Next until the current question is answered.
3. **Competency Profile** — overall index ring, radar map (current vs previous assessment), six competency scores
   with deltas, strengths, development areas and retake action.
4. **Growth Report** — print-friendly report paper with executive summary, strengths, development areas, competency
   snapshot, recommended actions, shared practices and an explicit demo disclaimer. Print / Save PDF uses the
   browser print dialog.
5. **Collective Intelligence** — searchable and filterable library of anonymized practices with competency category,
   moderation state and relevance badge for the user's current development areas.

### Assessment journey

- 12 questions across 6 competencies: Communication, Critical Thinking, Leadership, Adaptability, Decision Making,
  Emotional Intelligence.
- Four question formats: multiple choice, situational judgment, rating scale (1–5) and open response.
- Section ratings are calculated as weighted averages of their questions; the overall index is the weighted average
  of sections.
- Three deterministic profile bands: High performer (≥ 84), Balanced performer (≥ 72), Growth opportunity (< 72).
- Completing the assessment creates a new immutable report snapshot in history and compares it with the previous one.

## Free demo

What works in the free demo:

- Fully interactive assessment journey in the browser — no API keys, no external calls, no cost.
- Real JavaScript scoring from the visitor's answers, including deterministic open-text scoring.
- SVG radar chart comparing current and previous competency profiles.
- Personalized report generated from deterministic analysis fixtures, with recommendations for development areas.
- Collective Intelligence library with search, category/status filters and moderation states.
- Historical report snapshots that remain unchanged; report switcher in Profile and Report views.
- Print-friendly report layout (`Print / Save PDF` via browser print dialog).
- Responsive app-like experience on mobile, tablet portrait/landscape and desktop.
- Self-hosted OFL fonts (Space Grotesk + Inter + IBM Plex Mono), no runtime requests to third-party font CDNs.
- Human Capability Atlas visual identity: horizontal editorial navigation, square geometry, capability radar map in hero, observatory network for collective intelligence and a print-style research report.

**Demo limitations:**

- No backend, database or real user accounts; the demo profile and assessment state live in browser memory only and
  reset on page refresh or Reset demo.
- No real LLM calls: the personalized analysis and recommendations are deterministic fixtures selected from the
  computed profile.
- PDF is a print-friendly HTML layout, not a server-generated PDF file.
- The assessment is illustrative and not validated as a clinical, psychometric or hiring instrument.
- All participant names, insights and reports are synthetic demo data.
- Only one assessment is available; Team Collaboration and Strategic Thinking are shown as "coming soon" to
  illustrate the reusable catalog.

## Full Version and Custom Solution

The **Full Version / Custom Solution** delivers a production assessment and reporting platform, for example:

- Configurable assessment engine for multiple assessments, question types, sections, weights and scoring
  methodologies.
- Real AI analysis pipeline (with provider choice and privacy controls) producing personalized explanations and
  recommendations grounded in anonymized knowledge.
- Persistent customer accounts, passwordless or secure login, assessment history and immutable report snapshots.
- Collective Intelligence pipeline with categorization, anonymization, moderation, quality controls and retrieval
  into future reports.
- Server-side PDF generation with branded report templates.
- PostgreSQL storage, audit logging, monitoring and deployment tailored to your organization.
- Admin and analyst dashboards, cohort analytics and reusable assessment templates.

To discuss a full version or custom integration, contact the author via https://acvid3.com/contact.

## Includes

- `demo/index.html`, `demo/styles.css` — responsive single-page interactive demo.
- `demo/js/data.js` — competencies, questions, recommendation fixtures, insights and seed report snapshots.
- `demo/js/engine.js` — scoring engine, open-text normalization, report derivation, comparison and snapshot store.
- `demo/js/app.js` — views, radar chart, assessment flow, report rendering, insights filtering and events.
- `demo/assets/fonts/` — self-hosted OFL fonts (Space Grotesk, Inter, IBM Plex Mono) with license files.
- `.env.example` — note that no environment variables are required.
- `assets/` — product screenshots.

## Requirements

- Any modern browser. No backend, build step, API keys or dependencies are required.

## Run locally

```bash
python3 -m http.server 8792 --directory demo
# open http://127.0.0.1:8792/
```

The hosted deployment runs as a static site at `https://prism.demo.acvid3.com`.

## Configuration

No environment variables or API keys are required. See `.env.example`.

## Scoring & profiling

- Every question is linked to a competency and has a weight.
- Multiple-choice and situational options map to normalized 0–100 values.
- Rating scale answers map 1–5 to 20–100.
- Open-text answers are scored deterministically from length and presence of reflection keywords (demo heuristic,
  not an LLM evaluation).
- Section rating = weighted average of its questions; Overall index = weighted average of section ratings.
- Strengths = highest-scoring competencies (≥ 78, at least two); Development areas = lowest-scoring competencies
  (< 80, at least two).
- Report snapshots store the original scores, answers, recommendations and insights so historical reports do not
  change when new assessments or recommendations are added.

## Architecture

```text
Assessment Studio (12 prompts · 4 formats)
      |
      v
Scoring engine (question weights → section ratings → overall index)
      |
      v
Profiling & recommendations (profile band · strengths · development areas)
      |
      v
Growth Report (immutable snapshot · print-friendly)
      |
      v
Collective Intelligence (anonymized · moderated · reusable practices)
```

## Security & privacy

- The demo is static: no network requests, no external AI services, no analytics, no cookies or localStorage.
- Responses and generated reports stay in memory for the current browser session only and can be cleared with
  Reset demo.
- All records, insights and names are synthetic demo fixtures.

## License — Free Demo

Free Demo is provided for evaluation and personal/limited internal use.
No redistribution, no resale, no warranty, no guaranteed support.
Commercial licensing and custom work are available on request.

## Changelog

### 1.0.0

- Initial free demo release: five views, interactive 12-question assessment with four formats, transparent weighted
  scoring, SVG competency radar, immutable report snapshots, growth report with recommendations and print layout,
  and searchable Collective Intelligence library.

## Support

Questions, full version or a custom integration: contact via https://acvid3.com/contact.
