import {
  SCENARIOS,
  HISTORY_JOBS,
  HISTORICAL_METRICS,
  DECISION_LABELS,
  ARCHITECTURE_STEPS,
} from './scenarios.js';
import { DemoEngine, normalizeLiveChecks, formatTime, formatDuration } from './engine.js';
import { makeDocumentSvg, svgDataUrl, svgToPngDataUrl, fileToDataUrl } from './documents.js';
import { PROVIDERS, callVisionProvider } from './providers.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const MAX_LIVE_RUNS = 5;
const MAX_FILE_BYTES = 3 * 1024 * 1024;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isMobileViewport = () => window.innerWidth <= 900;
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
const scrollBehavior = () => (prefersReducedMotion() ? 'auto' : 'smooth');

function makeInitialEngine() {
  return new DemoEngine([...HISTORY_JOBS, ...SCENARIOS]);
}

let engine = makeInitialEngine();
let toastTimer = null;

const state = {
  tab: 'overview',
  mode: 'simulated',
  selectedScenario: 'valid',
  selectedJobId: 'JOB-1042',
  monitorTargetJobId: 'JOB-1042',
  running: false,
  pipeline: null,
  pipelineElapsed: 0,
  pipelineStatus: 'Ready',
  pipelineTone: 'neutral',
  resultJobId: 'JOB-1042',
  resultDuplicate: false,
  liveFile: null,
  liveRuns: 0,
  provider: 'openai',
  model: PROVIDERS.openai.defaultModel,
  liveError: null,
  liveErrorJobId: null,
  dedupChain: null,
  monitorFilter: 'all',
  demoLog: [],
  stagesExpanded: false,
  monitorLimit: 30,
};

function scenarioByKey(key) {
  return SCENARIOS.find((item) => item.key === key) || SCENARIOS[0];
}

function currentScenario() {
  return scenarioByKey(state.selectedScenario);
}

function currentJob() {
  return engine.getJob(state.resultJobId) || engine.getJob(currentScenario().jobId);
}

function decisionPill(decision, extraClass = '') {
  const label = DECISION_LABELS[decision] || decision || 'Unknown';
  return `<span class="pill pill-${esc(decision || 'neutral')} ${extraClass}">${esc(label)}</span>`;
}

function showToast(message, tone = '') {
  const el = $('#toast');
  el.className = `notice ${tone}`;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
}

function jobDocumentImage(job) {
  if (job.live && job.imageDataUrl) {
    return { src: job.imageDataUrl, isUploaded: true };
  }
  const svg = makeDocumentSvg({ ...job.doc, variant: job.variant, seed: job.seed });
  return { src: svgDataUrl(svg), svg };
}

function docMetaHtml(job) {
  if (job.live) {
    return [
      ['File', job.fileName || 'uploaded image'],
      ['Provider', job.providerLabel || 'BYOK'],
      ['Job', job.jobId],
      ['Source', 'Your uploaded image'],
    ]
      .map(
        ([label, value]) => `<div class="doc-meta-item"><div class="doc-meta-label">${esc(label)}</div><div class="doc-meta-value">${esc(value)}</div></div>`
      )
      .join('');
  }
  return [
    ['Document', job.doc.docNumber],
    ['Client', job.doc.client],
    ['Work order', job.doc.workOrder],
    ['Total', job.doc.amount],
    ['Telegram user', job.user],
    ['Group', job.group],
  ]
    .map(
      ([label, value]) => `<div class="doc-meta-item"><div class="doc-meta-label">${esc(label)}</div><div class="doc-meta-value">${esc(value)}</div></div>`
    )
    .join('');
}

function tableRowStatus(decision) {
  return decisionPill(decision);
}

/* ---------------- Navigation ---------------- */

function goto(tab) {
  state.tab = tab;
  document.body.classList.remove('tab-overview', 'tab-demo', 'tab-details', 'tab-monitor');
  document.body.classList.add(`tab-${tab}`);
  $$('#main-nav .nav-btn, #bottom-nav .bottom-nav-btn, #tablet-nav .tablet-nav-btn').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', btn.closest('#bottom-nav, #tablet-nav') ? 'page' : 'true');
    else btn.removeAttribute('aria-current');
  });
  $$('.tab').forEach((section) => section.classList.toggle('active', section.id === `tab-${tab}`));
  if (tab === 'overview') renderOverview();
  if (tab === 'demo') renderDemoAll();
  if (tab === 'details') renderDetails();
  if (tab === 'monitor') renderMonitor();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------------- Overview ---------------- */

function renderOverview() {
  const m = HISTORICAL_METRICS;
  const sessionRuns = engine.stats.simulatedRuns + engine.stats.liveRuns;
  const stats = [
    { label: 'Total jobs processed', value: m.processed + sessionRuns, sub: 'Demo dataset + this session', cls: '' },
    { label: 'Approved', value: m.approved, sub: `${Math.round((m.approved / m.processed) * 100)}% of all jobs`, cls: 'stat-green' },
    { label: 'Rejected', value: m.rejected, sub: 'Failed required checks', cls: 'stat-red' },
    { label: 'Manual review', value: m.manualReview, sub: 'Low quality or low confidence', cls: 'stat-amber' },
  ];
  $('#overview-stats').innerHTML = stats
    .map(
      (s) => `
      <div class="stat-card ${s.cls}">
        <div class="stat-label">${esc(s.label)}</div>
        <div class="stat-value">${esc(s.value)}</div>
        <div class="stat-sub">${esc(s.sub)}</div>
      </div>`
    )
    .join('');

  const mini = [
    ['Avg processing time', `${m.avgSeconds.toFixed(1)} s`],
    ['Approval rate', `${Math.round((m.approved / m.processed) * 100)}%`],
    ['Duplicates blocked', m.duplicatesBlocked + engine.stats.duplicatesBlocked],
    ['Retries recovered', m.retriesRecovered + engine.stats.retriesRecovered],
    ['Session runs', sessionRuns],
  ];
  $('#overview-mini').innerHTML = mini
    .map(([label, value]) => `<div class="mini-metric"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`)
    .join('');

  const jobs = engine
    .allJobs()
    .filter((job) => job.decision !== 'processing')
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 6);

  $('#overview-jobs').innerHTML = `
    <thead>
      <tr><th>Job</th><th>Document</th><th>Checks</th><th>Decision</th><th>Time (UTC)</th></tr>
    </thead>
    <tbody>
      ${jobs
        .map(
          (job) => `
        <tr class="clickable" data-job="${esc(job.jobId)}">
          <td class="mono nowrap">${esc(job.jobId)}</td>
          <td class="nowrap">${esc(job.live ? job.fileName || 'uploaded image' : job.doc.docNumber)}</td>
          <td class="muted nowrap">${esc(job.checks ? `sig ${job.checks.signature.status} · stamp ${job.checks.stamp.status}` : '—')}</td>
          <td>${tableRowStatus(job.decision)}</td>
          <td class="mono muted nowrap">${esc(formatTime(job.timestamp))}</td>
        </tr>`
        )
        .join('')}
    </tbody>`;

  $$('#overview-jobs tbody tr').forEach((tr) => {
    tr.addEventListener('click', () => {
      state.selectedJobId = tr.dataset.job;
      renderJobSelect();
      goto('details');
    });
  });

  const mobileJobs = $('#overview-jobs-mobile');
  if (mobileJobs) {
    mobileJobs.innerHTML = jobs
      .map(
        (job) => `
      <button class="mobile-job-card" data-job="${esc(job.jobId)}" type="button">
        <span class="mobile-job-top">
          <span class="mobile-job-id">${esc(job.jobId)}</span>
          ${decisionPill(job.decision)}
        </span>
        <span class="mobile-job-main">${esc(job.live ? job.fileName || 'uploaded image' : job.doc.docNumber)} · ${esc(job.live ? 'Uploaded image' : job.doc.client)}</span>
        <span class="mobile-job-meta"><span>${esc(job.checks ? `sig ${job.checks.signature.status} · stamp ${job.checks.stamp.status}` : 'no checks')}</span><span>${esc(formatTime(job.timestamp))}</span></span>
      </button>`
      )
      .join('');
    $$('#overview-jobs-mobile .mobile-job-card').forEach((card) => {
      card.addEventListener('click', () => {
        state.selectedJobId = card.dataset.job;
        renderJobSelect();
        goto('details');
      });
    });
  }

  $('#overview-scenarios').innerHTML = SCENARIOS.map(
    (scenario) => `
      <button class="scenario-card" type="button" data-scenario="${esc(scenario.key)}" aria-pressed="${scenario.key === state.selectedScenario ? 'true' : 'false'}">
        <span class="scenario-card-top">
          <span class="scenario-name">${esc(scenario.title)}</span>
          ${decisionPill(scenario.expected)}
        </span>
        <span class="scenario-desc">${esc(scenario.description)}</span>
      </button>`
  ).join('');
  bindScenarioCards($('#overview-scenarios'));

  $('#architecture-grid').innerHTML = ARCHITECTURE_STEPS.map(
    (step, i) => `
      <div class="arch-step">
        <div class="arch-num">${String(i + 1).padStart(2, '0')}</div>
        <div class="arch-title">${esc(step.title)}</div>
        <div class="arch-detail">${esc(step.detail)}</div>
      </div>`
  ).join('');
}

