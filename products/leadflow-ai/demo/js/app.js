import {
  DEFAULT_RULES,
  LEADS,
  SCENARIOS,
  HISTORICAL_METRICS,
  ARCHITECTURE_STEPS,
  SIZE_LABELS,
  INDUSTRY_FIT_LABELS,
  TITLE_LABELS,
} from './data.js';
import {
  LeadEngine,
  cloneRules,
  outcomeLabel,
  formatTime,
  formatDuration,
  buildStages,
} from './engine.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isMobileViewport = () => window.innerWidth <= 900;
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
const scrollBehavior = () => (prefersReducedMotion() ? 'auto' : 'smooth');

let engine = new LeadEngine(LEADS, DEFAULT_RULES);
let toastTimer = null;

const state = {
  tab: 'command',
  selectedScenario: 'qualified',
  activeLeadId: 'LEAD-1042',
  selectedLeadId: 'LEAD-1042',
  resultLeadId: 'LEAD-1042',
  monitorLeadId: 'LEAD-1045',
  rules: cloneRules(DEFAULT_RULES),
  ranLeadIds: new Set(),
  running: false,
  pipeline: null,
  pipelineElapsed: 0,
  pipelineStatus: 'Ready',
  pipelineTone: 'neutral',
  stagesExpanded: false,
  demoLog: [],
  inboxFilter: 'all',
  inboxSearch: '',
  monitorFilter: 'all',
  monitorLimit: 30,
  ruleChanges: new Map(),
  rulesBuilt: false,
};

function scenarioByKey(key) {
  return SCENARIOS.find((item) => item.key === key) || SCENARIOS[0];
}

function activeLead() {
  return engine.getLead(state.activeLeadId) || engine.getLead(SCENARIOS[0].leadId);
}

function currentScenario() {
  const lead = activeLead();
  return SCENARIOS.find((item) => item.leadId === lead?.id) || scenarioByKey(state.selectedScenario);
}

function toneForOutcome(outcome) {
  return ['high', 'medium', 'low', 'filtered', 'rejected', 'duplicate'].includes(outcome) ? outcome : 'neutral';
}

const SHORT_OUTCOME_LABELS = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  filtered: 'Filtered',
  rejected: 'Rejected',
  duplicate: 'Duplicate',
};

function shortOutcomeLabel(outcome) {
  return SHORT_OUTCOME_LABELS[outcome] || outcomeLabel(outcome);
}

function outcomePill(outcome) {
  return `<span class="pill pill-${toneForOutcome(outcome)}">${esc(outcomeLabel(outcome))}</span>`;
}

function shortOutcomePill(outcome) {
  return `<span class="pill pill-compact pill-${toneForOutcome(outcome)}">${esc(shortOutcomeLabel(outcome))}</span>`;
}

function scoreRing(score, size = 'normal') {
  if (score == null) return '';
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  return `<div class="score-ring ${size}" style="--score:${clamped}" role="img" aria-label="Lead score: ${esc(clamped)} out of 100"><span><strong>${esc(clamped)}</strong><small>/100</small></span></div>`;
}

function showToast(message, tone = '') {
  const el = $('#toast');
  el.className = `notice ${tone}`;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
}

/* ---------------- Navigation ---------------- */

function goto(tab) {
  state.tab = tab;
  document.body.classList.remove('tab-command', 'tab-inbox', 'tab-intelligence', 'tab-rules', 'tab-monitor');
  document.body.classList.add(`tab-${tab}`);
  $$('#main-nav .nav-btn, #bottom-nav .bottom-nav-btn, #tablet-nav .tablet-nav-btn').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', btn.closest('#bottom-nav, #tablet-nav') ? 'page' : 'true');
    else btn.removeAttribute('aria-current');
  });
  $$('.tab').forEach((section) => section.classList.toggle('active', section.id === `tab-${tab}`));
  if (tab === 'command') renderCommand();
  if (tab === 'inbox') renderInbox();
  if (tab === 'intelligence') renderIntelligence();
  if (tab === 'rules') renderRules();
  if (tab === 'monitor') renderMonitor();
  updateMobileBar();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ---------------- Shared helpers ---------------- */

function leadCardHtml(lead, compact = false) {
  return `
    <button class="mobile-job-card" data-lead="${esc(lead.id)}" type="button">
      <span class="mobile-job-top">
        <span class="mobile-job-id">${esc(lead.id)}</span>
        ${outcomePill(lead.outcome)}
      </span>
      <span class="mobile-job-main">${esc(lead.name)} · ${esc(lead.company)}</span>
      <span class="mobile-job-meta">
        <span>${esc(lead.jobTitle)}</span>
        <span>${lead.score != null ? `score ${lead.score}/100` : 'not scored'}</span>
        ${compact ? '' : `<span>${esc(lead.route?.label || 'not routed')}</span>`}
        <span>${esc(formatTime(lead.submittedAt))}</span>
      </span>
    </button>`;
}

function bindLeadRows(container) {
  $$('[data-lead]', container).forEach((row) => {
    row.addEventListener('click', () => {
      state.selectedLeadId = row.dataset.lead;
      renderLeadSelects();
      goto('intelligence');
    });
  });
}

function selectScenario(key, goInbox = false) {
  if (state.running) return;
  const scenario = scenarioByKey(key);
  state.selectedScenario = scenario.key;
  state.activeLeadId = scenario.leadId;
  state.resultLeadId = scenario.leadId;
  state.demoLog = [];
  state.stagesExpanded = false;
  setIntakeCollapsed(false);
  resetPipelinePreview();
  if (goInbox && state.tab !== 'inbox') goto('inbox');
  renderAll();
}

function bindScenarioCards(container) {
  $$('.scenario-card', container).forEach((card) => {
    card.addEventListener('click', () => selectScenario(card.dataset.scenario, true));
  });
}

function scenarioBadge(leadId) {
  const lead = engine.getLead(leadId);
  return shortOutcomePill(lead?.outcome || 'filtered');
}

/* ---------------- Command Center ---------------- */

function renderSideScenarios() {
  $('#side-scenarios').innerHTML = SCENARIOS.map((scenario) => {
    const lead = engine.getLead(scenario.leadId);
    return `
      <li>
        <button data-scenario="${esc(scenario.key)}" type="button">
          <span class="side-scenario-title">${esc(scenario.title)}</span>
          ${shortOutcomePill(lead?.outcome || 'filtered')}
        </button>
      </li>`;
  }).join('');
  $$('#side-scenarios button').forEach((btn) => {
    btn.addEventListener('click', () => selectScenario(btn.dataset.scenario, true));
  });
}

