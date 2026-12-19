import { DECISION_LABELS, evaluateRules } from './scenarios.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function formatTime(iso) {
  const d = iso instanceof Date ? iso : new Date(iso);
  return d.toISOString().slice(11, 23);
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export class DemoEngine {
  constructor(jobs) {
    this.jobs = new Map(jobs.map((job) => [job.jobId, structuredClone(job)]));
    const seen = new Set();
    for (const job of jobs) {
      if (job.eventId) seen.add(job.eventId);
    }
    this.seenEvents = seen;
    this.events = [];
    this._eventSeq = 0;
    this._eventBase = Date.now();
    this.stats = {
      liveRuns: 0,
      simulatedRuns: 0,
      duplicatesBlocked: 0,
      retriesRecovered: 0,
      liveCalls: 0,
    };
    this._seedHistory(jobs);
  }

  _seedHistory(jobs) {
    const recent = jobs.slice(-2);
    for (const job of recent) {
      for (const key of ['webhook_received', 'vision_completed', 'decision_made']) {
        const stage = job.stages.find((s) => s.logType === key);
        if (!stage) continue;
        this._pushEvent({
          jobId: job.jobId,
          eventId: job.eventId,
          type: stage.logType,
          message: stage.message,
          level: key === 'decision_made' ? (job.decision === 'approved' ? 'ok' : job.decision === 'rejected' ? 'error' : 'warn') : 'info',
          timestamp: new Date(new Date(job.timestamp).getTime() + 1800 + this._eventSeq * 250).toISOString(),
        });
      }
    }
    this._eventSeq = this.events.length;
  }

  _pushEvent(evt) {
    const event = {
      seq: ++this._eventSeq,
      timestamp: evt.timestamp || new Date(this._eventBase + this._eventSeq * 1200).toISOString(),
      jobId: evt.jobId || '—',
      eventId: evt.eventId || '—',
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

  getJob(jobId) {
    return this.jobs.get(jobId);
  }

  allJobs() {
    return [...this.jobs.values()];
  }

  resetSeenEvents() {
    this.seenEvents.clear();
  }

  newEventId(scenario, attempt = 1) {
    const suffix = attempt > 1 ? `-r${attempt}` : '';
    return `${scenario.eventId}${suffix}`;
  }

  isDuplicate(eventId) {
    if (this.seenEvents.has(eventId)) return true;
    this.seenEvents.add(eventId);
    return false;
  }

  async runScenario(scenario, { onStageStart, onStageDone, onLog, speed = 1 } = {}) {
    const job = this.jobs.get(scenario.jobId);
    const attempt = job._runCount ? job._runCount + 1 : 1;
    job._runCount = attempt;
    const eventId = this.newEventId(scenario, attempt);
    this.seenEvents.add(eventId);
    job.eventId = eventId;
    job.live = false;

    const startedAt = performance.now();
    let elapsed = 0;
    for (const [index, stage] of job.stages.entries()) {
      onStageStart?.(stage, index);
      const delay = Math.max(120, stage.ms * speed);
      await sleep(delay);
      elapsed += delay;
      const level =
        stage.logType === 'decision_made'
          ? job.decision === 'approved'
            ? 'ok'
            : job.decision === 'rejected'
              ? 'error'
              : 'warn'
          : stage.logType === 'webhook_received'
            ? 'event'
            : 'info';
      const evt = this._pushEvent({
        jobId: job.jobId,
        eventId,
        type: stage.logType,
        message: stage.message,
        level,
      });
      onLog?.(evt);
      onStageDone?.(stage, index, elapsed);
    }
    job.actualDurationMs = Math.round(performance.now() - startedAt + 1200);
    this.stats.simulatedRuns += 1;
    return job;
  }

  buildLiveStages({ docLabel, providerLabel }) {
    return [
      { key: 'received', label: 'Webhook received', detail: `Custom document · ${providerLabel} live test`, logType: 'webhook_received' },
      { key: 'dedup', label: 'Event deduplication', detail: 'Update ID checked against processed events', logType: 'dedup_passed' },
      { key: 'state', label: 'Job state machine', detail: 'CREATED → PROCESSING', logType: 'state_transition' },
      {
        key: 'vision',
        label: 'OCR + Vision AI verification',
        detail: `Analyzing ${docLabel} with your API key`,
        logType: 'vision_completed',
      },
      { key: 'rules', label: 'Rules engine', detail: 'Required checks and confidence thresholds evaluated', logType: 'rules_evaluated' },
      { key: 'decision', label: 'Final decision', detail: 'Decision computed by deterministic rules', logType: 'decision_made' },
      { key: 'store', label: 'Structured result stored', detail: 'Saved to this browser session only', logType: 'result_stored' },
    ];
  }

  createLiveJob({ jobId, doc, imageDataUrl, fileName, providerLabel }) {
    const timestamp = new Date().toISOString();
    const job = {
      jobId,
      key: 'live',
      live: true,
      doc,
      variant: 'valid',
      email: 'byok@example.test',
      group: 'Interactive demo (BYOK)',
      chatId: 'browser-session',
      user: '@you',
      updateId: `live-${Date.now()}`,
      eventId: `evt_live_${Date.now().toString(16)}`,
      timestamp,
      durationMs: 0,
      seed: 99,
      imageDataUrl,
      fileName,
      providerLabel,
      checks: null,
      ocrText: '',
      fields: {},
      decision: 'processing',
      reasonCodes: [],
      stages: [],
      retries: 0,
      duplicateBlocked: false,
    };
    this.jobs.set(jobId, job);
    this.seenEvents.add(job.eventId);
    return job;
  }

  finalizeLiveJob(job, raw) {
    const checks = raw.checks;
    const { decision, reasonCodes } = evaluateRules(checks);
    job.checks = checks;
    job.ocrText = raw.ocr_text || '';
    job.fields = raw.fields || {};
    job.decision = decision;
    job.reasonCodes = reasonCodes;
    const sig = checks.signature.status;
    const stamp = checks.stamp.status;
    const quality = checks.quality.status;
    const decisionText = DECISION_LABELS[decision];
    const reasonsText = reasonCodes.length ? ` · ${reasonCodes.join(', ')}` : '';
    job.stages = [
      { key: 'received', label: 'Webhook received', detail: 'Custom document uploaded in browser', logType: 'webhook_received', ms: 160 },
      { key: 'dedup', label: 'Event deduplication', detail: `Event ${job.eventId} is new`, logType: 'dedup_passed', ms: 120 },
      { key: 'state', label: 'Job state machine', detail: 'CREATED → PROCESSING', logType: 'state_transition', ms: 140 },
      {
        key: 'vision',
        label: 'OCR + Vision AI verification',
        detail: `${job.providerLabel} · signature: ${sig} · stamp: ${stamp} · quality: ${quality}`,
        logType: 'vision_completed',
        message: `LIVE Vision response · signature ${sig} (${checks.signature.confidence.toFixed(2)}) · stamp ${stamp} (${checks.stamp.confidence.toFixed(2)}) · quality ${quality} (${checks.quality.confidence.toFixed(2)})`,
        ms: 300,
      },
      {
        key: 'rules',
        label: 'Rules engine',
        detail: 'Required checks and confidence thresholds evaluated',
        logType: 'rules_evaluated',
        message: `Rules evaluated → ${decision}${reasonsText}`,
        ms: 200,
      },
      {
        key: 'decision',
        label: 'Final decision',
        detail: `${decisionText}${reasonsText}`,
        logType: 'decision_made',
        message: `DECISION: ${decision.toUpperCase()}${reasonCodes.length ? ' · ' + reasonCodes.join(', ') : ''}`,
        ms: 160,
      },
      { key: 'store', label: 'Structured result stored', detail: 'Saved to this browser session only', logType: 'result_stored', ms: 120 },
    ];
    return job;
  }

  replayWebhook(job, customEventId) {
    const eventId = customEventId || job.eventId;
    const duplicate = this.isDuplicate(eventId);
    const chain = [
      { type: 'webhook_received', level: 'event', message: `Webhook event received · ${eventId}` },
      { type: 'dedup_found', level: 'warn', message: `Event ID ${eventId} already processed` },
      { type: 'duplicate_detected', level: 'warn', message: 'Duplicate detected' },
      { type: 'existing_job_retained', level: 'info', message: `Existing job retained · ${job.jobId}` },
      { type: 'no_duplicate_job', level: 'ok', message: 'No duplicate job created' },
    ];
    const events = chain.map((item) =>
      this._pushEvent({
        jobId: job.jobId,
        eventId,
        type: item.type,
        message: item.message,
        level: item.level,
      })
    );
    if (duplicate) {
      this.stats.duplicatesBlocked += 1;
      job.duplicateBlocked = true;
    }
    return { duplicate, events };
  }

  simulateTimeoutAndRetry(job) {
    job.retries += 1;
    this.stats.retriesRecovered += 1;
    const chain = [
      { type: 'vision_request', level: 'info', message: `Vision API request started · attempt ${job.retries}` },
      { type: 'provider_timeout', level: 'error', message: 'Provider timeout after 30 s · retry scheduled (1/3)' },
      { type: 'retry_attempt', level: 'warn', message: `Retry attempt ${job.retries} · reusing stored document, no re-upload` },
      { type: 'vision_completed', level: 'ok', message: 'Vision API responded · verification recovered without losing state' },
      { type: 'decision_made', level: job.decision === 'approved' ? 'ok' : 'warn', message: `DECISION: ${job.decision.toUpperCase()} · ${job.jobId}` },
    ];
    return chain.map((item) =>
      this._pushEvent({
        jobId: job.jobId,
        eventId: job.eventId,
        type: item.type,
        message: item.message,
        level: item.level,
      })
    );
  }
}

export function normalizeLiveChecks(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Model did not return a JSON object');
  const checksIn = raw.checks || raw;
  const allowed = {
    signature: ['present', 'missing', 'uncertain'],
    stamp: ['present', 'missing', 'uncertain'],
    quality: ['pass', 'poor', 'uncertain'],
  };
  const checks = {};
  for (const key of ['signature', 'stamp', 'quality']) {
    const item = checksIn[key];
    if (!item || typeof item !== 'object') throw new Error(`Missing "${key}" check in model response`);
    const status = String(item.status || '').toLowerCase();
    if (!allowed[key].includes(status)) {
      throw new Error(`Invalid ${key}.status "${item.status}" (expected ${allowed[key].join(' | ')})`);
    }
    let confidence = Number(item.confidence);
    if (!Number.isFinite(confidence)) throw new Error(`Invalid ${key}.confidence`);
    if (confidence > 1 && confidence <= 100) confidence = confidence / 100;
    if (confidence < 0 || confidence > 1) throw new Error(`${key}.confidence must be between 0 and 1`);
    checks[key] = {
      status,
      confidence: Number(confidence.toFixed(2)),
      evidence: String(item.evidence || 'No evidence provided').slice(0, 240),
    };
  }
  const fields = {};
  if (raw.fields && typeof raw.fields === 'object') {
    for (const [k, v] of Object.entries(raw.fields)) {
      if (v == null) continue;
      fields[String(k)] = String(v);
    }
  }
  return {
    checks,
    fields,
    ocr_text: typeof raw.ocr_text === 'string' ? raw.ocr_text.substring(0, 4000) : '',
  };
}