function bindScenarioCards(container) {
  $$('.scenario-card', container).forEach((card) => {
    card.addEventListener('click', () => selectScenario(card.dataset.scenario, true));
  });
}

function renderSideScenarios() {
  $('#side-scenarios').innerHTML = SCENARIOS.map(
    (scenario) => `
      <li>
        <button data-scenario="${esc(scenario.key)}">
          <span>${esc(scenario.title)}</span>
          <span class="pill pill-${esc(scenario.expected)}" style="padding:2px 7px;font-size:10px">${esc(DECISION_LABELS[scenario.expected])}</span>
        </button>
      </li>`
  ).join('');
  $$('#side-scenarios button').forEach((btn) => {
    btn.addEventListener('click', () => selectScenario(btn.dataset.scenario, true));
  });
}

function selectScenario(key, goDemo = false) {
  if (state.running) return;
  state.selectedScenario = key;
  state.liveFile = null;
  state.liveError = null;
  state.resultDuplicate = false;
  state.stagesExpanded = false;
  state.demoLog = [];
  setDocCollapsed(false);
  const scenario = currentScenario();
  state.resultJobId = scenario.jobId;
  state.selectedJobId = scenario.jobId;
  state.monitorTargetJobId = scenario.jobId;
  if (goDemo && state.tab !== 'demo') goto('demo');
  resetPipelinePreview();
  renderAll();
}

/* ---------------- Demo ---------------- */

function resetPipelinePreview() {
  if (state.mode === 'live') {
    const provider = PROVIDERS[state.provider];
    const stages = engine.buildLiveStages({
      docLabel: state.liveFile?.name || `${currentScenario().doc.docNumber}.png`,
      providerLabel: provider?.label || state.provider,
    });
    state.pipeline = {
      stages: stages.map((stage) => ({ ...stage, state: 'pending', time: '' })),
      progress: 0,
    };
  } else {
    const job = engine.getJob(currentScenario().jobId);
    state.pipeline = {
      stages: job.stages.map((stage) => ({
        key: stage.key,
        label: stage.label,
        detail: stage.detail,
        state: 'pending',
        time: '',
      })),
      progress: 0,
    };
  }
  state.pipelineElapsed = 0;
  state.pipelineStatus = 'Ready';
  state.pipelineTone = 'neutral';
}

function renderModeUi() {
  const isLive = state.mode === 'live';
  $('#mode-simulated').classList.toggle('active', !isLive);
  $('#mode-live').classList.toggle('active', isLive);
  $('#upload-panel').classList.toggle('hidden', !isLive);
  $('#byok-panel').classList.toggle('hidden', !isLive);
  const pill = $('#global-mode-pill');
  pill.className = `pill ${isLive ? 'pill-live' : 'pill-sim'}`;
  pill.innerHTML = isLive
    ? '<span class="pill-full">Interactive demo · LIVE AI (BYOK)</span><span class="pill-short">LIVE · BYOK</span>'
    : '<span class="pill-full">Interactive demo · simulated data</span><span class="pill-short">Demo · simulated</span>';
  $('#btn-run').textContent = isLive ? 'Run LIVE analysis' : 'Run pipeline';
  $('#demo-doc-badge').textContent = state.liveFile && isLive ? 'Uploaded image' : 'Synthetic sample';
  renderUploadText();
  updateKeyStatus();
  renderProviderOptions();
}

function renderProviderOptions() {
  const providerSelect = $('#byok-provider');
  const modelSelect = $('#byok-model');
  if (!providerSelect.options.length) {
    providerSelect.innerHTML = Object.values(PROVIDERS)
      .map((p) => `<option value="${esc(p.id)}">${esc(p.label)}</option>`)
      .join('');
  }
  const provider = PROVIDERS[state.provider];
  providerSelect.value = state.provider;
  const models = provider.models;
  if (!models.some((item) => item.id === state.model)) state.model = provider.defaultModel;
  modelSelect.innerHTML = models
    .map((item) => `<option value="${esc(item.id)}">${esc(item.label)} · ${esc(item.badge)}</option>`)
    .join('');
  modelSelect.value = state.model;
  const keyInput = $('#byok-key');
  if (keyInput) keyInput.placeholder = provider.keyHint;
  $('#byok-runs-left').textContent = `Live runs left in this session: ${Math.max(0, MAX_LIVE_RUNS - state.liveRuns)}`;
  updateModelHint();
}

function updateModelHint() {
  const hint = $('#byok-model-hint');
  if (!hint) return;
  const option = PROVIDERS[state.provider]?.models.find((item) => item.id === state.model);
  hint.textContent = option
    ? `${option.note} API usage is billed directly by your provider.`
    : 'API usage is billed directly by your provider.';
}

function renderUploadText() {
  const textEl = $('#live-file-text');
  const thumb = $('#live-file-thumb');
  if (!textEl) return;
  if (state.liveFile) {
    textEl.innerHTML = `<strong>${esc(state.liveFile.name)}</strong>${(state.liveFile.size / 1024).toFixed(0)} KB · click to replace · synthetic or non-sensitive only`;
    thumb.src = state.liveFile.dataUrl;
    thumb.classList.remove('hidden');
  } else {
    textEl.innerHTML =
      '<strong>Upload a test document</strong>PNG or JPEG · max 3 MB · synthetic or non-sensitive only';
    thumb.classList.add('hidden');
    thumb.removeAttribute('src');
  }
}

function updateKeyStatus() {
  const input = $('#byok-key');
  const el = $('#byok-key-status');
  if (!input || !el) return;
  const hasKey = input.value.trim().length > 0;
  el.textContent = hasKey
    ? 'Key entered in memory only · not saved or logged.'
    : 'Key not entered · simulated mode remains fully available.';
}

function renderDemoScenarios() {
  $('#demo-scenarios').innerHTML = SCENARIOS.map((scenario) => {
    const selected = scenario.key === state.selectedScenario;
    return `
      <button class="scenario-card ${selected ? 'active' : ''}" type="button" data-scenario="${esc(scenario.key)}" aria-pressed="${selected ? 'true' : 'false'}">
        <span class="scenario-card-top">
          <span class="scenario-name">${esc(scenario.title)}</span>
          ${decisionPill(scenario.expected)}
        </span>
        <span class="scenario-desc">${esc(scenario.description)}</span>
      </button>`;
  }).join('');
  bindScenarioCards($('#demo-scenarios'));
}