function renderCommand() {
  const m = HISTORICAL_METRICS;
  const leads = engine.allLeads();
  const stats = [
    { label: 'Total leads processed', value: m.processed + engine.stats.simulations, sub: 'Demo dataset + this session', cls: '' },
    { label: 'Qualified leads', value: m.qualified, sub: 'High priority routed to sales', cls: 'stat-green' },
    { label: 'Avg lead score', value: `${m.avgScore}`, sub: 'Out of 100 · explainable rules', cls: '' },
    { label: 'Filtered / rejected', value: m.filtered, sub: 'Free email, spam or invalid form', cls: 'stat-red' },
  ];
  $('#command-stats').innerHTML = stats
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
    ['Qualified rate', '36%'],
    ['Avg score', `${m.avgScore} / 100`],
    ['Duplicates blocked', m.duplicatesBlocked + engine.stats.duplicatesBlocked],
    ['Retries recovered', m.retriesRecovered + engine.stats.retriesRecovered],
    ['CRM syncs', m.crmSynced + engine.stats.crmSyncs],
    ['Session runs', engine.stats.simulations],
  ];
  $('#command-mini').innerHTML = mini
    .map(([label, value]) => `<div class="mini-metric"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`)
    .join('');

  const recent = [...leads].sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt)).slice(0, 6);
  $('#command-leads').innerHTML = `
    <thead><tr><th>Lead</th><th>Company</th><th>Contact</th><th>Score</th><th>Outcome</th><th>Route</th><th>Time</th></tr></thead>
    <tbody>
      ${recent
        .map(
          (lead) => `
        <tr class="clickable" data-lead="${esc(lead.id)}">
          <td class="mono nowrap">${esc(lead.id)}</td>
          <td class="nowrap">${esc(lead.company)}</td>
          <td class="nowrap">${esc(lead.name)}</td>
          <td class="mono">${lead.score != null ? `${lead.score}/100` : '—'}</td>
          <td>${outcomePill(lead.outcome)}</td>
          <td class="muted nowrap">${esc(lead.route?.label || 'Not routed')}</td>
          <td class="mono muted nowrap">${esc(formatTime(lead.submittedAt))}</td>
        </tr>`
        )
        .join('')}
    </tbody>`;
  bindLeadRows($('#command-leads'));

  const mobile = $('#command-leads-mobile');
  if (mobile) {
    mobile.innerHTML = recent.map((lead) => leadCardHtml(lead, true)).join('');
    bindLeadRows(mobile);
  }

  $('#overview-scenarios').innerHTML = SCENARIOS.map(
    (scenario) => `
      <button class="scenario-card" type="button" data-scenario="${esc(scenario.key)}" aria-pressed="${scenario.key === state.selectedScenario ? 'true' : 'false'}">
        <span class="scenario-card-top">
          <span class="scenario-name">${esc(scenario.title)}</span>
          ${scenarioBadge(scenario.leadId)}
        </span>
        <span class="scenario-desc">${esc(scenario.description)}</span>
      </button>`
  ).join('');
  bindScenarioCards($('#overview-scenarios'));

  const outcomes = ['high', 'medium', 'low', 'filtered', 'rejected', 'duplicate'];
  const counts = Object.fromEntries(outcomes.map((key) => [key, leads.filter((lead) => lead.outcome === key).length]));
  const max = Math.max(1, ...Object.values(counts));
  const distRows = [
    ['High → Account Executive', counts.high, 'high'],
    ['Medium → Inbound Pool', counts.medium, 'medium'],
    ['Low → Nurture', counts.low, 'low'],
    ['Filtered / Rejected', counts.filtered + counts.rejected, 'filtered'],
    ['Duplicate → Update CRM', counts.duplicate, 'duplicate'],
  ];
  $('#routing-distribution').innerHTML = `
    <div class="dist-list">
      ${distRows
        .map(
          ([label, count, tone]) => `
        <div class="dist-row">
          <div class="dist-row-head"><span>${esc(label)}</span><strong>${count}</strong></div>
          <div class="dist-track"><div class="dist-fill ${tone}" style="width:${Math.round((count / max) * 100)}%"></div></div>
        </div>`
        )
        .join('')}
    </div>
    <p class="muted-note" style="margin: 12px 0 0">Distribution recalculates instantly when scoring rules or thresholds change.</p>`;

  $('#architecture-grid').innerHTML = ARCHITECTURE_STEPS.map(
    (step, index) => `
      <div class="arch-step">
        <div class="arch-num">${String(index + 1).padStart(2, '0')}</div>
        <div class="arch-title">${esc(step.title)}</div>
        <div class="arch-detail">${esc(step.detail)}</div>
      </div>`
  ).join('');
}

/* ---------------- Inbox / Interactive demo ---------------- */

function resetPipelinePreview() {
  const lead = activeLead();
  if (!lead) return;
  const stages = buildStages(lead);
  state.pipeline = {
    stages: stages.map((stage) => ({
      key: stage.key,
      label: stage.label,
      detail: stage.detail,
      state: 'pending',
      time: '',
    })),
    progress: 0,
  };
  state.pipelineElapsed = 0;
  state.pipelineStatus = 'Ready';
  state.pipelineTone = 'neutral';
}

function renderInboxScenarios() {
  $('#inbox-scenarios').innerHTML = SCENARIOS.map((scenario) => {
    const lead = engine.getLead(scenario.leadId);
    const selected = scenario.leadId === state.activeLeadId;
    return `
      <button class="scenario-card ${selected ? 'active' : ''}" type="button" data-scenario="${esc(scenario.key)}" aria-pressed="${selected ? 'true' : 'false'}">
        <span class="scenario-card-top">
          <span class="scenario-name">${esc(scenario.title)}</span>
          ${shortOutcomePill(lead?.outcome || 'filtered')}
        </span>
        <span class="scenario-desc">${esc(scenario.description)}</span>
      </button>`;
  }).join('');
  bindScenarioCards($('#inbox-scenarios'));
}

