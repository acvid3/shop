import {
  DEFAULT_RULES,
  FREE_EMAIL_DOMAINS,
  SPAM_KEYWORDS,
  SIZE_LABELS,
  INDUSTRY_FIT_LABELS,
  TITLE_LABELS,
  emailDomain,
  normalizeEmail,
} from './data.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const OUTCOME_LABELS = {
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
  filtered: 'Filtered',
  rejected: 'Rejected',
  duplicate: 'Duplicate · Update',
};

export function outcomeLabel(outcome) {
  return OUTCOME_LABELS[outcome] || outcome;
}

export function cloneRules(rules = DEFAULT_RULES) {
  return structuredClone(rules);
}

export function formatTime(iso) {
  const d = iso instanceof Date ? iso : new Date(iso);
  return d.toISOString().slice(11, 23);
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function validateLead(lead) {
  const normalized = normalizeEmail(lead.email);
  const domain = emailDomain(normalized);
  const freeEmail = FREE_EMAIL_DOMAINS.includes(domain);
  const text = `${lead.name || ''} ${lead.company || ''} ${lead.message || ''}`.toLowerCase();
  const matchedKeyword = SPAM_KEYWORDS.find((keyword) => text.includes(keyword));
  const spam = Boolean(lead.isSpam || matchedKeyword);
  const requiredOk = Boolean(lead.name?.trim() && lead.company?.trim() && normalized.includes('@'));
  const syntaxOk = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(normalized);

  const checks = [
    {
      key: 'required',
      label: 'Required fields',
      status: requiredOk ? 'pass' : 'fail',
      detail: requiredOk ? 'Name, company and email are present.' : 'Missing required form fields.',
      code: 'MISSING_FIELD',
    },
    {
      key: 'syntax',
      label: 'Email syntax',
      status: syntaxOk ? 'pass' : 'fail',
      detail: syntaxOk ? `${normalized} has a valid format.` : 'Email address format is invalid.',
      code: 'INVALID_EMAIL',
    },
    {
      key: 'domain',
      label: 'Business email domain',
      status: freeEmail ? 'fail' : 'pass',
      detail: freeEmail
        ? `Personal email domain (${domain}) is filtered before enrichment.`
        : `${domain} is not a free email domain.`,
      code: 'FREE_EMAIL_DOMAIN',
    },
    {
      key: 'spam',
      label: 'Spam signals',
      status: spam ? 'fail' : 'pass',
      detail: spam
        ? `Spam signal detected${matchedKeyword ? `: "${matchedKeyword}"` : ''}.`
        : 'No spam keywords or suspicious patterns.',
      code: 'SPAM_SIGNAL',
    },
  ];

  const failed = checks.filter((check) => check.status === 'fail');
  const reasonCodes = failed.map((check) => check.code);
  const filtered = !failed.length ? false : failed.some((check) => check.code === 'FREE_EMAIL_DOMAIN') && !failed.some((check) => check.code === 'SPAM_SIGNAL');
  const outcome = !failed.length ? null : failed.some((check) => check.code === 'SPAM_SIGNAL') ? 'rejected' : 'filtered';

  return {
    passed: failed.length === 0,
    checks,
    reasons: failed.map((check) => check.detail),
    reasonCodes,
    outcome,
    filtered,
    freeEmail,
    spam,
    spamKeyword: matchedKeyword || null,
  };
}

export function buildEnrichment(lead) {
  return {
    provider: 'Clearbit (simulated)',
    company: {
      name: lead.company,
      domain: lead.domain,
      sizeCategory: lead.companySize,
      sizeLabel: SIZE_LABELS[lead.companySize] || lead.companySize,
      employees: lead.employees,
      industry: lead.industry,
      industryFit: lead.industryFit,
      industryFitLabel: INDUSTRY_FIT_LABELS[lead.industryFit] || lead.industryFit,
      location: lead.location,
      website: lead.website || lead.domain,
      description: `${lead.industry} · ${lead.employees || 'unknown'} employees · ${lead.location}`,
    },
    emailProvider: 'Hunter (simulated)',
    email: {
      address: normalizeEmail(lead.email),
      domain: lead.domain,
      status: lead.emailStatus,
      confidence: lead.emailStatus === 'verified' ? 0.97 : 0.42,
    },
  };
}

export function detectDuplicate(lead, allLeads) {
  const normalized = normalizeEmail(lead.email);
  const currentTime = new Date(lead.submittedAt).getTime();
  const earlier = allLeads
    .filter(
      (candidate) =>
        candidate.id !== lead.id &&
        normalizeEmail(candidate.email) === normalized &&
        new Date(candidate.submittedAt).getTime() < currentTime
    )
    .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))[0];

  if (!earlier) {
    return { duplicate: false, normalizedEmail: normalized };
  }
  return {
    duplicate: true,
    normalizedEmail: normalized,
    existingLeadId: earlier.id,
    existingCompany: earlier.company,
    existingContact: earlier.name,
    existingCrmId: `HUB-${earlier.id.replace('LEAD-', '')}`,
    matchReason: 'normalized email match',
  };
}