function renderDemoDocPreview() {
  const scenario = currentScenario();
  const frame = $('#demo-doc-frame');
  const meta = $('#demo-doc-meta');
  if (state.mode === 'live' && state.liveFile) {
    frame.innerHTML = `<div class="doc-viewer"><img src="${esc(state.liveFile.dataUrl)}" alt="Uploaded test document" /><div class="doc-scan" aria-hidden="true"><span class="doc-chip">BYOK · UPLOADED IMAGE</span><i class="scan-corner tl"></i><i class="scan-corner tr"></i><i class="scan-corner bl"></i><i class="scan-corner br"></i></div></div>`;
    meta.innerHTML = [
      ['File', state.liveFile.name],
      ['Size', `${(state.liveFile.size / 1024).toFixed(0)} KB`],
      ['Provider', PROVIDERS[state.provider]?.label || state.provider],
      ['Mode', 'LIVE AI (your key)'],
    ]
      .map(
        ([label, value]) => `<div class="doc-meta-item"><div class="doc-meta-label">${esc(label)}</div><div class="doc-meta-value">${esc(value)}</div></div>`
      )
      .join('');
  } else {
    const svg = makeDocumentSvg({ ...scenario.doc, variant: scenario.key, seed: scenario.seed });
    frame.innerHTML = `<div class="doc-viewer"><img src="${esc(svgDataUrl(svg))}" alt="Synthetic sample document ${esc(scenario.doc.docNumber)}" /><div class="doc-scan" aria-hidden="true"><span class="doc-chip">TELEGRAM · IMAGE RECEIVED</span><i class="scan-corner tl"></i><i class="scan-corner tr"></i><i class="scan-corner bl"></i><i class="scan-corner br"></i></div></div>`;
    meta.innerHTML = docMetaHtml(scenario);
  }
  $('#demo-doc-badge').textContent = state.mode === 'live' && state.liveFile ? 'Uploaded image' : 'Synthetic sample';
}

function renderPipeline() {
  const pipeline = state.pipeline;
  if (!pipeline) return;
  const statusEl = $('#pipeline-status');
  statusEl.className = `pill pill-${state.pipelineTone}`;
  statusEl.textContent = state.pipelineStatus;
  const runningIdx = pipeline.stages.findIndex((stage) => stage.state === 'running');
  $('#pipeline-elapsed').textContent = runningIdx >= 0
    ? `${runningIdx + 1}/${pipeline.stages.length} · ${state.pipelineElapsed ? formatDuration(state.pipelineElapsed) : '0 ms'}`
    : state.pipelineElapsed
      ? formatDuration(state.pipelineElapsed)
      : '—';
  const bar = $('#pipeline-progress');
  bar.style.width = `${pipeline.progress}%`;
  const track = $('#pipeline-progress-track');
  if (track) track.setAttribute('aria-valuenow', String(pipeline.progress || 0));
  bar.classList.toggle('done', state.pipelineTone === 'approved');
  bar.classList.toggle('error', state.pipelineTone === 'rejected' || state.pipelineTone === 'failed');

  const total = pipeline.stages.length;
  const visible = new Set();
  if (!state.stagesExpanded) {
    const runningIdx = pipeline.stages.findIndex((s) => s.state === 'running');
    if (runningIdx >= 0) {
      for (let i = runningIdx - 1; i <= runningIdx + 2; i++) if (i >= 0 && i < total) visible.add(i);
    } else if (pipeline.progress >= 100) {
      for (let i = Math.max(0, total - 3); i < total; i++) visible.add(i);
    } else {
      for (let i = 0; i < Math.min(3, total); i++) visible.add(i);
    }
  }
  const list = $('#pipeline-stages');
  list.innerHTML = pipeline.stages
    .map((stage, i) => {
      const done = stage.state === 'done';
      const running = stage.state === 'running';
      const error = stage.state === 'error';
      const cls = running ? 'running' : error ? 'error' : done ? 'done' : '';
      const hiddenCls = !state.stagesExpanded && !visible.has(i) ? 'stage-mobile-hidden' : '';
      const mark = error ? '!' : done ? '✓' : String(i + 1);
      const displayDetail = stage.state === 'pending' ? 'Waiting for previous stages' : stage.detail;
      return `
        <li class="stage ${cls} ${hiddenCls}" data-stage="${esc(stage.key)}"${running ? ' aria-current="step"' : ''}>
          <div class="stage-dot"><span>${mark}</span></div>
          <div class="stage-content">
            <div class="stage-label-row">
              <span class="stage-label">${esc(stage.label)}</span>
              <span class="stage-time">${esc(stage.time || (running ? 'running…' : ''))}</span>
            </div>
            <div class="stage-detail">${esc(displayDetail)}</div>
          </div>
        </li>`;
    })
    .join('');
  const toggleBtn = $('#btn-toggle-stages');
  if (toggleBtn) {
    const hiddenCount = total - (state.stagesExpanded ? total : visible.size);
    toggleBtn.textContent = state.stagesExpanded ? 'Show active stage only' : `View all stages (${total})`;
    toggleBtn.dataset.hidden = String(hiddenCount);
  }
  updateMobileBar();
}

function logLineHtml(evt) {
  const type = evt.type || 'info';
  return `<div class="log-line ${esc(evt.level || 'info')}"><span class="log-time">${esc(formatTime(evt.timestamp))}</span><span class="log-type">${esc(type.padEnd(18))}</span><span class="log-msg">${esc(evt.message)}</span></div>`;
}

function pushDemoLog(evt) {
  state.demoLog.push(evt);
  if (state.demoLog.length > 120) state.demoLog.shift();
  const logEl = $('#demo-log');
  logEl.insertAdjacentHTML('beforeend', logLineHtml(evt));
  logEl.scrollTop = logEl.scrollHeight;
}

function renderDemoLog() {
  const logEl = $('#demo-log');
  logEl.innerHTML = state.demoLog.length
    ? state.demoLog.map(logLineHtml).join('')
    : '<div class="log-msg" style="color:#64748b">Pipeline log will appear here when you run a scenario or LIVE analysis.</div>';
  logEl.scrollTop = logEl.scrollHeight;
}