function renderIntakePreview() {
  const lead = activeLead();
  if (!lead) return;
  $('#intake-source-badge').textContent = `${lead.source} · ${formatTime(lead.submittedAt).slice(0, 8)}`;
  $('#inbox-intake-body').innerHTML = `
    <div class="intake-form">
      <div class="intake-person">
        <div class="intake-avatar">${esc((lead.name || '?').split(' ').map((p) => p[0]).slice(0, 2).join(''))}</div>
        <div>
          <div class="intake-name">${esc(lead.name)}</div>
          <div class="intake-sub">${esc(lead.jobTitle)} · ${esc(lead.company)}</div>
        </div>
      </div>
      <div class="kv-grid">
        <div class="kv"><div class="kv-label">Business email</div><div class="kv-value">${esc(lead.email)}</div></div>
        <div class="kv"><div class="kv-label">Company</div><div class="kv-value">${esc(lead.company)}</div></div>
        <div class="kv"><div class="kv-label">Job title</div><div class="kv-value">${esc(lead.jobTitle)}</div></div>
        <div class="kv"><div class="kv-label">Source</div><div class="kv-value">${esc(lead.source)}</div></div>
      </div>
      <div class="intake-message"><span class="kv-label">Message</span><p>${esc(lead.message)}</p></div>
      <div class="muted-note">Raw submission only — company size, industry fit and email verification are resolved by the pipeline.</div>
    </div>`;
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
  bar.classList.toggle('done', ['high', 'medium', 'low', 'duplicate'].includes(state.pipelineTone));
  bar.classList.toggle('error', ['filtered', 'rejected', 'failed'].includes(state.pipelineTone));

  const total = pipeline.stages.length;
  const visible = new Set();
  if (!state.stagesExpanded) {
    if (runningIdx >= 0) {
      for (let i = runningIdx - 1; i <= runningIdx + 2; i++) if (i >= 0 && i < total) visible.add(i);
    } else if (pipeline.progress >= 100) {
      for (let i = Math.max(0, total - 3); i < total; i++) visible.add(i);
    } else {
      for (let i = 0; i < Math.min(3, total); i++) visible.add(i);
    }
  }

  $('#pipeline-stages').innerHTML = pipeline.stages
    .map((stage, index) => {
      const done = stage.state === 'done';
      const running = stage.state === 'running';
      const error = stage.state === 'error';
      const skipped = stage.state === 'skipped';
      const cls = running ? 'running' : error ? 'error' : skipped ? 'skipped' : done ? 'done' : '';
      const hiddenCls = !state.stagesExpanded && !visible.has(index) ? 'stage-mobile-hidden' : '';
      const mark = error ? '✕' : skipped ? '–' : done ? '✓' : String(index + 1);
      return `
        <li class="stage ${cls} ${hiddenCls}" data-stage="${esc(stage.key)}"${running ? ' aria-current="step"' : ''}>
          <div class="stage-dot"><span>${mark}</span></div>
          <div class="stage-content">
            <div class="stage-label-row">
              <span class="stage-label">${esc(stage.label)}</span>
              <span class="stage-time">${esc(stage.time || (running ? 'running…' : ''))}</span>
            </div>
            <div class="stage-detail">${esc(stage.detail)}</div>
          </div>
        </li>`;
    })
    .join('');
  const toggleBtn = $('#btn-toggle-stages');
  if (toggleBtn) toggleBtn.textContent = state.stagesExpanded ? 'Show active stage only' : `View all stages (${total})`;
  updateMobileBar();
}

function logLineHtml(evt) {
  const type = evt.type || 'info';
  return `<div class="log-line ${esc(evt.level || 'info')}"><span class="log-time">${esc(formatTime(evt.timestamp))}</span><span class="log-type">${esc(type.padEnd(20))}</span><span class="log-msg">${esc(evt.message)}</span></div>`;
}

function pushInboxLog(evt) {
  state.demoLog.push(evt);
  if (state.demoLog.length > 120) state.demoLog.shift();
  const logEl = $('#inbox-log');
  logEl.insertAdjacentHTML('beforeend', logLineHtml(evt));
  logEl.scrollTop = logEl.scrollHeight;
}

function renderInboxLog() {
  const logEl = $('#inbox-log');
  logEl.innerHTML = state.demoLog.length
    ? state.demoLog.map(logLineHtml).join('')
    : '<div class="log-msg" style="color:#5f7a78">Pipeline event log will appear here when you run a scenario.</div>';
  logEl.scrollTop = logEl.scrollHeight;
}

function resultScoreChecks(lead) {
  if (!lead.breakdown || !lead.breakdown.length) {
    return `<div class="result-checks">${lead.validation.checks
      .map(
        (check) => `
        <div class="result-check">
          <div class="result-check-top">
            <span class="result-check-name">${esc(check.label)}</span>
            <span class="check-status ${check.status === 'pass' ? 'pass' : 'poor'}">${esc(check.status)}</span>
          </div>
          <div class="result-check-conf">${esc(check.detail)}</div>
        </div>`
      )
      .join('')}</div>`;
  }
  return `<div class="result-checks">${lead.breakdown
    .map(
      (item) => `
      <div class="result-check">
        <div class="result-check-top">
          <span class="result-check-name">${esc(item.label)}</span>
          <span class="check-status ${item.points >= item.max * 0.7 ? 'pass' : 'uncertain'}">+${esc(item.points)}</span>
        </div>
        <div class="result-check-conf">${esc(item.points)} / ${esc(item.max)} pts</div>
      </div>`
    )
    .join('')}</div>`;
}

function renderInboxResult() {
  const container = $('#leadflow-result');
  const lead = activeLead();
  const ran = lead && state.ranLeadIds.has(lead.id);
  container.className = 'result-panel';

  if (state.running) {
    const current = state.pipeline?.stages?.find((stage) => stage.state === 'running');
    container.classList.add('result-processing');
    container.innerHTML = `
      <div class="result-head">
        <div class="result-title">Decision</div>
        <span class="pill pill-processing">Processing</span>
      </div>
      <div class="result-pending">
        <span class="result-pending-dot"></span>
        <div>
          <div class="result-pending-title">Lead qualification in progress</div>
          <div class="result-pending-sub">${esc(current?.label || 'Running pipeline checks')} — score, routing and CRM result appear when all stages finish.</div>
        </div>
      </div>`;
    return;
  }

  if (!lead || !ran) {
    container.classList.add('result-ready');
    container.innerHTML = `<div class="result-title">Decision</div><p class="muted-note" style="margin: 6px 0 0">Ready to qualify · select a scenario and run the pipeline to see the score breakdown and routing.</p>`;
    return;
  }

  const tone = toneForOutcome(lead.outcome);
  container.classList.add(`result-${tone}`);
  const routeText = lead.route ? `${lead.route.label} · ${lead.route.channels.join(' + ')}` : 'Not routed';
  const summary =
    lead.outcome === 'high'
      ? 'High-fit lead routed to the Account Executive team.'
      : lead.outcome === 'medium'
        ? 'Good fit — routed to the inbound sales pool for follow-up.'
        : lead.outcome === 'low'
          ? 'Low-fit lead — added to the nurture list.'
          : lead.outcome === 'duplicate'
            ? `Existing contact ${lead.dedup.existingLeadId} matched — CRM record updated instead of creating a duplicate.`
            : lead.outcome === 'rejected'
              ? 'Submission blocked at validation — spam signals detected.'
              : 'Submission filtered at validation — personal email domain is not routed.';

  container.innerHTML = `
    <div class="result-head">
      <div class="result-title">Lead decision</div>
      <span class="pill pill-sim">SIMULATED PIPELINE</span>
    </div>
    <div class="result-hero">
      <div class="result-hero-main">
        <div class="result-decision-value">${esc(outcomeLabel(lead.outcome))}</div>
        <div class="result-decision-sub">${esc(summary)}</div>
        ${
          lead.reasonCodes.length
            ? `<div class="reason-list">${lead.reasonCodes
                .map((code) => `<span class="reason-chip ${lead.outcome === 'medium' || lead.outcome === 'low' ? 'warn' : ''}">${esc(code)}</span>`)
                .join('')}</div>`
            : ''
        }
      </div>
      <div class="result-hero-side">
        ${lead.score != null ? scoreRing(lead.score, 'compact') : ''}
        <div class="result-meta-item"><span>Lead</span><strong class="mono">${esc(lead.id)}</strong></div>
        <div class="result-meta-item"><span>Time</span><strong>${esc(formatDuration(lead.actualDurationMs || lead.durationMs || 0) || '—')}</strong></div>
        <div class="result-meta-item"><span>Route</span><strong>${esc(lead.route?.label || 'Not routed')}</strong></div>
      </div>
    </div>
    ${resultScoreChecks(lead)}
    <div class="result-footer-row">
      <span class="muted-note">${esc(routeText)}</span>
      <span class="muted-note">${esc(lead.crm.label)}</span>
    </div>`;
}