export function calculateScore(lead, rules) {
  const sizePoints = Number(rules.size[lead.companySize] ?? 0);
  const industryPoints = Number(rules.industry[lead.industryFit] ?? 0);
  const titlePoints = Number(rules.title[lead.titleLevel] ?? 0);
  const emailPoints = lead.emailStatus === 'verified' ? Number(rules.emailVerified ?? 0) : 0;

  const breakdown = [
    {
      key: 'size',
      label: 'Company size',
      detail: `${SIZE_LABELS[lead.companySize] || lead.companySize} · ${lead.employees || '—'} employees`,
      points: sizePoints,
      max: Number(rules.size.enterprise ?? 0),
    },
    {
      key: 'industry',
      label: 'Industry fit',
      detail: `${lead.industry} · ${INDUSTRY_FIT_LABELS[lead.industryFit] || lead.industryFit}`,
      points: industryPoints,
      max: Number(rules.industry.ideal ?? 0),
    },
    {
      key: 'title',
      label: 'Job title',
      detail: `${lead.jobTitle} · ${TITLE_LABELS[lead.titleLevel] || lead.titleLevel}`,
      points: titlePoints,
      max: Number(rules.title.decisionMaker ?? 0),
    },
    {
      key: 'email',
      label: 'Email quality',
      detail: lead.emailStatus === 'verified' ? 'Verified business email (Hunter)' : 'Unverified email address',
      points: emailPoints,
      max: Number(rules.emailVerified ?? 0),
    },
  ];

  const rawTotal = breakdown.reduce((sum, item) => sum + item.points, 0);
  const total = Math.max(0, Math.min(100, Math.round(rawTotal)));
  return { total, breakdown };
}

export function bandForScore(score, rules) {
  if (score >= Number(rules.thresholds.high)) return 'high';
  if (score >= Number(rules.thresholds.medium)) return 'medium';
  return 'low';
}

export function evaluateLead(lead, rules, allLeads) {
  const validation = validateLead(lead);
  if (!validation.passed) {
    const outcome = validation.outcome || 'filtered';
    return {
      ...lead,
      validation,
      enrichment: null,
      dedup: null,
      score: null,
      scoreBand: null,
      breakdown: [],
      outcome,
      route: null,
      crm: {
        action: 'skipped',
        label: 'No CRM record created',
        detail: 'Lead stopped at validation.',
      },
      reasonCodes: validation.reasonCodes,
      retries: 0,
    };
  }

  const enrichment = buildEnrichment(lead);
  const dedup = detectDuplicate(lead, allLeads);
  const scoring = calculateScore(lead, rules);
  const scoreBand = bandForScore(scoring.total, rules);
  const outcome = dedup.duplicate ? 'duplicate' : scoreBand;
  const route = rules.routing[scoreBand];
  const crm = dedup.duplicate
    ? {
        action: 'update',
        label: `Update existing contact + company (${dedup.existingCrmId})`,
        detail: `Matched ${dedup.existingLeadId} (${dedup.existingContact}) by normalized email — no duplicate created.`,
      }
    : {
        action: 'create',
        label: 'Create contact + company in HubSpot',
        detail: 'New CRM record created from enriched company and contact data.',
      };

  return {
    ...lead,
    validation,
    enrichment,
    dedup,
    score: scoring.total,
    scoreBand,
    breakdown: scoring.breakdown,
    outcome,
    route,
    crm,
    reasonCodes: dedup.duplicate ? ['DUPLICATE_EMAIL', `MATCH:${dedup.existingLeadId}`] : [],
    retries: lead.scenarioKey === 'timeout' ? 1 : 0,
  };
}

export function evaluateAll(leads, rules) {
  const map = new Map();
  for (const lead of leads) {
    map.set(lead.id, evaluateLead(lead, rules, leads));
  }
  return map;
}