function renderDemoResult() {
  const container = $('#demo-result');
  const job = currentJob();
  const err = state.liveError;
  container.className = 'result-panel';

  if (err) {
    container.classList.add('result-failed');
    container.innerHTML = `
      <div class="result-head">
        <div class="result-title">Live analysis failed</div>
        <span class="pill pill-failed">LIVE error</span>
      </div>
      <p class="muted-note" style="margin: 0">The LIVE request did not complete. Nothing was silently replaced with a simulated result.</p>
      <div class="error-actions">
        <button class="btn btn-small btn-primary" id="btn-fallback-run">Load simulated result</button>
      </div>`;
    const btn = $('#btn-fallback-run');
    if (btn) {
      btn.addEventListener('click', async () => {
        state.liveError = null;
        state.mode = 'simulated';
        resetPipelinePreview();
        renderDemoAll();
        await runSimulated();
      });
    }
    return;
  }

  if (state.running) {
    const current = state.pipeline?.stages?.find((stage) => stage.state === 'running');
    container.classList.add('result-processing');
    container.innerHTML = `
      <div class="result-head">
        <div class="result-title">Decision</div>
        <span class="pill pill-processing">Evaluating</span>
      </div>
      <div class="result-pending">
        <span class="result-pending-dot"></span>
        <div>
          <div class="result-pending-title">Verification in progress</div>
          <div class="result-pending-sub">${esc(current?.label || 'Running pipeline checks')} — the final decision appears when all stages complete.</div>
        </div>
      </div>`;
    return;
  }

  if (state.mode === 'live' && (!job || !job.live)) {
    container.innerHTML = `<div class="result-title">Result</div><p class="muted-note" style="margin: 6px 0 0">Run a LIVE analysis to see the real Vision result. Simulated scenarios remain available in Simulated mode.</p>`;
    return;
  }

  const ranInSession = Boolean(job && (job._runCount || job.live));
  if (state.mode === 'simulated' && !ranInSession) {
    container.classList.add('result-ready');
    container.innerHTML = `<div class="result-title">Decision</div><p class="muted-note" style="margin: 6px 0 0">Ready to verify · select a scenario and run the pipeline to see the structured decision.</p>`;
    return;
  }

  if (!job || job.decision === 'processing') {
    container.innerHTML = `<div class="result-title">Result</div><p class="muted-note" style="margin: 6px 0 0">Run a scenario to see the structured decision.</p>`;
    return;
  }

  container.classList.add(`result-${job.decision}`);
  const reasons = job.reasonCodes || [];
  const checksNames = { signature: 'Signature', stamp: 'Stamp', quality: 'Image quality' };
  const checksHtml = ['signature', 'stamp', 'quality']
    .map((key) => {
      const check = job.checks?.[key];
      if (!check) return '';
      return `
        <div class="result-check">
          <div class="result-check-top">
            <span class="result-check-name">${checksNames[key]}</span>
            <span class="check-status ${esc(check.status)}">${esc(check.status)}</span>
          </div>
          <div class="result-check-conf">${check.confidence.toFixed(2)}</div>
        </div>`;
    })
    .join('');

  const totalStages = 9;
  const doneStages = (job.stages && job.stages.length) || totalStages;
  const time = job.actualDurationMs || job.durationMs || state.pipelineElapsed;
  const summary =
    job.decision === 'approved'
      ? 'Document passed all required checks.'
      : job.decision === 'rejected'
        ? 'Required verification checks failed.'
        : 'Human review required before a final decision.';

  container.innerHTML = `
    <div class="result-head">
      <div class="result-title">Verification complete</div>
      <span class="pill ${job.live ? 'pill-live' : 'pill-sim'}">${job.live ? 'LIVE · your key' : 'SIMULATED'}</span>
    </div>
    <div class="result-hero">
      <div class="result-hero-main">
        <div class="result-decision-value">${esc(DECISION_LABELS[job.decision] || job.decision)}</div>
        <div class="result-decision-sub">${esc(summary)}</div>
      </div>
      <div class="result-hero-side">
        <div class="result-meta-item"><span>Job</span><strong class="mono">${esc(job.jobId)}</strong></div>
        <div class="result-meta-item"><span>Time</span><strong>${esc(formatDuration(time))}</strong></div>
        <div class="result-meta-item"><span>Stages</span><strong>${esc(doneStages)} / ${totalStages}</strong></div>
      </div>
    </div>
    ${checksHtml ? `<div class="result-checks">${checksHtml}</div>` : ''}
    ${reasons.length ? `<div class="reason-list">${reasons.map((code) => `<span class="reason-chip ${job.decision === 'manual_review' ? 'warn' : ''}">${esc(code)}</span>`).join('')}</div>` : ''}
    ${state.resultDuplicate ? `<div class="notice notice-warn" style="margin-top:10px">Duplicate webhook ignored — existing job retained, no duplicate job created.</div>` : ''}`;
}

function renderDemoControls() {
  const running = state.running;
  $('#btn-run').disabled = running;
  const hasRun = Boolean(state.resultJobId && (state.demoLog.length > 0 || state.resultJobId.startsWith('JOB-LIVE')));
  $('#btn-replay').disabled = running || !hasRun;
  $('#btn-timeout').disabled = running || !hasRun;
  $('#btn-demo-details').disabled = running || !state.resultJobId;
  $$('.mode-btn').forEach((btn) => { btn.disabled = running; });
  updateMobileBar();
}

function isResultCardVisible() {
  const result = $('#demo-result');
  const bar = $('#mobile-action-bar');
  if (!result) return false;
  const rect = result.getBoundingClientRect();
  const barTop = bar ? bar.getBoundingClientRect().top : window.innerHeight;
  return rect.top < barTop - 60 && rect.bottom > 90;
}

function updateMobileBar() {
  const scenarioLabel = $('#mab-scenario');
  const statusLabel = $('#mab-status');
  const primary = $('#btn-mobile-primary');
  const replay = $('#btn-mobile-replay');
  const fill = $('#mab-progress-fill');
  if (!scenarioLabel || !statusLabel || !primary) return;

  const running = state.running;
  const hasRun = Boolean(state.resultJobId && (state.demoLog.length > 0 || state.resultJobId.startsWith('JOB-LIVE')));
  const done = (state.pipeline?.progress || 0) >= 100 && hasRun && !state.liveError;
  const scenarioTitle =
    state.mode === 'live'
      ? state.liveFile?.name || `Synthetic ${currentScenario().doc.docNumber}`
      : currentScenario().title;
  scenarioLabel.textContent = scenarioTitle;
  const progress = state.pipeline?.progress || 0;
  const runningStage = state.pipeline?.stages?.find((stage) => stage.state === 'running');
  statusLabel.textContent = running
    ? `${runningStage?.label || 'Processing'} · ${progress}%`
    : state.liveError
      ? 'LIVE error'
      : done
        ? `${DECISION_LABELS[currentJob()?.decision] || state.pipelineStatus} · ${formatDuration(state.pipelineElapsed || 0)}`
        : state.pipelineStatus || 'Ready';
  if (fill) fill.style.width = `${progress}%`;

  primary.disabled = running;
  if (running) {
    primary.textContent = 'Processing…';
    primary.dataset.action = 'none';
  } else if (state.liveError) {
    primary.textContent = 'Retry';
    primary.dataset.action = 'retry';
  } else if (done) {
    const visible = isResultCardVisible();
    primary.textContent = visible ? 'Job details' : 'View result';
    primary.dataset.action = visible ? 'details' : 'result';
  } else {
    primary.textContent = state.mode === 'live' ? 'Run LIVE AI' : 'Run pipeline';
    primary.dataset.action = state.mode === 'live' ? 'run-live' : 'run-sim';
  }
  if (replay) {
    replay.hidden = !hasRun || running;
  }
  const miniStatus = $('#scenario-pipeline-status');
  if (miniStatus) {
    miniStatus.textContent = running
      ? `Running · ${progress}%`
      : state.liveError
        ? 'LIVE error'
        : done
          ? (DECISION_LABELS[currentJob()?.decision] || state.pipelineStatus)
          : state.mode === 'live'
            ? 'Ready · BYOK'
            : 'Ready';
    miniStatus.className = `pipeline-mini-status ${running ? 'running' : state.liveError ? 'error' : done ? 'done' : ''}`;
  }
  updateTabletSticky();
}

function updateTabletSticky() {
  const bar = $('#mobile-action-bar');
  if (!bar) return;
  const landscapeTablet = window.innerWidth >= 901 && window.innerWidth <= 1180;
  if (!landscapeTablet) {
    bar.classList.remove('tablet-visible');
    return;
  }
  const runBtn = $('#btn-run');
  const rect = runBtn ? runBtn.getBoundingClientRect() : null;
  const runVisible = Boolean(rect && rect.bottom > 80 && rect.top < window.innerHeight - 80);
  bar.classList.toggle('tablet-visible', state.tab === 'demo' && !runVisible);
}

function renderDemoAll() {
  if (!state.pipeline) resetPipelinePreview();
  renderModeUi();
  renderDemoScenarios();
  renderDemoDocPreview();
  renderPipeline();
  renderDemoResult();
  renderDemoLog();
  renderDemoControls();
  const errEl = $('#live-error');
  if (state.liveError) {
    errEl.textContent = state.liveError;
    errEl.classList.remove('hidden');
  } else {
    errEl.classList.add('hidden');
  }
}