function renderInboxControls() {
  const running = state.running;
  $('#btn-run').disabled = running;
  const lead = activeLead();
  const hasRun = Boolean(lead && state.ranLeadIds.has(lead.id));
  $('#btn-intelligence').disabled = running || !lead;
  $('#btn-inbox-rules').disabled = running;
  $$('#tab-inbox .mode-btn').forEach((btn) => { btn.disabled = running; });
  const miniStatus = $('#scenario-pipeline-status');
  if (miniStatus) {
    const progress = state.pipeline?.progress || 0;
    miniStatus.textContent = running
      ? `Running · ${progress}%`
      : hasRun && progress >= 100
        ? outcomeLabel(lead.outcome)
        : 'Ready';
    miniStatus.className = `pipeline-mini-status ${running ? 'running' : hasRun && progress >= 100 ? 'done' : ''}`;
  }
  updateMobileBar();
}

function renderInboxTable() {
  const leads = engine
    .allLeads()
    .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
    .filter((lead) => state.inboxFilter === 'all' || lead.outcome === state.inboxFilter)
    .filter((lead) => {
      const q = state.inboxSearch.trim().toLowerCase();
      if (!q) return true;
      return [lead.id, lead.name, lead.company, lead.email, lead.jobTitle].some((value) =>
        String(value || '').toLowerCase().includes(q)
      );
    });

  $('#inbox-count').textContent = `${leads.length} of ${engine.allLeads().length} leads`;
  $('#inbox-leads').innerHTML = leads.length
    ? leads
        .map(
          (lead) => `
        <tr class="clickable" data-lead="${esc(lead.id)}">
          <td class="mono nowrap">${esc(lead.id)}</td>
          <td class="nowrap">${esc(lead.company)}</td>
          <td class="nowrap">${esc(lead.name)}<div class="muted" style="font-size:11px">${esc(lead.email)}</div></td>
          <td class="mono">${lead.score != null ? `${lead.score}/100` : '—'}</td>
          <td>${outcomePill(lead.outcome)}</td>
          <td class="muted nowrap">${esc(lead.route?.label || 'Not routed')}</td>
          <td class="mono muted nowrap">${esc(formatTime(lead.submittedAt))}</td>
        </tr>`
        )
        .join('')
    : '<tr><td colspan="7"><div class="empty-state">No leads match the current filter.</div></td></tr>';
  bindLeadRows($('#inbox-leads'));

  const mobile = $('#inbox-leads-mobile');
  if (mobile) {
    mobile.innerHTML = leads.length
      ? leads.map((lead) => leadCardHtml(lead)).join('')
      : '<div class="empty-state">No leads match the current filter.</div>';
    bindLeadRows(mobile);
  }
}

function renderInbox() {
  if (!state.pipeline) resetPipelinePreview();
  renderInboxScenarios();
  renderIntakePreview();
  renderPipeline();
  renderInboxResult();
  renderInboxLog();
  renderInboxControls();
  renderInboxTable();
}

/* ---------------- Running the pipeline ---------------- */

function setIntakeCollapsed(collapsed) {
  const panel = $('#inbox-intake-panel');
  const btn = $('#btn-toggle-intake');
  if (!panel) return;
  panel.classList.toggle('is-collapsed', Boolean(collapsed));
  if (btn) btn.textContent = collapsed ? 'Show' : 'Hide';
}

function scrollToPipeline() {
  const panel = $('#pipeline-panel');
  if (!panel) return;
  if (!isMobileViewport()) {
    if (window.innerWidth <= 1180) {
      requestAnimationFrame(() => panel.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }));
    }
    return;
  }
  setIntakeCollapsed(true);
  requestAnimationFrame(() => panel.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }));
}

function scrollToResult() {
  const result = $('#leadflow-result');
  if (!result) return;
  result.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
}

async function runInbox() {
  if (state.running) return;
  const lead = activeLead();
  if (!lead) return;
  state.running = true;
  state.demoLog = [];
  state.stagesExpanded = false;
  state.resultLeadId = lead.id;
  state.selectedLeadId = lead.id;
  state.monitorLeadId = lead.id;
  const stages = buildStages(lead);
  state.pipeline = {
    stages: stages.map((stage) => ({ key: stage.key, label: stage.label, detail: stage.detail, state: 'pending', time: '' })),
    progress: 0,
  };
  state.pipelineElapsed = 0;
  state.pipelineStatus = 'Running';
  state.pipelineTone = 'processing';
  renderInbox();
  updateLeadSelects();
  scrollToPipeline();

  const scenario = { key: scenarioByKey(lead.scenarioKey || state.selectedScenario).key, leadId: lead.id };
  let elapsed = 0;
  const started = performance.now();
  await engine.runScenario(scenario, {
    speed: 1.4,
    onStageStart: (stage, index, total) => {
      const item = state.pipeline.stages[index];
      if (item) item.state = 'running';
      state.pipeline.progress = Math.round((index / total) * 100);
      renderPipeline();
    },
    onStageDone: (stage, index, ms, delay) => {
      const item = state.pipeline.stages[index];
      if (!item) return;
      if (stage.status === 'skipped') item.state = 'skipped';
      else if (stage.status === 'error') item.state = 'error';
      else item.state = 'done';
      elapsed = ms;
      item.time = formatDuration(delay);
      state.pipelineElapsed = Math.round(elapsed);
      state.pipeline.progress = Math.round(((index + 1) / state.pipeline.stages.length) * 100);
      renderPipeline();
    },
    onLog: (evt) => pushInboxLog(evt),
  });

  lead.actualDurationMs = Math.round(performance.now() - started);
  state.ranLeadIds.add(lead.id);
  state.pipeline.progress = 100;
  state.pipelineStatus = outcomeLabel(lead.outcome);
  state.pipelineTone = toneForOutcome(lead.outcome);
  state.running = false;
  renderAll();
  if (lead.outcome === 'duplicate') showToast(`Duplicate detected — updated existing ${lead.dedup.existingLeadId}, no new CRM record.`, 'notice-warn');
  else if (lead.retries > 0) showToast('Enrichment timeout recovered after retry 1 — no re-submission required.');
  else if (lead.outcome === 'rejected') showToast('Submission rejected at validation — spam signals detected.', 'notice-error');
  else if (lead.outcome === 'filtered') showToast('Submission filtered — personal email domain is not routed.', 'notice-warn');
}