export function buildStages(lead) {
  const blocked = lead.outcome === 'filtered' || lead.outcome === 'rejected';
  const stages = [
    {
      key: 'intake',
      label: 'Form received',
      detail: `${lead.source} · ${lead.name} <${lead.email}>`,
      logType: 'form_received',
      level: 'event',
      message: `Form submission received · ${lead.source} · ${lead.email}`,
      ms: 280,
    },
  ];

  if (blocked) {
    const reason = lead.reasonCodes[0];
    const reasonDetail =
      reason === 'FREE_EMAIL_DOMAIN'
        ? `Blocked: personal email domain (${emailDomain(lead.email)})`
        : reason === 'SPAM_SIGNAL'
          ? 'Blocked: spam signals detected'
          : `Blocked: ${lead.validation.reasons[0] || 'validation failed'}`;
    stages.push({
      key: 'validate',
      label: 'Validate & clean',
      detail: reasonDetail,
      status: 'error',
      logType: 'validation_failed',
      level: 'error',
      message: `Validation failed · ${lead.reasonCodes.join(', ')} · lead ${lead.id} not routed`,
      ms: 640,
    });
    for (const [key, label] of [
      ['enrich', 'Company enrichment'],
      ['verify', 'Email verification'],
      ['dedup', 'Duplicate check'],
      ['score', 'Lead scoring'],
      ['route', 'Routing'],
      ['crm', 'CRM sync'],
    ]) {
      stages.push({
        key,
        label,
        detail: 'Skipped — blocked at validation',
        status: 'skipped',
        ms: 150,
      });
    }
    return stages;
  }

  stages.push({
    key: 'validate',
    label: 'Validate & clean',
    detail: `Passed · business email (${lead.domain}) · no spam signals`,
    logType: 'validation_passed',
    level: 'ok',
    message: `Validation passed · business email ✓ · spam checks ✓ · required fields ✓`,
    ms: 460,
  });

  const timeout = lead.retries > 0;
  const company = lead.enrichment.company;
  const enrichStage = {
    key: 'enrich',
    label: 'Company enrichment',
    detail: timeout
      ? `Clearbit timeout → retry 1/3 → ${company.name} · ${company.employees} employees · ${company.industry}`
      : `Clearbit (simulated) · ${company.name} · ${company.employees} employees · ${company.industry}`,
    ms: timeout ? 1150 : 540,
  };
  if (timeout) {
    enrichStage.extraLogs = [
      {
        type: 'provider_timeout',
        level: 'error',
        message: 'Clearbit request timed out after 8 s · retry scheduled (1/3)',
      },
      {
        type: 'retry_attempt',
        level: 'warn',
        message: 'Retry 1 · reusing submitted form data, no re-submission required',
      },
      {
        type: 'enrichment_completed',
        level: 'ok',
        message: `Clearbit: ${company.name} · ${company.employees} employees · ${company.industry} · ${company.location}`,
      },
    ];
  } else {
    enrichStage.logType = 'enrichment_completed';
    enrichStage.level = 'ok';
    enrichStage.message = `Clearbit: ${company.name} · ${company.employees} employees · ${company.industry} · ${company.location}`;
  }
  stages.push(enrichStage);

  stages.push({
    key: 'verify',
    label: 'Email verification',
    detail: `Hunter (simulated) · ${lead.email} · ${lead.emailStatus}`,
    logType: lead.emailStatus === 'verified' ? 'email_verified' : 'email_unverified',
    level: lead.emailStatus === 'verified' ? 'ok' : 'warn',
    message: `Hunter: ${lead.email} is ${lead.emailStatus} (confidence ${lead.enrichment.email.confidence.toFixed(2)})`,
    ms: 430,
  });

  stages.push({
    key: 'dedup',
    label: 'Duplicate check',
    detail: lead.dedup.duplicate
      ? `Match on normalized email → existing ${lead.dedup.existingLeadId} (${lead.dedup.existingCrmId})`
      : 'No existing contact found for normalized email',
    logType: lead.dedup.duplicate ? 'duplicate_detected' : 'dedup_passed',
    level: lead.dedup.duplicate ? 'warn' : 'info',
    message: lead.dedup.duplicate
      ? `Duplicate detected · matches ${lead.dedup.existingLeadId} · CRM update mode (no new record)`
      : `Unique lead · ${lead.dedup.normalizedEmail} not found in CRM contacts`,
    ms: 330,
  });

  const breakdownText = lead.breakdown.map((b) => `${b.key} +${b.points}`).join(' · ');
  stages.push({
    key: 'score',
    label: 'Lead scoring',
    detail: `Total ${lead.score}/100 · ${breakdownText}`,
    logType: 'score_calculated',
    level: 'info',
    message: `Score ${lead.score}/100 · ${outcomeLabel(lead.scoreBand)} · rules v${lead.breakdown.length} factors`,
    ms: 600,
  });

  stages.push({
    key: 'route',
    label: 'Routing',
    detail: `${outcomeLabel(lead.scoreBand)} → ${lead.route.label} (${lead.route.channels.join(' + ')})`,
    logType: 'routed',
    level: lead.scoreBand === 'high' ? 'ok' : lead.scoreBand === 'medium' ? 'warn' : 'info',
    message: `Routed to ${lead.route.label} · ${lead.route.channels.join(', ')}`,
    ms: 380,
  });

  stages.push({
    key: 'crm',
    label: 'CRM sync',
    detail:
      lead.crm.action === 'update'
        ? `HubSpot update existing contact + company (${lead.dedup.existingCrmId}) · no duplicate created`
        : 'HubSpot create contact + company',
    logType: 'crm_synced',
    level: lead.crm.action === 'update' ? 'warn' : 'ok',
    message:
      lead.crm.action === 'update'
        ? `HubSpot: updated ${lead.dedup.existingCrmId} · no duplicate created`
        : `HubSpot: created contact + company for ${lead.enrichment.company.name}`,
    ms: 420,
  });

  return stages;
}

