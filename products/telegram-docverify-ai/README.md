---
slug: telegram-docverify-ai
title: DocVerify AI
title_uk: DocVerify AI
subtitle: Telegram document verification pipeline with OCR, Vision checks and audit trail
subtitle_uk: Пайплайн перевірки документів із Telegram з OCR, Vision-перевірками та аудитом
category: ai-automation
tags: telegram, ocr, vision-llm, document-verification, workflow-automation, state-machine, demo
demo_version: 1.0.0
github_repo: acvid3/shop
github_path: products/telegram-docverify-ai
github_tag: demo-telegram-docverify-ai-v1.0.0
license: Free Demo License
image: assets/cover.png
screenshots: assets/screen-1.png, assets/screen-2.png, assets/screen-3.png, assets/screen-4.png, assets/screen-5-mobile.png, assets/screen-6-mobile-overview.png, assets/screen-7-tablet-landscape.png, assets/screen-8-tablet-portrait.png
ui_demo_url: https://docverify.demo.acvid3.com
---

# DocVerify AI

Interactive demonstration of a Telegram photo and document verification pipeline: webhook intake, event
deduplication, an explicit job state machine, OCR + Vision checks for signature / stamp / image quality, a
deterministic rules engine, and a structured JSON event trail.

**Live demo:** https://docverify.demo.acvid3.com

> This is an interactive workflow demonstration, not a deployed production Telegram bot. The production bot, multi-group Telegram webhook integration and infrastructure are a separate implementation scope.

## Problem

Field teams send photos of signed documents into Telegram groups. Checking that a document is readable, has a
signature and a stamp, and routing it to the right status is repetitive manual work. Telegram also retries webhook
deliveries, and naive integrations create duplicate jobs or lose state when an AI provider times out.

DocVerify AI demonstrates how that workflow should behave end to end:

- every Telegram update is deduplicated by event ID;
- every job moves through explicit state-machine states;
- OCR + Vision checks produce structured evidence with confidence scores;
- a deterministic rules engine makes the final decision (`approved` / `rejected` / `manual_review`);
- failed provider calls are retried without re-uploading files, and the full JSON event log is inspectable.

## What the demo shows

The demo has four views:

1. **Overview** — metrics, recent jobs, scenario shortcuts and the pipeline architecture.
2. **Interactive Demo** — run a deterministic scenario, replay a duplicate webhook, simulate a provider timeout
   and retry, or switch to **LIVE AI (BYOK)** and analyze a document with your own temporary API key.
3. **Job Details** — synthetic document preview, OCR text, extracted fields, verification checks, final decision
   and processing timeline.
4. **Processing Monitor** — in-memory JSON event log, duplicate detection chain, retry recovery and error
   handling notes.

### Demo scenarios

- **Valid document** — readable form with signature and stamp → `Approved`.
- **Missing signature** — form with no signature on the authorized line → `Rejected` · `SIGNATURE_MISSING`.
- **Poor image quality** — blurred, low-contrast photo → `Manual review` · `LOW_IMAGE_QUALITY`.
- **Duplicate webhook** — replay of an already processed event ID → duplicate detected, existing job retained, no new job.
- **Provider timeout** — simulated Vision API failure → retry scheduled, state preserved, recovered without re-upload.

Documents shown in simulated mode are generated in the browser as synthetic SVG forms (`DOC-2048`, etc.) with a
drawn signature and stamp. They contain no real personal data.

## Free demo

What works in the free demo:

- Complete interactive pipeline simulation in the browser — no API keys, no network calls, no cost.
- Deterministic fixtures for `Approved`, `Rejected` and `Manual review` decisions.
- Idempotent webhook replay demonstration and JSON event log.
- State-machine timeline, extracted fields, OCR text and per-check confidence/evidence.
- Optional **BYOK Live AI** mode: enter your own temporary provider key (OpenAI, Google Gemini or OpenRouter),
  optionally upload a PNG/JPEG test document, and get a real Vision-LLM analysis. The rules engine still makes
  the final decision.
- Thin zero-dependency Node.js server (`demo/server.mjs`) that serves the static page and proxies the optional
  live request so browser CORS restrictions do not block providers.