/* ---------------- Lead Intelligence ---------------- */

function updateLeadSelects() {
  const leads = engine.allLeads().sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
  const options = leads
    .map(
      (lead) =>
        `<option value="${esc(lead.id)}">${esc(lead.id)} · ${esc(lead.name)} · ${esc(shortOutcomeLabel(lead.outcome))}</option>`
    )
    .join('');
  const leadSelect = $('#lead-select');
  if (leadSelect) {
    if (!leads.some((lead) => lead.id === state.selectedLeadId)) state.selectedLeadId = leads[0]?.id;
    leadSelect.innerHTML = options;
    leadSelect.value = state.selectedLeadId;
  }
  const monitorSelect = $('#monitor-lead-select');
  if (monitorSelect) {
    if (!leads.some((lead) => lead.id === state.monitorLeadId)) state.monitorLeadId = leads[0]?.id;
    monitorSelect.innerHTML = options;
    monitorSelect.value = state.monitorLeadId;
  }
}

function renderIntelligence() {
  updateLeadSelects();
  const lead = engine.getLead(state.selectedLeadId) || engine.getLead('LEAD-1042');
  if (!lead) return;

  const summary = $('#lead-mobile-summary');
  if (summary) {
    summary.className = `mobile-decision mobile-only ${toneForOutcome(lead.outcome)}`;
    summary.innerHTML = `
      <div class="mobile-decision-top">
        <div>
          <div class="mobile-decision-label">Lead decision</div>
          <div class="mobile-decision-value">${esc(outcomeLabel(lead.outcome))}</div>
        </div>
        ${outcomePill(lead.outcome)}
      </div>
      <div class="mobile-decision-meta">${esc(lead.id)} · ${lead.score != null ? `${lead.score}/100 · ` : ''}${esc(lead.route?.label || 'Not routed')} · ${esc(lead.crm.label)}</div>`;
  }

  $('#intelligence-source-pill').textContent = `${lead.source} · ${formatTime(lead.submittedAt)}`;
  $('#intelligence-form').innerHTML = `
    <div class="kv-grid">
      <div class="kv"><div class="kv-label">Lead ID</div><div class="kv-value mono">${esc(lead.id)}</div></div>
      <div class="kv"><div class="kv-label">Full name</div><div class="kv-value">${esc(lead.name)}</div></div>
      <div class="kv"><div class="kv-label">Business email</div><div class="kv-value">${esc(lead.email)}</div></div>
      <div class="kv"><div class="kv-label">Company</div><div class="kv-value">${esc(lead.company)}</div></div>
      <div class="kv"><div class="kv-label">Job title</div><div class="kv-value">${esc(lead.jobTitle)}</div></div>
      <div class="kv"><div class="kv-label">Source</div><div class="kv-value">${esc(lead.source)}</div></div>
    </div>
    <div class="intake-message" style="margin-top:10px"><span class="kv-label">Message</span><p>${esc(lead.message)}</p></div>`;

  $('#intelligence-validation').innerHTML = `
    <div class="check-list">
      ${lead.validation.checks
        .map(
          (check) => `
        <div class="validation-row">
          <span class="validation-mark ${check.status === 'pass' ? 'pass' : 'fail'}">${check.status === 'pass' ? '✓' : '✕'}</span>
          <div>
            <div class="validation-label">${esc(check.label)}</div>
            <div class="validation-detail">${esc(check.detail)}</div>
          </div>
        </div>`
        )
        .join('')}
    </div>`;

  if (lead.enrichment) {
    const c = lead.enrichment.company;
    const e = lead.enrichment.email;
    $('#intelligence-enrichment').innerHTML = `
      <div class="enrich-section">
        <div class="enrich-head"><span class="enrich-title">Company intelligence</span><span class="pill pill-neutral">Clearbit simulated</span></div>
        <div class="kv-grid">
          <div class="kv"><div class="kv-label">Company</div><div class="kv-value">${esc(c.name)}</div></div>
          <div class="kv"><div class="kv-label">Domain</div><div class="kv-value">${esc(c.domain)}</div></div>
          <div class="kv"><div class="kv-label">Size</div><div class="kv-value">${esc(c.sizeLabel)} · ${esc(c.employees)} employees</div></div>
          <div class="kv"><div class="kv-label">Industry</div><div class="kv-value">${esc(c.industry)} · ${esc(c.industryFitLabel)}</div></div>
          <div class="kv"><div class="kv-label">Location</div><div class="kv-value">${esc(c.location)}</div></div>
          <div class="kv"><div class="kv-label">Website</div><div class="kv-value">${esc(c.website)}</div></div>
        </div>
      </div>
      <div class="divider"></div>
      <div class="enrich-section">
        <div class="enrich-head"><span class="enrich-title">Email verification</span><span class="pill pill-neutral">Hunter simulated</span></div>
        <div class="kv-grid">
          <div class="kv"><div class="kv-label">Email</div><div class="kv-value">${esc(e.address)}</div></div>
          <div class="kv"><div class="kv-label">Status</div><div class="kv-value">${esc(e.status)} · confidence ${e.confidence.toFixed(2)}</div></div>
        </div>
      </div>`;
  } else {
    $('#intelligence-enrichment').innerHTML = `<div class="notice notice-warn">Enrichment skipped — lead was blocked at validation (${esc(lead.reasonCodes.join(', ') || 'validation failed')}).</div>`;
  }

  if (lead.score != null) {
    $('#intelligence-score').innerHTML = `
      <div class="score-summary">
        ${scoreRing(lead.score)}
        <div>
          <div class="score-band">${esc(outcomeLabel(lead.scoreBand))}</div>
          <div class="muted-note">${lead.score}/100 points · thresholds: High ≥ ${state.rules.thresholds.high}, Medium ≥ ${state.rules.thresholds.medium}</div>
        </div>
      </div>
      <div class="score-breakdown">
        ${lead.breakdown
          .map(
            (item) => `
          <div class="score-row">
            <div class="score-row-head">
              <div><strong>${esc(item.label)}</strong> <span class="muted">· ${esc(item.detail)}</span></div>
              <span class="score-points">+${esc(item.points)} / ${esc(item.max)}</span>
            </div>
            <div class="confidence-bar"><div class="confidence-fill ${item.points >= item.max * 0.7 ? 'good' : item.points > 0 ? 'mid' : 'bad'}" style="width:${Math.max(0, Math.min(100, item.max ? (item.points / item.max) * 100 : 0))}%"></div></div>
          </div>`
          )
          .join('')}
      </div>`;
  } else {
    $('#intelligence-score').innerHTML = `<div class="notice notice-warn">Not scored — lead was ${esc(outcomeLabel(lead.outcome).toLowerCase())} at validation before scoring.</div>`;
  }

  if (lead.route) {
    $('#intelligence-routing').innerHTML = `
      <div class="route-hero">
        <div>
          <div class="kv-label">Sales destination</div>
          <div class="route-destination">${esc(lead.route.label)}</div>
          <div class="route-channels">${lead.route.channels.map((channel) => `<span class="pill pill-neutral">${esc(channel)}</span>`).join(' ')}</div>
        </div>
        ${outcomePill(lead.outcome)}
      </div>
      <div class="divider"></div>
      <div class="kv-grid">
        <div class="kv"><div class="kv-label">CRM action</div><div class="kv-value">${esc(lead.crm.label)}</div></div>
        <div class="kv"><div class="kv-label">Duplicate protection</div><div class="kv-value">${lead.dedup?.duplicate ? `Matched ${esc(lead.dedup.existingLeadId)} · update existing` : 'No duplicate found'}</div></div>
      </div>
      ${lead.dedup?.duplicate ? `<div class="notice notice-warn" style="margin-top:10px">Duplicate protection: existing CRM record <strong>${esc(lead.dedup.existingCrmId)}</strong> updated — no duplicate contact or company created.</div>` : ''}
      ${lead.retries ? `<div class="notice notice-warn" style="margin-top:10px">Enrichment timeout recovered after retry ${lead.retries}/3 using stored form data.</div>` : ''}`;
  } else {
    $('#intelligence-routing').innerHTML = `<div class="notice ${lead.outcome === 'rejected' ? 'notice-error' : 'notice-warn'}">Not routed — lead was ${esc(outcomeLabel(lead.outcome).toLowerCase())} at validation. No CRM record was created.</div>`;
  }

  const stages = buildStages(lead);
  const totalMs = stages.reduce((sum, stage) => sum + (stage.ms || 0), 0);
  $('#intelligence-timeline-meta').textContent = `${stages.length} stages · ${formatDuration(totalMs)} (simulated)`;
  const base = new Date(lead.submittedAt).getTime();
  let offset = 0;
  $('#intelligence-timeline').innerHTML = stages
    .map((stage) => {
      offset += stage.ms || 200;
      const stateLabel = stage.status === 'skipped' ? 'Skipped' : stage.status === 'error' ? 'Blocked' : 'Completed';
      return `<li><div class="tl-time">${esc(formatTime(new Date(base + offset)))} · ${esc(formatDuration(stage.ms || 200))} · ${esc(stateLabel)}</div><div class="tl-title">${esc(stage.label)}</div><div>${esc(stage.detail)}</div></li>`;
    })
    .join('');
}