function setDocCollapsed(collapsed) {
  const panel = $('#demo-doc-panel');
  const btn = $('#btn-toggle-doc');
  if (!panel) return;
  panel.classList.toggle('is-collapsed', Boolean(collapsed));
  if (btn) btn.textContent = collapsed ? 'Show' : 'Hide';
}

function scrollToPipeline() {
  const panel = $('#pipeline-panel');
  if (!panel) return;
  if (!isMobileViewport()) {
    if (window.innerWidth <= 1180) {
      requestAnimationFrame(() => {
        panel.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      });
    }
    return;
  }
  setDocCollapsed(true);
  requestAnimationFrame(() => {
    panel.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  });
}

function scrollToResult() {
  const result = $('#demo-result');
  if (!result) return;
  result.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
}

async function runSimulated() {
  if (state.running) return;
  state.running = true;
  state.liveError = null;
  state.resultDuplicate = false;
  state.stagesExpanded = false;
  state.demoLog = [];
  const scenario = currentScenario();
  const job = engine.getJob(scenario.jobId);
  state.resultJobId = scenario.jobId;
  state.selectedJobId = scenario.jobId;
  state.monitorTargetJobId = scenario.jobId;
  state.pipeline = {
    stages: job.stages.map((stage) => ({ key: stage.key, label: stage.label, detail: stage.detail, state: 'pending', time: '' })),
    progress: 0,
  };
  state.pipelineElapsed = 0;
  state.pipelineStatus = 'Running';
  state.pipelineTone = 'processing';
  renderDemoAll();
  updateJobSelects();
  scrollToPipeline();

  let elapsed = 0;
  // Slow enough for the visitor to follow each stage visually (~5 s total).
  const speed = 2.0;
  await engine.runScenario(scenario, {
    speed,
    onStageStart: (stage, index) => {
      const item = state.pipeline.stages[index];
      if (!item) return;
      item.state = 'running';
      state.pipeline.progress = Math.round((index / state.pipeline.stages.length) * 100);
      renderPipeline();
    },
    onStageDone: (stage, index, ms) => {
      const item = state.pipeline.stages[index];
      if (!item) return;
      elapsed = ms;
      item.state = 'done';
      item.time = formatDuration(stage.ms * speed);
      state.pipelineElapsed = Math.round(elapsed + 1100);
      state.pipeline.progress = Math.round(((index + 1) / state.pipeline.stages.length) * 100);
      renderPipeline();
    },
    onLog: (evt) => pushDemoLog(evt),
  });

  job.actualDurationMs = Math.round(elapsed + 1100);
  state.pipeline.progress = 100;
  state.pipelineStatus = DECISION_LABELS[job.decision];
  state.pipelineTone = job.decision;
  state.running = false;
  renderDemoAll();
  renderOverview();
  renderDetails();
  renderMonitor();
  updateJobSelects();
}

async function runLive() {
  if (state.running) return;
  const keyInput = $('#byok-key');
  const apiKey = keyInput.value.trim();
  if (!apiKey) {
    state.liveError = 'Enter a temporary API key to run LIVE analysis, or switch back to Simulated mode.';
    renderDemoAll();
    scrollToPipeline();
    return;
  }
  if (state.liveRuns >= MAX_LIVE_RUNS) {
    state.liveError = `Session limit reached (${MAX_LIVE_RUNS} live runs). Reset the session to run more, or use Simulated mode.`;
    renderDemoAll();
    scrollToPipeline();
    return;
  }
  if (state.liveFile && state.liveFile.size > MAX_FILE_BYTES) {
    state.liveError = 'File is larger than 3 MB. Choose a smaller PNG/JPEG.';
    renderDemoAll();
    scrollToPipeline();
    return;
  }

  state.running = true;
  state.liveError = null;
  state.liveErrorJobId = null;
  state.resultDuplicate = false;
  state.stagesExpanded = false;
  state.demoLog = [];
  renderDemoAll();

  const provider = PROVIDERS[state.provider];
  const scenario = currentScenario();
  let imageDataUrl;
  let fileName;
  let docMeta;
  try {
    if (state.liveFile) {
      imageDataUrl = state.liveFile.dataUrl;
      fileName = state.liveFile.name;
      docMeta = { docNumber: state.liveFile.name, client: 'Uploaded by visitor', technician: '—', workOrder: '—', date: new Date().toISOString().slice(0, 10), amount: '—', variant: 'valid' };
    } else {
      const svg = makeDocumentSvg({ ...scenario.doc, variant: scenario.key, seed: scenario.seed });
      imageDataUrl = await svgToPngDataUrl(svg);
      fileName = `${scenario.doc.docNumber}.png`;
      docMeta = scenario.doc;
    }
  } catch (err) {
    state.running = false;
    state.liveError = err instanceof Error ? err.message : 'Could not prepare the image';
    renderDemoAll();
    scrollToPipeline();
    return;
  }

  const jobId = `JOB-LIVE-${state.liveRuns + 1}`;
  const job = engine.createLiveJob({
    jobId,
    doc: docMeta,
    imageDataUrl,
    fileName,
    providerLabel: provider.label,
  });
  state.resultJobId = jobId;
  state.selectedJobId = jobId;
  state.monitorTargetJobId = jobId;

  const stages = engine.buildLiveStages({ docLabel: fileName, providerLabel: provider.label });
  state.pipeline = {
    stages: stages.map((stage) => ({ ...stage, state: 'pending', time: '' })),
    progress: 0,
  };
  state.pipelineElapsed = 0;
  state.pipelineStatus = 'Running';
  state.pipelineTone = 'processing';
  renderDemoAll();
  scrollToPipeline();

  let elapsed = 0;
  const settle = (index, ms) => {
    const item = state.pipeline.stages[index];
    if (item) {
      item.state = 'done';
      item.time = formatDuration(ms);
    }
    state.pipeline.progress = Math.round(((index + 1) / state.pipeline.stages.length) * 100);
    elapsed += ms;
    state.pipelineElapsed = elapsed;
    renderPipeline();
  };

  const logAndPush = (type, message, level) => {
    const evt = engine.log({ jobId, eventId: job.eventId, type, message, level });
    pushDemoLog(evt);
    return evt;
  };

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i];
    const item = state.pipeline.stages[i];
    item.state = 'running';
    renderPipeline();

    if (stage.key === 'vision') {
      logAndPush('vision_request', `Sending image to ${provider.label} (${state.model}) · key used in memory only`, 'info');
      try {
        const raw = await callVisionProvider({
          provider: state.provider,
          model: state.model,
          apiKey,
          imageDataUrl,
        });
        const normalized = normalizeLiveChecks(raw);
        engine.finalizeLiveJob(job, normalized);
        item.detail = `${provider.label} · signature: ${normalized.checks.signature.status} · stamp: ${normalized.checks.stamp.status} · quality: ${normalized.checks.quality.status}`;
        settle(i, 300);
        logAndPush(
          'vision_completed',
          `LIVE Vision response · signature ${normalized.checks.signature.status} (${normalized.checks.signature.confidence.toFixed(2)}) · stamp ${normalized.checks.stamp.status} (${normalized.checks.stamp.confidence.toFixed(2)}) · quality ${normalized.checks.quality.status} (${normalized.checks.quality.confidence.toFixed(2)})`,
          'info'
        );
      } catch (err) {
        item.state = 'error';
        item.time = 'failed';
        state.pipelineStatus = 'LIVE error';
        state.pipelineTone = 'failed';
        job.decision = 'failed';
        job.failedAt = 'vision';
        const message = err instanceof Error ? err.message : 'LIVE request failed';
        logAndPush('provider_error', `LIVE request failed: ${message}`, 'error');
        state.liveError = message;
        state.liveErrorJobId = jobId;
        state.running = false;
        renderPipeline();
        renderDemoAll();
        updateJobSelects();
        renderMonitor();
        return;
      }
    } else if (stage.key === 'rules') {
      const { decision, reasonCodes } = evaluateRulesForJob(job);
      job.decision = decision;
      job.reasonCodes = reasonCodes;
      item.detail = 'Required checks and confidence thresholds evaluated';
      settle(i, 200);
      logAndPush('rules_evaluated', `Rules evaluated → ${decision}${reasonCodes.length ? ' · ' + reasonCodes.join(', ') : ''}`, 'info');
    } else if (stage.key === 'decision') {
      item.detail = `${DECISION_LABELS[job.decision]}${job.reasonCodes.length ? ' · ' + job.reasonCodes.join(', ') : ''}`;
      settle(i, 160);
      logAndPush(
        'decision_made',
        `DECISION: ${String(job.decision).toUpperCase()}${job.reasonCodes.length ? ' · ' + job.reasonCodes.join(', ') : ''}`,
        job.decision === 'approved' ? 'ok' : job.decision === 'rejected' ? 'error' : 'warn'
      );
    } else {
      const delay = stage.key === 'received' ? 180 : stage.key === 'store' ? 140 : 130;
      await sleep(delay);
      settle(i, delay);
      const messages = {
        received: `Webhook event registered · ${job.eventId}`,
        dedup: `Event ID ${job.eventId} not seen before`,
        state: 'Job accepted · transition CREATED → PROCESSING',
        store: 'Structured result saved to this browser session · JSON event log appended',
      };
      const level = stage.key === 'received' ? 'event' : stage.key === 'store' ? 'ok' : 'info';
      logAndPush(stage.logType, messages[stage.key] || stage.detail, level);
    }
  }

  state.liveRuns += 1;
  engine.stats.liveRuns += 1;
  engine.stats.liveCalls += 1;
  state.pipeline.progress = 100;
  state.pipelineStatus = DECISION_LABELS[job.decision];
  state.pipelineTone = job.decision;
  state.running = false;
  renderDemoAll();
  renderOverview();
  renderDetails();
  renderMonitor();
  updateJobSelects();
}