- Visual design: Dark Teal AI Glassmorphism theme — deep teal surfaces (#020D0E background, #071719 cards), neon teal accents (#00D6B5 / #35F0CF), translucent glass panels with backdrop blur, subtle grid and neon wave background, status colors (green #20D6A5, amber #F4B942, red #F05B63), Inter typography fallback and soft glow only on active/CTA elements.
- Product-led mobile experience: compact pipeline preview in the hero, horizontal scenario selector chips, document viewer with the synthetic sample visible in the first viewport, bottom tab navigation, sticky pipeline action bar with current-stage progress, automatic scroll to the pipeline workspace on Run, collapsible document preview during processing, collapsible stage list, highlighted final decision card, card-based job/event lists instead of wide tables, full-screen document preview, safe-area padding and 44 px touch targets.
- Responsive layout verified at 320, 360, 390, 768, 834, 1024, 1180 and 1440 px viewports with no horizontal overflow.
- Tablet experience: 768–900 px portrait keeps the app-like bottom navigation in a centered 760 px column with 3-column scenario cards; 901–1180 px landscape switches to a compact top navigation and a two-column Demo workspace (controls/document left, pipeline/result right) with a contextual sticky action bar; ≥1181 px keeps the desktop sidebar layout unchanged.
- Accessibility: keyboard-operable controls, visible focus, `prefers-reduced-motion` support.

**Demo limitations:**

- The demo visualizes the workflow and performs one live Vision analysis per BYOK request. It does not include a
  running Telegram bot, Telegram webhook registration or multi-group polling.
- Demo scenarios use deterministic fixtures rather than real OCR/Vision calls.
- No database, user accounts, CRM integration (e.g. HubSpot), scheduling or multi-tenant setup.
- Live mode analyzes one image at a time, only PNG/JPEG up to 3 MB; synthetic or non-sensitive documents only.
- Confidence scores are model estimates of visual presence, not proof of authenticity or legal validity.

## LIVE AI (BYOK) mode

The public demo costs the author nothing to run. The visitor can optionally test real Vision analysis with their
own temporary API key:

- Supported providers and models (vision-capable; update IDs if a provider retires a model):
  - OpenAI: `gpt-5.4-mini` (default, recommended), `gpt-5.4-nano` (budget), `gpt-5.4` (high quality).
  - Google Gemini: `gemini-3.8-flash` (default, recommended), `gemini-3.5-flash-lite` (budget), `gemini-3-flash-preview` (preview).
  - OpenRouter: `google/gemini-3.8-flash` (default, recommended), `qwen/qwen3-vl-8b-instruct` (budget),
    `nvidia/nemotron-3.5-super-vl:free` (free test; provider rate limits apply, synthetic samples only),
    `openai/gpt-5.4-mini` (high quality).
- The model dropdown shows a short tier badge and hint (budget / recommended / free / preview); API usage is billed
  directly by the selected provider. Free OpenRouter endpoints may have daily/per-minute limits and variable availability.
- The key is kept in the browser tab's memory only. It is **never** written to `localStorage`, `sessionStorage`,
  cookies, URLs, analytics or server logs; the demo has no persistence layer and stores event state in memory.
- The frontend sends the key to the same-origin proxy (`POST /api/analyze`) over HTTPS; the proxy forwards one
  request to the selected provider and does not cache or retain the key.
- The proxy validates provider/model against an allowlist (no arbitrary upstream URLs), limits image size and
  request body size, and applies a simple per-IP rate limit.
- After testing, revoke the temporary key and clear it with the **Clear** button.
- Do not upload real personal or sensitive documents.

If the live request fails (invalid key, no balance, CORS/network error, timeout, malformed model JSON), the UI
shows the error and offers a separate **Load simulated result** button — it never silently replaces a live
failure with a simulated result.

## Full Version and Custom Solution

The **Full Version / Custom Solution** delivers a production system, for example:

- Telegram multi-group webhook intake with strict event deduplication and duplicate-safe forwarding.
- Persistent job state machine (`CREATED → WAITING_FOR_PHOTO → WAITING_FOR_DOCUMENT → PROCESSING → APPROVED / REJECTED / MANUAL_REVIEW`), retries and fallback states.
- OCR (Tesseract/PaddleOCR) and/or Vision LLM analysis for document fields, signature, stamp and image quality.
- Configurable business rules and thresholds, confidence handling, manual-review queue.
- Storage (PostgreSQL/local storage or S3-compatible), structured JSON logging, health endpoint.
- Optional CRM/Google Sheets/HubSpot integrations, notifications and scheduled reports.
- Clean GitHub repository with automated tests, environment configuration, one-command deployment
  (Python/FastAPI + aiogram or Cloudflare Workers + Durable Objects) and documentation.
- Custom rules, document types, deployment and ongoing support.

To discuss a full version or custom integration, contact the author via the website contact page
(https://acvid3.com/contact) or the email listed on https://acvid3.com.

## Includes

- `demo/index.html`, `demo/styles.css` — responsive single-page interactive demo.
- `demo/js/documents.js` — synthetic SVG document generator (signature, stamp, poor-quality variants).
- `demo/js/scenarios.js` — deterministic fixtures and rules helpers.
- `demo/js/engine.js` — state machine runner, deduplication store, retry/dedup event simulation.
- `demo/js/providers.js` — provider adapters and BYOK client.
- `demo/js/app.js` — UI rendering and interactions.
- `demo/server.mjs` — zero-dependency static server + optional thin BYOK proxy (`/api/analyze`, `/health`).
- `demo/project.json` — example hosting config (polyhost style).
- `demo/package.json` — ES module marker for Node.
- `.env.example` — server configuration template.
- `assets/` — product screenshots.

## Requirements

- Any modern browser for the simulated demo (no backend or keys required).
- Node.js 20+ only if you want to run the local server/thin BYOK proxy (built-in `fetch`, no npm dependencies).
- Optional for LIVE mode: a temporary API key from OpenAI, Google Gemini or OpenRouter with a small balance.

## Run locally

Static simulation only (no proxy, simulated mode fully works):

```bash
python3 -m http.server 8780 --directory demo
# open http://127.0.0.1:8780/
```

Full local demo with the optional BYOK proxy:

```bash
cd demo
node server.mjs
# open http://127.0.0.1:8780/
```

In the hosted deployment this runs behind `https://docverify.demo.acvid3.com` (polyhost project using
`demo/project.json`). No API keys are needed on the server.

## Configuration

The server needs no secrets. See `.env.example`:

- `PORT` (default `8780`) — local server port. Hosting infrastructure may inject its own port.
- `BIND_HOST` (default `0.0.0.0`) — bind address for the local server.

`HOST` is intentionally ignored because hosting platforms inject it as the public hostname, not a bind address.

## API contract

The live analysis endpoint returns a unified shape regardless of provider:

```json
{
  "checks": {
    "signature": { "status": "present", "confidence": 0.96, "evidence": "Visible handwritten signature..." },
    "stamp": { "status": "present", "confidence": 0.91, "evidence": "Circular verification stamp..." },
    "quality": { "status": "pass", "confidence": 0.98, "evidence": "Text is sharp and sufficiently readable." }
  },
  "fields": {
    "document_number": "DOC-2048",
    "document_type": "Field Service Completion Form",
    "client": "Northwind Logistics"
  },
  "ocr_text": "FIELD SERVICE COMPLETION FORM ..."
}
```

The final decision is computed by the rules engine, not by the model:

- missing signature or stamp → `rejected`;
- poor/uncertain quality or uncertain visual check → `manual_review`;
- all required checks present and confidence ≥ threshold → `approved`.

## Error handling and deduplication

- Each Telegram update has a stable event ID; replaying the same event shows the causal chain:
  `Webhook event received → Event ID already processed → Duplicate detected → Existing job retained → No duplicate job created`.
- Provider timeouts are retried using the stored document without re-uploading; after retries are exhausted a
  production implementation falls back to manual review instead of failing silently.
- Live AI failures are surfaced explicitly in the UI with a separate simulated-result action.

## Security considerations

- The demo is static-first: simulated mode never makes external requests.
- API keys are never committed, never stored in environment variables by the demo, and never persisted in the
  browser. The optional proxy passes the visitor's key through per request and excludes it from logs.
- Provider endpoints and models are allowlisted; arbitrary URLs are rejected to avoid SSRF.
- Uploaded files are validated (PNG/JPEG, max 3 MB) and processed in memory; no files are persisted.
- Synthetic demo documents contain no real personal data. Do not upload real documents.

## Production implementation scope

The current demo is a browser-based workflow simulation with deterministic fixtures and an optional live
single-request Vision test. A production implementation (separate scope) would add the real Telegram bot,
persistent database, multi-group webhook handling, OCR service integration, manual-review workflow, CRM
integration, deployment and monitoring.

## License — Free Demo

Free Demo is provided for evaluation and personal/limited internal use.
No redistribution, no resale, no warranty, no guaranteed support.
Commercial licensing and custom work are available on request.

## Changelog

### 1.0.0

- Initial free demo release: interactive pipeline visualization, three verification scenarios, duplicate webhook
  and retry simulation, job details, processing monitor, synthetic SVG documents and optional BYOK live Vision
  analysis via a thin proxy.
- Mobile app-like layout: bottom navigation, sticky action bar, collapsible pipeline stages, card lists, document
  lightbox and responsive touch targets.

## Support

Questions, full version or a custom integration: contact via https://acvid3.com/contact.