/* ---------------- Rules & Routing ---------------- */

function scoringInputRow(label, detail, path, value) {
  return `
    <div class="rule-row">
      <div>
        <div class="rule-label">${esc(label)}</div>
        <div class="rule-detail">${esc(detail)}</div>
      </div>
      <input class="input rule-input" type="number" min="0" max="50" step="1" value="${esc(value)}" data-rule="${esc(path)}" aria-label="${esc(label)} points" />
    </div>`;
}

function buildRulesForm() {
  const r = state.rules;
  const html = `
    <div class="rule-group">
      <div class="rule-group-title">Company size</div>
      ${scoringInputRow('Enterprise', '1000+ employees', 'size.enterprise', r.size.enterprise)}
      ${scoringInputRow('Mid-market', '100–999 employees', 'size.midMarket', r.size.midMarket)}
      ${scoringInputRow('Small', '1–99 employees', 'size.small', r.size.small)}
      ${scoringInputRow('Unknown', 'Size not resolved', 'size.unknown', r.size.unknown)}
    </div>
    <div class="rule-group">
      <div class="rule-group-title">Industry fit</div>
      ${scoringInputRow('Ideal fit', 'Core target vertical', 'industry.ideal', r.industry.ideal)}
      ${scoringInputRow('Good fit', 'Adjacent vertical', 'industry.good', r.industry.good)}
      ${scoringInputRow('Poor fit', 'Outside ICP', 'industry.poor', r.industry.poor)}
    </div>
    <div class="rule-group">
      <div class="rule-group-title">Job title</div>
      ${scoringInputRow('Decision maker', 'Founder, C-level, VP, Head', 'title.decisionMaker', r.title.decisionMaker)}
      ${scoringInputRow('Manager', 'Team or department lead', 'title.manager', r.title.manager)}
      ${scoringInputRow('Individual contributor', 'Specialist, coordinator, student', 'title.employee', r.title.employee)}
    </div>
    <div class="rule-group">
      <div class="rule-group-title">Email quality</div>
      ${scoringInputRow('Verified business email', 'Hunter verification succeeded', 'emailVerified', r.emailVerified)}
    </div>`;

  const thresholdHtml = `
    <div class="rule-row">
      <div><div class="rule-label">High priority threshold</div><div class="rule-detail">Score ≥ this value routes to Account Executive</div></div>
      <div class="threshold-inputs">
        <input class="input rule-input" type="number" min="0" max="100" step="1" value="${esc(r.thresholds.high)}" data-threshold="high" aria-label="High threshold" />
        <input type="range" min="0" max="100" step="1" value="${esc(r.thresholds.high)}" data-threshold-range="high" aria-label="High threshold slider" />
      </div>
    </div>
    <div class="rule-row">
      <div><div class="rule-label">Medium priority threshold</div><div class="rule-detail">Score ≥ this value routes to Inbound Pool</div></div>
      <div class="threshold-inputs">
        <input class="input rule-input" type="number" min="0" max="100" step="1" value="${esc(r.thresholds.medium)}" data-threshold="medium" aria-label="Medium threshold" />
        <input type="range" min="0" max="100" step="1" value="${esc(r.thresholds.medium)}" data-threshold-range="medium" aria-label="Medium threshold slider" />
      </div>
    </div>
    <div id="rules-threshold-error" class="notice notice-error hidden" style="margin-top:10px">High threshold must be greater than Medium threshold.</div>`;

  $('#rules-form').innerHTML = html;
  $('#rules-threshold-form').innerHTML = thresholdHtml;
  state.rulesBuilt = true;
}