function evaluateRulesForJob(job) {
  if (!job.checks) return { decision: 'failed', reasonCodes: [] };
  return evaluateRulesLocal(job.checks);
}

function evaluateRulesLocal(checks) {
  // Kept local to avoid circular dependency with engine's job finalizer.
  const reasonCodes = [];
  const quality = checks.quality.status;
  const signature = checks.signature.status;
  const stamp = checks.stamp.status;
  if (quality === 'poor' || quality === 'uncertain') reasonCodes.push('LOW_IMAGE_QUALITY');
  if (signature === 'missing') reasonCodes.push('SIGNATURE_MISSING');
  if (stamp === 'missing') reasonCodes.push('STAMP_MISSING');
  if (signature === 'uncertain') reasonCodes.push('SIGNATURE_UNCERTAIN');
  if (stamp === 'uncertain') reasonCodes.push('STAMP_UNCERTAIN');
  let decision = 'approved';
  if (quality === 'poor' || quality === 'uncertain') decision = 'manual_review';
  else if (signature === 'missing' || stamp === 'missing') decision = 'rejected';
  else if (signature === 'uncertain' || stamp === 'uncertain') decision = 'manual_review';
  const minC = Math.min(checks.signature.confidence, checks.stamp.confidence, checks.quality.confidence);
  if (decision === 'approved' && minC < 0.75) {
    decision = 'manual_review';
    reasonCodes.push('LOW_CONFIDENCE');
  }
  return { decision, reasonCodes };
}

/* ---------------- Replay / retry actions ---------------- */

function handleReplayWebhook(targetJobId) {
  if (state.running) return;
  const job = engine.getJob(targetJobId) || currentJob();
  const result = engine.replayWebhook(job);
  state.dedupChain = result.events.map((evt) => ({ type: evt.type, message: evt.message, level: evt.level }));
  result.events.forEach((evt) => {
    if (state.tab === 'demo' && state.resultJobId === job.jobId) pushDemoLog(evt);
  });
  if (job.jobId === state.resultJobId) state.resultDuplicate = true;
  showToast(`Duplicate detected — existing ${job.jobId} retained, no duplicate job created.`, 'notice-warn');
  renderDemoResult();
  renderDemoControls();
  renderMonitor();
  renderOverview();
}

function handleTimeoutRetry(targetJobId) {
  if (state.running) return;
  const job = engine.getJob(targetJobId) || currentJob();
  const events = engine.simulateTimeoutAndRetry(job);
  events.forEach((evt) => {
    if (state.tab === 'demo' && state.resultJobId === job.jobId) pushDemoLog(evt);
  });
  showToast(`Timeout simulated for ${job.jobId} — recovered on retry ${job.retries} without losing state.`, '');
  renderDemoResult();
  renderMonitor();
  renderOverview();
}

/* ---------------- Job Details ---------------- */

function updateJobSelects() {
  const jobs = engine
    .allJobs()
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  const options = jobs
    .map(
      (job) =>
        `<option value="${esc(job.jobId)}">${esc(job.jobId)} · ${esc(job.live ? job.fileName || 'uploaded image' : job.doc.docNumber)} · ${esc(DECISION_LABELS[job.decision] || job.decision)}</option>`
    )
    .join('');
  const detailSelect = $('#job-select');
  const monitorSelect = $('#monitor-job-select');
  if (detailSelect) {
    if (!jobs.some((job) => job.jobId === state.selectedJobId)) state.selectedJobId = jobs[0]?.jobId;
    detailSelect.innerHTML = options;
    detailSelect.value = state.selectedJobId;
  }
  if (monitorSelect) {
    if (!jobs.some((job) => job.jobId === state.monitorTargetJobId)) state.monitorTargetJobId = jobs[0]?.jobId;
    monitorSelect.innerHTML = options;
    monitorSelect.value = state.monitorTargetJobId;
  }
}

function checkStatusClass(status) {
  return ['present', 'pass', 'missing', 'poor', 'uncertain'].includes(status) ? status : 'uncertain';
}

