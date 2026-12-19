---
slug: leadflow-ai
title: LeadFlow AI
title_uk: LeadFlow AI
subtitle: Explainable B2B lead enrichment, scoring and sales routing pipeline
subtitle_uk: Прозорий пайплайн збагачення, скорингу та маршрутизації B2B-лідів
category: ai-automation
tags: lead-enrichment, lead-scoring, sales-automation, crm, hubspot, workflow-automation, demo
demo_version: 1.0.0
github_repo: acvid3/shop
github_path: products/leadflow-ai
github_tag: demo-leadflow-ai-v1.0.0
license: Free Demo License
image: assets/cover.png
screenshots: assets/screen-1.png, assets/screen-2.png, assets/screen-3.png, assets/screen-4.png, assets/screen-5-mobile.png, assets/screen-6-mobile-overview.png, assets/screen-7-tablet-landscape.png, assets/screen-8-tablet-portrait.png
ui_demo_url: https://leadflow.demo.acvid3.com
---

# LeadFlow AI

Interactive demonstration of a B2B lead enrichment, scoring and sales routing pipeline: website form intake,
validation and spam filtering, company enrichment, business email verification, duplicate detection, explainable
lead scoring, sales routing and HubSpot synchronization.

**Live demo:** https://leadflow.demo.acvid3.com

> This is an interactive technical proof-of-concept with deterministic fixtures. Clearbit, Hunter, Slack and HubSpot
> are simulated; production integrations are a separate implementation scope.

## Problem

Website leads arrive from several forms and land in a shared inbox. Sales teams manually research each company,
verify the email, decide whether the lead is worth pursuing, assign it to the right salesperson and then create or
update CRM records. That process is slow, inconsistent and often creates duplicate contacts.

LeadFlow AI demonstrates how the workflow should behave end to end:

- every submission is validated, normalized and filtered before enrichment;
- free email domains and spam submissions are blocked early with clear reasons;
- company data and email verification are resolved and shown for each lead;
- a transparent rule-based score explains why a lead is high, medium or low priority;
- routing sends each band to the correct destination (Account Executive, Inbound Pool, Nurture);
- duplicate submissions match an existing contact and update the CRM record instead of creating a duplicate;
- API timeouts are retried using the stored form payload, with a full JSON event log.

## What the demo shows

The demo has five views:

1. **Command Center** — KPIs, recent leads, routing distribution, scenario shortcuts and workflow architecture.
2. **Lead Inbox** — run one of six deterministic lead scenarios through an animated pipeline, inspect the incoming
   form submission, filter the full lead inbox, and search by name, company, email or lead ID.
3. **Lead Intelligence** — source submission, validation checks, enrichment and email verification, score
   breakdown, routing destination, CRM action and processing timeline for every lead.
4. **Rules & Routing** — edit scoring weights and High/Medium thresholds; all leads recalculate instantly and the
   preview highlights which scores, bands and routes changed.
5. **Automation Monitor** — structured JSON event trail, retry recovery, duplicate protection and CRM sync status.

### Demo scenarios

- **Qualified enterprise lead** — Enterprise SaaS CEO with verified business email → score 100 → High priority →
  Account Executive (Slack + HubSpot task) → HubSpot create.
- **Personal email filtered** — Gmail address blocked at validation before enrichment; no CRM record.
- **Medium-fit lead** — small company with good industry fit → score 63 → Inbound Pool.
- **Duplicate submission** — same normalized email as an earlier lead → duplicate detected → existing HubSpot
  contact and company updated, no duplicate created.
- **Provider timeout + retry** — simulated Clearbit timeout → retry 1/3 → enrichment completes using the stored
  form payload → routed normally.
- **Low-fit lead** — poor industry fit and unverified email → score 26 → Nurture list.

Spam submissions are also filtered and visible in the Lead Inbox and Monitor event log.

## Free demo

What works in the free demo:

- Fully interactive, deterministic pipeline simulation in the browser — no API keys, no external calls, no cost.
- Six lead scenarios plus filtering, search and full lead detail for all fixtures.
- Animated pipeline stages with progress, current stage, timing and JSON event log.
- Explainable score breakdown: company size, industry fit, job title and email verification points.
- Live editable scoring rules and routing thresholds with instant recalculation and change preview.
- Duplicate detection with normalized email matching and CRM update behavior.
- Retry simulation for provider timeouts with clear recovery logs.
- Light Editorial Sales Cockpit theme (warm paper surfaces, indigo and coral accents; self-hosted Space Grotesk display + DM Sans UI + IBM Plex Mono data fonts), app-like mobile navigation, tablet layouts and desktop dashboard.
- Responsive layout verified at 320, 360, 390, 768, 834, 1024, 1180 and 1440 px viewports.

**Demo limitations:**