function syncRulesInputs() {
  $$('#rules-form [data-rule]').forEach((input) => {
    const [group, key] = input.dataset.rule.split('.');
    const value = key ? state.rules[group][key] : state.rules[group];
    if (document.activeElement !== input) input.value = value;
  });
  $$('#rules-threshold-form [data-threshold]').forEach((input) => {
    if (document.activeElement !== input) input.value = state.rules.thresholds[input.dataset.threshold];
  });
  $$('#rules-threshold-form [data-threshold-range]').forEach((input) => {
    input.value = state.rules.thresholds[input.dataset.thresholdRange];
  });
}

function renderRulesDestinations() {
  const routing = state.rules.routing;
  $('#rules-destinations').innerHTML = ['high', 'medium', 'low']
    .map((key) => {
      const route = routing[key];
      const threshold = key === 'high' ? `≥ ${state.rules.thresholds.high}` : key === 'medium' ? `${state.rules.thresholds.medium}–${state.rules.thresholds.high - 1}` : `< ${state.rules.thresholds.medium}`;
      return `
        <div class="route-map-row">
          ${outcomePill(key)}
          <div class="route-map-main">
            <div class="route-map-title">${esc(route.label)}</div>
            <div class="route-map-channels">${route.channels.map((c) => esc(c)).join(' · ')}</div>
          </div>
          <span class="route-map-threshold mono">${esc(threshold)}</span>
        </div>`;
    })
    .join('');
}

function renderRulesPreview() {
  const leads = engine.allLeads().sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
  const changed = leads.filter((lead) => state.ruleChanges.has(lead.id));
  $('#rules-preview-meta').textContent = `${leads.length} leads · ${changed.length} changed`;
  $('#rules-preview').innerHTML = `
    <div class="rules-preview-list">
      ${leads
        .map((lead) => {
          const change = state.ruleChanges.get(lead.id);
          const delta = change && lead.score != null && change.oldScore != null ? lead.score - change.oldScore : null;
          return `
          <button class="rule-preview-row ${change ? 'changed' : ''}" type="button" data-lead="${esc(lead.id)}">
            <span class="rule-preview-main">
              <span class="mono">${esc(lead.id)}</span>
              <span>${esc(lead.name)} · ${esc(lead.company)}</span>
            </span>
            <span class="rule-preview-score">
              ${change && change.oldScore !== lead.score ? `<span class="muted">${change.oldScore ?? '—'} →</span> ` : ''}
              <strong>${lead.score != null ? `${lead.score}/100` : '—'}</strong>
              ${delta ? `<span class="delta ${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '+' : ''}${delta}</span>` : ''}
            </span>
            ${outcomePill(lead.outcome)}
          </button>`;
        })
        .join('')}
    </div>`;
  bindLeadRows($('#rules-preview'));
}

function renderRules() {
  if (!state.rulesBuilt) buildRulesForm();
  syncRulesInputs();
  renderRulesDestinations();
  renderRulesPreview();
}

function applyRulesFromInputs() {
  const rules = cloneRules(state.rules);
  $$('#rules-form [data-rule]').forEach((input) => {
    const value = Math.max(0, Math.min(50, Number(input.value) || 0));
    const [group, key] = input.dataset.rule.split('.');
    if (key) rules[group][key] = value;
    else rules[group] = value;
  });
  $$('#rules-threshold-form [data-threshold]').forEach((input) => {
    rules.thresholds[input.dataset.threshold] = Math.max(0, Math.min(100, Number(input.value) || 0));
  });
  const errEl = $('#rules-threshold-error');
  if (rules.thresholds.high <= rules.thresholds.medium) {
    if (errEl) errEl.classList.remove('hidden');
    return false;
  }
  if (errEl) errEl.classList.add('hidden');
  state.rules = rules;

  const previous = new Map(engine.allLeads().map((lead) => [lead.id, { score: lead.score, outcome: lead.outcome }]));
  engine.recalc(state.rules);
  const changes = new Map();
  for (const lead of engine.allLeads()) {
    const before = previous.get(lead.id);
    if (before && (before.score !== lead.score || before.outcome !== lead.outcome)) {
      changes.set(lead.id, { oldScore: before.score, oldOutcome: before.outcome });
    }
  }
  state.ruleChanges = changes;
  return true;
}

/* ---------------- Automation Monitor ---------------- */