function renderDetails() {
  updateJobSelects();
  const job = engine.getJob(state.selectedJobId) || engine.getJob('JOB-1042');
  if (!job) return;

  const img = jobDocumentImage(job);
  $('#details-doc-frame').innerHTML = `<img src="${esc(img.src)}" alt="Document for ${esc(job.jobId)}" />`;
  $('#details-doc-meta').innerHTML = docMetaHtml(job);
  const sourcePill = $('#details-source-pill');
  sourcePill.className = `pill ${job.live ? 'pill-live' : 'pill-sim'}`;
  sourcePill.textContent = job.live ? 'Uploaded image · LIVE' : 'Synthetic sample';

  const checksEl = $('#details-checks');
  if (!job.checks) {
    checksEl.innerHTML = `<div class="notice ${job.decision === 'failed' ? 'notice-error' : ''}" style="grid-column:1/-1">${
      job.decision === 'failed' ? 'LIVE analysis failed — no verification checks were produced.' : 'This job is still processing.'
    }</div>`;
  } else {
    checksEl.innerHTML = ['signature', 'stamp', 'quality']
      .map((key) => {
        const check = job.checks[key];
        const status = check.status;
        const cls = checkStatusClass(status);
        const pct = Math.round(check.confidence * 100);
        const fillCls = pct >= 75 ? 'good' : pct >= 45 ? 'mid' : 'bad';
        const names = { signature: 'Signature', stamp: 'Stamp', quality: 'Image quality' };
        return `
          <div class="check-card">
            <div class="check-head">
              <span class="check-name">${names[key]}</span>
              <span class="check-status ${cls}">${esc(status)}</span>
            </div>
            <div class="confidence-row"><span>confidence</span><span>${check.confidence.toFixed(2)}</span></div>
            <div class="confidence-bar"><div class="confidence-fill ${fillCls}" style="width:${pct}%"></div></div>
            <div class="check-evidence">${esc(check.evidence)}</div>
          </div>`;
      })
      .join('');
  }

  const mobileDecision = $('#details-mobile-decision');
  if (mobileDecision) {
    mobileDecision.className = `mobile-decision mobile-only ${job.decision}`;
    mobileDecision.innerHTML = `
      <div class="mobile-decision-top">
        <div>
          <div class="mobile-decision-label">Final decision</div>
          <div class="mobile-decision-value">${esc(DECISION_LABELS[job.decision] || job.decision)}</div>
        </div>
        ${decisionPill(job.decision)}
      </div>
      <div class="mobile-decision-meta">${esc(job.jobId)} · ${job.live ? 'LIVE run (your key)' : 'Simulated fixture'} · ${esc(formatDuration(job.actualDurationMs || job.durationMs || 0))}${job.retries ? ` · ${job.retries} retry` : ''}</div>
      <div class="mobile-decision-reason">${(job.reasonCodes || []).length ? `<div class="reason-list" style="margin-top:6px">${job.reasonCodes.map((code) => `<span class="reason-chip ${job.decision === 'manual_review' ? 'warn' : ''}">${esc(code)}</span>`).join('')}</div>` : 'All required checks passed'}</div>`;
  }

  const decisionEl = $('#details-decision');
  decisionEl.className = `decision-banner ${job.decision}`;
  decisionEl.innerHTML = `
    <div>
      <div class="decision-title">Final decision</div>
      <div class="decision-value">${esc(DECISION_LABELS[job.decision] || job.decision)}</div>
      <div class="decision-meta">${job.retries ? `Recovered after ${job.retries} retry · ` : ''}${job.live ? 'LIVE run (your key)' : 'Simulated fixture'} · ${esc(job.jobId)}</div>
    </div>
    <div style="text-align:right">
      ${decisionPill(job.decision)}
      <div class="reason-list" style="justify-content:flex-end">${
        (job.reasonCodes || []).length
          ? job.reasonCodes
              .map((code) => `<span class="reason-chip ${job.decision === 'manual_review' ? 'warn' : ''}">${esc(code)}</span>`)
              .join('')
          : '<span class="muted-note">All required checks passed</span>'
      }</div>
    </div>`;

  const fields = job.fields && Object.keys(job.fields).length ? job.fields : null;
  $('#details-fields').innerHTML = fields
    ? Object.entries(fields)
        .map(
          ([key, value]) =>
            `<div class="kv"><div class="kv-label">${esc(key.replace(/_/g, ' '))}</div><div class="kv-value">${esc(value)}</div></div>`
        )
        .join('')
    : '<div class="notice" style="grid-column:1/-1">No structured fields recorded for this job.</div>';

  $('#details-ocr').textContent = job.ocrText || 'No OCR text recorded.';

  const stages = job.stages && job.stages.length ? job.stages : [];
  $('#details-timeline-meta').textContent = stages.length ? `${stages.length} stages · ${formatDuration(job.actualDurationMs || job.durationMs)}` : '';
  const base = new Date(job.timestamp).getTime();
  let offset = 0;
  $('#details-timeline').innerHTML = stages.length
    ? stages
        .map((stage) => {
          offset += stage.ms || 180;
          return `<li><div class="tl-time">${esc(formatTime(new Date(base + offset)))} · ${esc(formatDuration(stage.ms || 180))}</div><div class="tl-title">${esc(stage.label)}</div><div>${esc(stage.detail)}</div></li>`;
        })
        .join('')
    : '<li><div class="tl-title">No timeline stages recorded.</div></li>';
}

/* ---------------- Processing Monitor ---------------- */