- All external services (Clearbit, Hunter, Slack, HubSpot) are simulated with deterministic fixtures; no live API
  calls are made.
- Data is synthetic and illustrative (DEMO DATA); no real customer records or personal data are included.
- Rules and thresholds live in browser state only and reset on page refresh; there is no backend or persistence.
- The demo does not include an n8n workflow editor or production deployment; the production workflow/rules
  configuration is a separate implementation scope.
- Scores are deterministic business-rule points, not ML predictions.

## Full Version and Custom Solution

The **Full Version / Custom Solution** delivers a production lead automation system, for example:

- Real n8n workflows (or Python/Node services) with Webflow/form webhook intake, validation, spam filtering and
  configurable scoring rules.
- Real company enrichment and email verification provider integrations with retries, rate-limit handling and
  failure tracking.
- HubSpot contact and company create/update with strict duplicate protection and normalized email matching.
- Slack alerts and HubSpot tasks for high-priority leads, inbound queue for medium leads and nurture workflows.
- Rule configuration notes so sales teams can update scoring and routing criteria without rebuilding the workflow.
- PostgreSQL or another persistence layer, structured JSON logging, monitoring and alerting.
- Deployment, automated tests, documentation and ongoing support tailored to your forms and CRM.

To discuss a full version or custom integration, contact the author via the website contact page
(https://acvid3.com/contact) or the email listed on https://acvid3.com.

## Includes

- `demo/index.html`, `demo/styles.css` — responsive single-page interactive dashboard.
- `demo/assets/fonts/` — self-hosted OFL fonts: Space Grotesk (display), DM Sans (UI), IBM Plex Mono (data) with license files.
- `demo/js/data.js` — deterministic synthetic leads, scoring rules, scenarios and metrics.
- `demo/js/engine.js` — validation, enrichment, duplicate detection, scoring, routing, pipeline runner and event log.
- `demo/js/app.js` — UI rendering, interactions, rule editor, filters and scenario runner.
- `.env.example` — note that no environment variables are required.
- `assets/` — product screenshots.

## Requirements

- Any modern browser. No backend, build step, API keys or dependencies are required.

## Run locally

```bash
python3 -m http.server 8790 --directory demo
# open http://127.0.0.1:8790/
```

The hosted deployment runs as a static site at `https://leadflow.demo.acvid3.com`.

## Configuration

No environment variables or API keys are required. See `.env.example`.

## Architecture

```text
Website form (Webflow / contact / demo request)
      |
      v
Webhook intake + required fields validation
      |
      v
Clean & filter (email syntax, free domains, spam signals)
      |  filtered / rejected → stop, no CRM record
      v
Company enrichment (Clearbit simulated)
      |
      v
Email verification (Hunter simulated)
      |
      v
Duplicate check (normalized email match)
      |
      v
Explainable scoring (size + industry + title + email quality)
      |
      v
Routing (High → Account Executive · Medium → Inbound Pool · Low → Nurture)
      |
      v
CRM sync (HubSpot create / update, no duplicates)
```

### Default scoring rules

- Company size: enterprise 30, mid-market 24, small 12, unknown 0.
- Industry fit: ideal 30, good 20, poor 6.
- Job title: decision maker 25, manager 16, individual contributor 8.
- Email quality: verified business email +15.
- Thresholds: High ≥ 70, Medium ≥ 45, Low < 45.

All weights and thresholds are editable in the **Rules & Routing** view with instant recalculation.

## Error handling and deduplication

- Free email domains and spam submissions are stopped at validation with explicit reason codes.
- Duplicate submissions match an existing lead by normalized email and update the existing CRM record.
- The provider-timeout scenario records `provider_timeout` → `retry_attempt` → `enrichment_completed` events and
  completes without asking the user to re-submit the form.
- Every processing step appends a structured event (`form_received`, `validation_passed`, `enrichment_completed`,
  `duplicate_detected`, `score_calculated`, `routed`, `crm_synced`, etc.) visible in the Automation Monitor.

## Security considerations

- The demo is static: no API requests, no external services, no stored credentials.
- All names, emails, companies and events are synthetic demo fixtures.
- All state and rules are kept in memory only; nothing is persisted to localStorage, cookies or a server.

## License — Free Demo

Free Demo is provided for evaluation and personal/limited internal use.
No redistribution, no resale, no warranty, no guaranteed support.
Commercial licensing and custom work are available on request.

## Changelog

### 1.0.0

- Initial free demo release: Command Center, Lead Inbox with animated pipeline, Lead Intelligence, editable Rules &
  Routing with instant recalculation, Automation Monitor, six deterministic scenarios, duplicate protection and
  provider-timeout retry simulation.

## Support

Questions, full version or a custom integration: contact via https://acvid3.com/contact.