function renderMonitor() {
  updateLeadSelects();
  const stats = [
    { label: 'Executions', value: engine.stats.simulations, sub: 'Pipeline runs this session', cls: '' },
    { label: 'Events logged', value: engine.events.length, sub: 'In-memory JSON event log', cls: '' },
    { label: 'Duplicates blocked', value: engine.stats.duplicatesBlocked, sub: 'Existing CRM record updated', cls: 'stat-amber' },
    { label: 'Retries recovered', value: engine.stats.retriesRecovered, sub: 'State preserved across retries', cls: 'stat-green' },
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
  $('#monitor-events').innerHTML = pageEvents.length
    ? pageEvents
        .map(
          (evt) => `
          <tr>
            <td class="mono muted nowrap">${esc(formatTime(evt.timestamp))}</td>
            <td class="mono nowrap">${esc(evt.leadId)}</td>
            <td class="nowrap"><span class="event-level ${esc(evt.level)}">${esc(evt.type)}</span></td>
            <td>${esc(evt.message)}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4"><div class="empty-state">No events for this filter yet. Run a scenario.</div></td></tr>`;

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
            <div class="mobile-event-job">${esc(evt.leadId)}</div>
          </article>`
          )
          .join('')
      : '<div class="empty-state">No events for this filter yet. Run a scenario.</div>';
  }

  const moreRow = $('#monitor-more-row');
  if (moreRow) {
    const remaining = events.length - pageEvents.length;
    moreRow.innerHTML = remaining > 0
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
}

/* ---------------- Mobile action bar ---------------- */

function isResultCardVisible() {
  const result = $('#leadflow-result');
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
  const secondary = $('#btn-mobile-replay');
  const fill = $('#mab-progress-fill');
  if (!scenarioLabel || !statusLabel || !primary) return;

  const lead = activeLead();
  const running = state.running;
  const hasRun = Boolean(lead && state.ranLeadIds.has(lead.id));
  const done = (state.pipeline?.progress || 0) >= 100 && hasRun;
  const scenario = currentScenario();
  scenarioLabel.textContent = scenario?.title || lead?.company || 'Lead pipeline';
  const progress = state.pipeline?.progress || 0;
  const runningStage = state.pipeline?.stages?.find((stage) => stage.state === 'running');
  statusLabel.textContent = running
    ? `${runningStage?.label || 'Processing'} · ${progress}%`
    : done
      ? `${outcomeLabel(lead.outcome)} · ${lead.score != null ? `${lead.score}/100` : 'not scored'}`
      : 'Ready';
  if (fill) fill.style.width = `${progress}%`;

  primary.disabled = running;
  if (running) {
    primary.textContent = 'Processing…';
    primary.dataset.action = 'none';
  } else if (done) {
    const visible = isResultCardVisible();
    primary.textContent = visible ? 'Lead details' : 'View result';
    primary.dataset.action = visible ? 'details' : 'result';
  } else {
    primary.textContent = 'Run pipeline';
    primary.dataset.action = 'run';
  }
  if (secondary) {
    secondary.hidden = !hasRun || running || primary.dataset.action === 'details';
    secondary.textContent = 'Details';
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
  bar.classList.toggle('tablet-visible', state.tab === 'inbox' && !runVisible);
}

/* ---------------- Rules events ---------------- */

function bindRulesInputs() {
  const onRuleInput = (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const range = target.dataset.thresholdRange;
    const threshold = target.dataset.threshold;
    if (range) {
      state.rules.thresholds[range] = Number(target.value);
      syncRulesInputs();
    }
    if (target.matches('[data-rule], [data-threshold], [data-threshold-range]')) {
      if (applyRulesFromInputs()) {
        renderRulesDestinations();
        renderRulesPreview();
        updateMobileBar();
      } else if (threshold || range) {
        // keep invalid values visible for correction; do not recalc
      }
    }
  };
  $('#rules-form').addEventListener('input', onRuleInput);
  $('#rules-threshold-form').addEventListener('input', onRuleInput);
}

/* ---------------- Reset & bindings ---------------- */

function resetSession() {
  if (state.running) return;
  engine = new LeadEngine(LEADS, cloneRules(DEFAULT_RULES));
  state.selectedScenario = 'qualified';
  state.activeLeadId = 'LEAD-1042';
  state.selectedLeadId = 'LEAD-1042';
  state.resultLeadId = 'LEAD-1042';
  state.monitorLeadId = 'LEAD-1045';
  state.rules = cloneRules(DEFAULT_RULES);
  state.ranLeadIds = new Set();
  state.running = false;
  state.pipelineElapsed = 0;
  state.stagesExpanded = false;
  state.demoLog = [];
  state.inboxFilter = 'all';
  state.inboxSearch = '';
  state.monitorFilter = 'all';
  state.monitorLimit = 30;
  state.ruleChanges = new Map();
  state.rulesBuilt = false;
  setIntakeCollapsed(false);
  $('#lead-filter').value = 'all';
  $('#lead-search').value = '';
  $('#monitor-filter').value = 'all';
  resetPipelinePreview();
  renderAll();
  showToast('Session reset — fixtures and rules restored.');
}

function renderAll() {
  renderSideScenarios();
  renderCommand();
  if (!state.pipeline) resetPipelinePreview();
  renderInbox();
  renderIntelligence();
  if (state.rulesBuilt) {
    syncRulesInputs();
    renderRulesDestinations();
    renderRulesPreview();
  } else if (state.tab === 'rules') {
    renderRules();
  }
  renderMonitor();
  updateLeadSelects();
  updateMobileBar();
}

function bindEvents() {
  $$('#main-nav .nav-btn, #bottom-nav .bottom-nav-btn, #tablet-nav .tablet-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => goto(btn.dataset.tab));
  });
  $$('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => goto(btn.dataset.goto));
  });

  $('#btn-reset').addEventListener('click', resetSession);

  $('#btn-run').addEventListener('click', () => void runInbox());
  $('#btn-intelligence').addEventListener('click', () => {
    state.selectedLeadId = state.resultLeadId || state.activeLeadId;
    renderLeadSelects();
    goto('intelligence');
  });
  $('#btn-inbox-rules').addEventListener('click', () => goto('rules'));

  $('#btn-toggle-stages').addEventListener('click', () => {
    state.stagesExpanded = !state.stagesExpanded;
    renderPipeline();
  });

  $('#btn-toggle-intake').addEventListener('click', () => {
    const panel = $('#inbox-intake-panel');
    setIntakeCollapsed(!panel.classList.contains('is-collapsed'));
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
      state.selectedLeadId = state.resultLeadId || state.activeLeadId;
      renderLeadSelects();
      goto('intelligence');
      return;
    }
    void runInbox();
  });

  $('#btn-mobile-replay').addEventListener('click', () => {
    state.selectedLeadId = state.resultLeadId || state.activeLeadId;
    renderLeadSelects();
    goto('intelligence');
  });

  $('#lead-select').addEventListener('change', (event) => {
    state.selectedLeadId = event.target.value;
    renderIntelligence();
  });

  $('#lead-filter').addEventListener('change', (event) => {
    state.inboxFilter = event.target.value;
    renderInboxTable();
  });
  $('#lead-search').addEventListener('input', (event) => {
    state.inboxSearch = event.target.value;
    renderInboxTable();
  });

  $('#monitor-filter').addEventListener('change', (event) => {
    state.monitorFilter = event.target.value;
    state.monitorLimit = 30;
    renderMonitor();
  });
  $('#monitor-lead-select').addEventListener('change', (event) => {
    state.monitorLeadId = event.target.value;
  });
  $('#monitor-btn-run').addEventListener('click', async () => {
    if (state.running) return;
    const lead = engine.getLead(state.monitorLeadId);
    if (!lead) return;
    state.activeLeadId = lead.id;
    state.resultLeadId = lead.id;
    state.selectedLeadId = lead.id;
    if (lead.scenarioKey) state.selectedScenario = lead.scenarioKey;
    state.demoLog = [];
    state.stagesExpanded = false;
    resetPipelinePreview();
    goto('inbox');
    await runInbox();
  });

  $('#btn-recalc').addEventListener('click', () => {
    if (applyRulesFromInputs()) {
      syncRulesInputs();
      renderRulesDestinations();
      renderRulesPreview();
      renderAll();
      showToast(`Recalculated ${engine.allLeads().length} leads · ${state.ruleChanges.size} changed.`);
    }
  });
  $('#btn-reset-rules').addEventListener('click', () => {
    state.rules = cloneRules(DEFAULT_RULES);
    state.ruleChanges = new Map();
    engine.recalc(state.rules);
    syncRulesInputs();
    renderRulesDestinations();
    renderRulesPreview();
    renderAll();
    showToast('Scoring rules reset to defaults.');
  });

  window.addEventListener('resize', () => updateTabletSticky());
  let scrollRafPending = false;
  window.addEventListener(
    'scroll',
    () => {
      if (state.tab !== 'inbox' || scrollRafPending) return;
      scrollRafPending = true;
      requestAnimationFrame(() => {
        scrollRafPending = false;
        updateMobileBar();
      });
    },
    { passive: true }
  );

  bindRulesInputs();
}

function renderLeadSelects() {
  updateLeadSelects();
}

function init() {
  bindEvents();
  resetPipelinePreview();
  renderAll();
  goto('command');
}

init();