function renderMonitor() {
  updateJobSelects();
  const stats = [
    { label: 'Events logged', value: engine.events.length, sub: 'In-memory JSON event log', cls: '' },
    { label: 'Duplicates blocked', value: engine.stats.duplicatesBlocked, sub: 'Idempotent webhook retries', cls: 'stat-amber' },
    { label: 'Retries recovered', value: engine.stats.retriesRecovered, sub: 'State preserved across retries', cls: 'stat-green' },
    { label: 'Live runs', value: engine.stats.liveRuns, sub: 'BYOK requests this session', cls: '' },
  ];
  $('#monitor-stats').innerHTML = stats
    .map(
      (s) => `
      <div class="stat-card ${s.cls}">
        <div class="stat-label">${esc(s.label)}</div>
        <div class="stat-value">${esc(s.value)}</div>
        <div class="stat-sub">${esc(s.sub)}</div>
      </div>`
    )
    .join('');

  const filter = state.monitorFilter;
  const events = [...engine.events].reverse().filter((evt) => filter === 'all' || evt.level === filter);
  $('#monitor-count').textContent = `${events.length} of ${engine.events.length} events`;
  const pageEvents = events.slice(0, state.monitorLimit);
  const tbody = $('#monitor-events');
  tbody.innerHTML = pageEvents.length
    ? pageEvents
        .map(
          (evt) => `
          <tr>
            <td class="mono muted nowrap">${esc(formatTime(evt.timestamp))}</td>
            <td class="mono nowrap">${esc(evt.jobId)}</td>
            <td class="nowrap"><span class="event-level ${esc(evt.level)}">${esc(evt.type)}</span></td>
            <td>${esc(evt.message)}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4"><div class="empty-state">No events for this filter yet. Run a scenario or replay a webhook.</div></td></tr>`;

  const mobileFeed = $('#monitor-events-mobile');
  if (mobileFeed) {
    mobileFeed.innerHTML = pageEvents.length
      ? pageEvents
          .map(
            (evt) => `
          <article class="mobile-event-card ${esc(evt.level)}">
            <div class="mobile-event-top">
              <span class="mobile-event-time">${esc(formatTime(evt.timestamp))}</span>
              <span class="event-level ${esc(evt.level)}">${esc(evt.type)}</span>
            </div>
            <div class="mobile-event-msg">${esc(evt.message)}</div>
            <div class="mobile-event-job">${esc(evt.jobId)} · ${esc(evt.eventId)}</div>
          </article>`
          )
          .join('')
      : '<div class="empty-state">No events for this filter yet. Run a scenario or replay a webhook.</div>';
  }

  const moreRow = $('#monitor-more-row');
  if (moreRow) {
    const remaining = events.length - pageEvents.length;
    moreRow.innerHTML =
      remaining > 0
        ? `<button class="btn btn-small" id="btn-load-more-events" type="button">Load more events (${remaining} remaining)</button>`
        : '';
    const moreBtn = $('#btn-load-more-events');
    if (moreBtn) {
      moreBtn.addEventListener('click', () => {
        state.monitorLimit += 30;
        renderMonitor();
      });
    }
  }

  if (state.dedupChain && state.dedupChain.length) {
    $('#dedup-chain').innerHTML = state.dedupChain
      .map(
        (item) =>
          `<li class="${esc(item.level === 'warn' ? 'warn' : item.level === 'ok' ? 'ok' : item.level === 'error' ? 'error' : '')}"><span class="chain-type">${esc(item.type.replace(/_/g, ' '))}</span>${esc(item.message)}</li>`
      )
      .join('');
  }
}

/* ---------------- Event bindings ---------------- */

function bindEvents() {
  $$('#main-nav .nav-btn, #bottom-nav .bottom-nav-btn, #tablet-nav .tablet-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => goto(btn.dataset.tab));
  });

  $('#btn-toggle-stages').addEventListener('click', () => {
    state.stagesExpanded = !state.stagesExpanded;
    renderPipeline();
  });

  $('#btn-mobile-primary').addEventListener('click', () => {
    if (state.running) return;
    const action = $('#btn-mobile-primary').dataset.action;
    if (action === 'none') return;
    if (action === 'result') {
      scrollToResult();
      return;
    }
    if (action === 'details') {
      state.selectedJobId = state.resultJobId || currentScenario().jobId;
      renderJobSelect();
      goto('details');
      return;
    }
    if (state.liveError) state.liveError = null;
    if (action === 'run-live' || state.mode === 'live') void runLive();
    else void runSimulated();
  });

  window.addEventListener('resize', () => updateTabletSticky());

  let scrollRafPending = false;
  window.addEventListener(
    'scroll',
    () => {
      if (state.tab !== 'demo' || scrollRafPending) return;
      scrollRafPending = true;
      requestAnimationFrame(() => {
        scrollRafPending = false;
        updateMobileBar();
      });
    },
    { passive: true }
  );

  $('#btn-mobile-replay').addEventListener('click', () => {
    handleReplayWebhook(state.resultJobId || currentScenario().jobId);
  });

  $('#btn-toggle-doc').addEventListener('click', () => {
    const panel = $('#demo-doc-panel');
    setDocCollapsed(!panel.classList.contains('is-collapsed'));
  });

  let lightboxReturnFocus = null;
  const openLightbox = (src) => {
    if (!src) return;
    const box = $('#lightbox');
    lightboxReturnFocus = document.activeElement;
    $('#lightbox-img').src = src;
    box.classList.remove('hidden');
    document.body.classList.add('modal-open');
    $('#lightbox-close').focus();
  };
  const closeLightbox = () => {
    $('#lightbox').classList.add('hidden');
    $('#lightbox-img').removeAttribute('src');
    document.body.classList.remove('modal-open');
    if (lightboxReturnFocus && typeof lightboxReturnFocus.focus === 'function') lightboxReturnFocus.focus();
    lightboxReturnFocus = null;
  };
  $('#demo-doc-frame').addEventListener('click', () => {
    const img = $('#demo-doc-frame img');
    if (img) openLightbox(img.src);
  });
  $('#details-doc-frame').addEventListener('click', () => {
    const img = $('#details-doc-frame img');
    if (img) openLightbox(img.src);
  });
  $('#lightbox-close').addEventListener('click', closeLightbox);
  $('#lightbox').addEventListener('click', (e) => {
    if (e.target.id === 'lightbox') closeLightbox();
  });
  window.addEventListener('keydown', (e) => {
    const box = $('#lightbox');
    if (box.classList.contains('hidden')) return;
    if (e.key === 'Escape') {
      closeLightbox();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      $('#lightbox-close').focus();
    }
  });
  $$('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => goto(btn.dataset.goto));
  });

  $('#btn-reset').addEventListener('click', () => {
    if (state.running) return;
    engine = makeInitialEngine();
    state.mode = 'simulated';
    state.selectedScenario = 'valid';
    state.selectedJobId = 'JOB-1042';
    state.monitorTargetJobId = 'JOB-1042';
    state.resultJobId = 'JOB-1042';
    state.resultDuplicate = false;
    state.liveFile = null;
    state.liveRuns = 0;
    state.liveError = null;
    state.liveErrorJobId = null;
    state.demoLog = [];
    state.dedupChain = null;
    state.monitorFilter = 'all';
    state.monitorLimit = 30;
    state.stagesExpanded = false;
    state.provider = 'openai';
    state.model = PROVIDERS.openai.defaultModel;
    const keyInput = $('#byok-key');
    if (keyInput) {
      keyInput.value = '';
      keyInput.type = 'password';
    }
    const showBtn = $('#btn-toggle-key');
    if (showBtn) showBtn.textContent = 'Show';
    const fileInput = $('#live-file-input');
    if (fileInput) fileInput.value = '';
    $('#monitor-filter').value = 'all';
    $('#live-error').classList.add('hidden');
    setDocCollapsed(false);
    resetPipelinePreview();
    renderAll();
    showToast('Session reset — fixtures restored, API key cleared.');
  });

  $$('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.running || state.mode === btn.dataset.mode) return;
      state.mode = btn.dataset.mode;
      state.liveError = null;
      state.resultDuplicate = false;
      state.demoLog = [];
      state.stagesExpanded = false;
      setDocCollapsed(false);
      if (state.mode === 'simulated') state.resultJobId = currentScenario().jobId;
      resetPipelinePreview();
      renderDemoAll();
      renderDemoControls();
    });
  });

  $('#btn-run').addEventListener('click', () => {
    if (state.mode === 'live') void runLive();
    else void runSimulated();
  });

  $('#btn-replay').addEventListener('click', () => {
    handleReplayWebhook(state.resultJobId || currentScenario().jobId);
  });

  $('#btn-timeout').addEventListener('click', () => {
    handleTimeoutRetry(state.resultJobId || currentScenario().jobId);
  });

  $('#btn-demo-details').addEventListener('click', () => {
    state.selectedJobId = state.resultJobId || currentScenario().jobId;
    renderJobSelect();
    goto('details');
  });

  $('#byok-provider').addEventListener('change', (e) => {
    state.provider = e.target.value;
    const provider = PROVIDERS[state.provider];
    state.model = provider.defaultModel;
    renderProviderOptions();
    resetPipelinePreview();
    renderDemoDocPreview();
    renderPipeline();
    renderDemoResult();
  });

  $('#byok-model').addEventListener('change', (e) => {
    state.model = e.target.value;
    updateModelHint();
    resetPipelinePreview();
    renderPipeline();
  });

  $('#byok-key').addEventListener('input', () => {
    updateKeyStatus();
    renderDemoResult();
  });

  $('#btn-toggle-key').addEventListener('click', () => {
    const input = $('#byok-key');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    $('#btn-toggle-key').textContent = show ? 'Hide' : 'Show';
  });

  $('#btn-clear-key').addEventListener('click', () => {
    const input = $('#byok-key');
    input.value = '';
    input.type = 'password';
    $('#btn-toggle-key').textContent = 'Show';
    updateKeyStatus();
    showToast('API key cleared from this page.');
  });

  $('#live-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      showToast('Only PNG or JPEG images are allowed.', 'notice-error');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      showToast('Image exceeds 3 MB limit.', 'notice-error');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      state.liveFile = { name: file.name, size: file.size, type: file.type, dataUrl };
      state.liveError = null;
      resetPipelinePreview();
      renderDemoAll();
      renderDemoControls();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not read file', 'notice-error');
    }
  });

  $('#job-select').addEventListener('change', (e) => {
    state.selectedJobId = e.target.value;
    renderDetails();
  });

  $('#monitor-job-select').addEventListener('change', (e) => {
    state.monitorTargetJobId = e.target.value;
  });

  $('#monitor-filter').addEventListener('change', (e) => {
    state.monitorFilter = e.target.value;
    state.monitorLimit = 30;
    renderMonitor();
  });

  $('#monitor-btn-replay').addEventListener('click', () => {
    handleReplayWebhook(state.monitorTargetJobId);
  });

  $('#monitor-btn-timeout').addEventListener('click', () => {
    handleTimeoutRetry(state.monitorTargetJobId);
  });
}

function renderJobSelect() {
  updateJobSelects();
}

function renderAll() {
  renderSideScenarios();
  renderOverview();
  renderDemoAll();
  renderDetails();
  renderMonitor();
  updateJobSelects();
}

function init() {
  bindEvents();
  renderSideScenarios();
  resetPipelinePreview();
  renderAll();
  // Ensure the hash-free default tab is reflected if the page was opened with a cached scroll state.
  goto('overview');
}

init();