export class LeadEngine {
  constructor(leads, rules = DEFAULT_RULES) {
    this.rawLeads = structuredClone(leads);
    this.rules = cloneRules(rules);
    this.evaluated = evaluateAll(this.rawLeads, this.rules);
    this.events = [];
    this._eventSeq = 0;
    this.stats = {
      simulations: 0,
      retriesRecovered: 0,
      duplicatesBlocked: 0,
      crmSyncs: 0,
      ruleRecalcs: 0,
    };
    this._seedHistory();
  }

  _seedHistory() {
    const seeded = ['LEAD-1039', 'LEAD-1038', 'LEAD-1040'];
    for (const id of seeded) {
      const lead = this.evaluated.get(id);
      if (!lead) continue;
      const base = new Date(lead.submittedAt).getTime();
      const entry = (type, level, message, offset) =>
        this._pushEvent({
          leadId: lead.id,
          type,
          level,
          message,
          timestamp: new Date(base + offset).toISOString(),
        });
      if (lead.outcome === 'filtered' || lead.outcome === 'rejected') {
        entry('form_received', 'event', `Form submission received · ${lead.source} · ${lead.email}`, 0);
        entry('validation_failed', 'error', `Validation failed · ${lead.reasonCodes.join(', ')} · lead ${lead.id} not routed`, 1600);
      } else {
        entry('form_received', 'event', `Form submission received · ${lead.source} · ${lead.email}`, 0);
        entry('enrichment_completed', 'ok', `Clearbit: ${lead.company} · ${lead.employees} employees · ${lead.industry}`, 1900);
        entry(
          'score_calculated',
          'info',
          `Score ${lead.score}/100 · ${outcomeLabel(lead.scoreBand)}`,
          3200
        );
        entry('routed', lead.scoreBand === 'high' ? 'ok' : 'warn', `Routed to ${lead.route.label} · ${lead.route.channels.join(', ')}`, 4200);
        entry('crm_synced', 'ok', `HubSpot: ${lead.crm.action} contact + company`, 5000);
      }
    }
    this._eventSeq = this.events.length;
  }

  _pushEvent(evt) {
    const event = {
      seq: ++this._eventSeq,
      timestamp: evt.timestamp || new Date().toISOString(),
      leadId: evt.leadId || '—',
      type: evt.type || 'info',
      level: evt.level || 'info',
      message: evt.message || '',
    };
    this.events.push(event);
    return event;
  }

  log(partial) {
    return this._pushEvent(partial);
  }

  getLead(id) {
    return this.evaluated.get(id);
  }

  allLeads() {
    return [...this.evaluated.values()];
  }

  recalc(rules) {
    if (rules) this.rules = cloneRules(rules);
    this.evaluated = evaluateAll(this.rawLeads, this.rules);
    this.stats.ruleRecalcs += 1;
    return this.evaluated;
  }

  async runScenario(scenario, { onStageStart, onStageDone, onLog, speed = 1.4 } = {}) {
    const lead = this.evaluated.get(scenario.leadId);
    const stages = buildStages(lead);
    let elapsed = 0;
    for (const [index, stage] of stages.entries()) {
      onStageStart?.(stage, index, stages.length);
      const delay = Math.max(150, Math.round((stage.ms || 300) * speed));
      await sleep(delay);
      elapsed += delay;

      if (stage.extraLogs && stage.extraLogs.length) {
        for (const extra of stage.extraLogs) {
          const evt = this._pushEvent({
            leadId: lead.id,
            type: extra.type,
            level: extra.level,
            message: extra.message,
          });
          onLog?.(evt);
        }
      } else if (stage.logType) {
        const evt = this._pushEvent({
          leadId: lead.id,
          type: stage.logType,
          level: stage.level || 'info',
          message: stage.message || stage.detail,
        });
        onLog?.(evt);
      }

      onStageDone?.(stage, index, elapsed, delay);
    }

    this.stats.simulations += 1;
    if (lead.retries > 0) this.stats.retriesRecovered += 1;
    if (lead.outcome === 'duplicate') this.stats.duplicatesBlocked += 1;
    if (lead.crm.action !== 'skipped') this.stats.crmSyncs += 1;
    return lead;
  }
}
