import {
  COMPETENCIES,
  ASSESSMENTS,
  ASSESSMENT_ID,
  QUESTIONS,
  ASSESSMENT_TYPES,
  PROFILE_FIXTURES,
  INSIGHTS,
  STATUS_LABELS,
  DEMO_USER,
} from './data.js';
import {
  PrismEngine,
  scoreAssessment,
  isAnswered,
  deriveReport,
  compareReports,
  formatDate,
  scoreBand,
} from './engine.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const COMPETENCY_MAP = Object.fromEntries(COMPETENCIES.map((c) => [c.key, c]));
const ASSESSMENT = ASSESSMENTS.find((a) => a.id === ASSESSMENT_ID) || ASSESSMENTS[0];

let engine = new PrismEngine();
let toastTimer = null;

const state = {
  tab: 'development',
  selectedReportId: engine.getLatestReport().id,
  assessmentStarted: false,
  currentIndex: 0,
  answers: {},
  insightCategory: 'all',
  insightStatus: 'all',
  insightSearch: '',
  mobileTab: 'development',
  mobileAssessmentOpen: false,
  mobileProfileSegment: 'overview',
};

function showToast(message, tone = '') {
  const el = $('#toast');
  el.className = `notice toast ${tone}`;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
}

function closeMobileMenu() {
  const menu = $('#mobile-menu');
  const btn = $('#btn-mobile-menu');
  if (menu) menu.classList.add('hidden');
  if (btn) {
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = 'Menu <span aria-hidden="true">+</span>';
  }
}

function isMobileApp() {
  return window.innerWidth <= 767;
}

let lastMobileLayout = isMobileApp();

function renderDesktopTab(tab) {
  if (tab === 'development') renderDevelopment();
  if (tab === 'assessment') renderAssessment();
  if (tab === 'profile') renderProfile();
  if (tab === 'report') renderReport();
  if (tab === 'insights') renderInsights();
}

function goto(tab) {
  state.tab = tab;
  closeMobileMenu();
  document.body.classList.remove('tab-development', 'tab-assessment', 'tab-profile', 'tab-report', 'tab-insights');
  document.body.classList.add(`tab-${tab}`);
  $$('#main-nav .nav-btn, #mobile-menu [data-tab]').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  $$('.tab').forEach((section) => section.classList.toggle('active', section.id === `tab-${tab}`));
  if (isMobileApp()) {
    if (tab === 'assessment') {
      openMobileAssessment();
      return;
    }
    state.mobileTab = tab;
    renderMobile();
    return;
  }
  state.mobileAssessmentOpen = false;
  document.body.classList.remove('assessment-active');
  renderDesktopTab(tab);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ---------------- Radar chart ---------------- */

function radarPoints(scores, radius, cx = 210, cy = 178) {
  return COMPETENCIES.map((competency, index) => {
    const score = Math.max(0, Math.min(100, Number(scores?.[competency.key] ?? 0)));
    const angle = ((index * 60 - 90) * Math.PI) / 180;
    const r = (radius * score) / 100;
    return [Number((cx + r * Math.cos(angle)).toFixed(1)), Number((cy + r * Math.sin(angle)).toFixed(1))];
  });
}

function radarSvg(scores, previousScores = null) {
  const cx = 210;
  const cy = 178;
  const radius = 112;
  const rings = [25, 50, 75, 100]
    .map((level) => {
      const pts = radarPoints(Object.fromEntries(COMPETENCIES.map((c) => [c.key, level])), radius, cx, cy)
        .map(([x, y]) => `${x},${y}`)
        .join(' ');
      return `<polygon points="${pts}" fill="none" stroke="#D9D5C9" stroke-width="1"/>`;
    })
    .join('');

  const axes = COMPETENCIES.map((competency, index) => {
    const angle = ((index * 60 - 90) * Math.PI) / 180;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#D9D5C9" stroke-width="1"/>`;
  }).join('');

  const labels = COMPETENCIES.map((competency, index) => {
    const angle = ((index * 60 - 90) * Math.PI) / 180;
    const r = radius + 34;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    const cos = Math.cos(angle);
    const anchor = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
    const lines = competency.short.split(' ');
    const label = lines.length > 1 ? [lines[0], lines.slice(1).join(' ')] : [competency.short];
    return `<text x="${x.toFixed(1)}" y="${(y - (label.length - 1) * 5).toFixed(1)}" text-anchor="${anchor}" font-family="Inter, sans-serif" font-size="10" font-weight="600" fill="#51544A">${label
      .map((part, i) => `<tspan x="${x.toFixed(1)}" dy="${i === 0 ? 0 : 12}">${esc(part)}</tspan>`)
      .join('')}</text>`;
  }).join('');

  const currentPts = radarPoints(scores, radius, cx, cy);
  const currentPolygon = currentPts.map(([x, y]) => `${x},${y}`).join(' ');
  const dots = currentPts
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#C5F05A" stroke="#20231F" stroke-width="1.5"/>`)
    .join('');

  const previousPolygon = previousScores
    ? `<polygon points="${radarPoints(previousScores, radius, cx, cy)
        .map(([x, y]) => `${x},${y}`)
        .join(' ')}" fill="none" stroke="#788C65" stroke-width="1.5" stroke-dasharray="5 4" opacity="0.95"/>`
    : '';

  return `<svg class="radar-svg" viewBox="0 0 420 356" role="img" aria-label="Competency radar chart">
    ${rings}${axes}${labels}${previousPolygon}
    <polygon points="${currentPolygon}" fill="rgba(32, 35, 31, 0.08)" stroke="#20231F" stroke-width="1.9" stroke-linejoin="round"/>
    ${dots}
  </svg>`;
}

function overallRing(overall, size = 'normal') {
  const clamped = Math.max(0, Math.min(100, Number(overall) || 0));
  return `<div class="overall-ring ${size}" style="--score:${clamped}" role="img" aria-label="Overall index: ${esc(overall)} out of 100"><span><strong>${esc(Number(overall).toFixed(1))}</strong><small>/100</small></span></div>`;
}

function statusPill(status) {
  return `<span class="pill pill-${esc(status)}">${esc(STATUS_LABELS[status] || status)}</span>`;
}

function deltaChip(delta, suffix = '') {
  if (delta == null || Number.isNaN(Number(delta))) return '';
  const value = Number(delta);
  const cls = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  const label = `${value > 0 ? '+' : ''}${value}${suffix}`;
  return `<span class="delta ${cls}">${esc(label)}</span>`;
}

function bandLabel(score) {
  const band = scoreBand(score);
  return band === 'strength' ? 'Strength' : band === 'steady' ? 'Steady' : 'Focus area';
}

/* ---------------- My Development ---------------- */

function renderSideAssessments() {
  $('#side-assessments').innerHTML = ASSESSMENTS.map(
    (item) => `
      <li>
        <button type="button" data-assessment="${esc(item.id)}" ${item.status === 'coming-soon' ? 'disabled' : ''}>
          <span>${esc(item.title)}</span>
          <span class="pill pill-${item.status === 'available' ? 'available' : 'neutral'}" style="padding:2px 7px;font-size:9.5px">${item.status === 'available' ? 'Active' : 'Soon'}</span>
        </button>
      </li>`
  ).join('');
  $$('#side-assessments button').forEach((btn) => {
    if (btn.disabled) return;
    btn.addEventListener('click', () => goto('assessment'));
  });
}

function renderDevelopment() {
  const latest = engine.getLatestReport();
  const previous = engine.getPreviousReport(latest.id);
  const comparison = compareReports(latest, previous);
  const heroAtlas = $('#hero-atlas');
  if (heroAtlas) {
    heroAtlas.innerHTML = `${radarSvg(latest.scores, previous?.scores)}<div class="atlas-score-chip"><span>Overall index</span><strong>${latest.overall.toFixed(1)}</strong></div>`;
  }

  const stats = [
    { label: 'Overall index', value: latest.overall.toFixed(1), sub: `${latest.profileLabel} · out of 100`, cls: '' },
    { label: 'Assessments completed', value: engine.reports.length, sub: 'Immutable report snapshots', cls: '' },
    { label: 'Top strengths', value: latest.strengths.length, sub: latest.strengths.map((s) => s.label).slice(0, 2).join(' · '), cls: 'stat-positive' },
    { label: 'Focus areas', value: latest.developmentAreas.length, sub: latest.developmentAreas.map((s) => s.label).slice(0, 2).join(' · '), cls: 'stat-accent' },
  ];
  $('#dev-stats').innerHTML = stats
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
    ['Change vs previous', comparison ? `${comparison.overallDelta > 0 ? '+' : ''}${comparison.overallDelta}` : 'Baseline'],
    ['Competencies assessed', COMPETENCIES.length],
    ['Shared practices', INSIGHTS.length],
    ['Reports stored', engine.reports.length],
  ];
  $('#dev-mini').innerHTML = mini
    .map(([label, value]) => `<div class="mini-metric"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`)
    .join('');

  $('#dev-profile-preview').innerHTML = `
    <div class="dev-profile-grid">
      <div class="dev-radar">${radarSvg(latest.scores, previous?.scores)}</div>
      <div class="dev-profile-side">
        <div class="dev-overall-row">
          ${overallRing(latest.overall, 'compact')}
          <div>
            <div class="profile-label-pill">${esc(latest.profileLabel)}</div>
            <div class="muted-note">${esc(latest.assessmentTitle)} · ${esc(formatDate(latest.completedAt))}</div>
          </div>
        </div>
        <div class="mini-bars">
          ${latest.orderedScores
            .slice()
            .sort((a, b) => b.score - a.score)
            .slice(0, 3)
            .map(
              (item) => `
            <div class="mini-bar-row">
              <div class="mini-bar-head"><span>${esc(item.label)}</span><strong>${item.score}</strong></div>
              <div class="confidence-bar"><div class="confidence-fill" style="width:${item.score}%"></div></div>
            </div>`
            )
            .join('')}
        </div>
        <button class="btn btn-primary" data-goto="profile">Open competency profile</button>
        <div class="radar-legend"><span class="legend-current">Current</span><span class="legend-previous">Previous</span></div>
      </div>
    </div>`;

  $('#dev-assessments').innerHTML = ASSESSMENTS.map((item) => {
    const available = item.status === 'available';
    return `
      <div class="catalog-card ${available ? '' : 'locked'}">
        <div class="catalog-card-top">
          <div>
            <div class="catalog-title">${esc(item.title)}</div>
            <div class="catalog-meta">${esc(item.minutes)} min · ${COMPETENCIES.length} competencies</div>
          </div>
          <span class="pill pill-${available ? 'available' : 'neutral'}">${available ? 'Available' : 'Coming soon'}</span>
        </div>
        <p class="catalog-desc">${esc(item.description)}</p>
        ${
          available
            ? `<button class="btn btn-small btn-primary" data-goto="assessment">${Object.keys(state.answers).length ? 'Continue assessment' : 'Start assessment'}</button>`
            : '<button class="btn btn-small" type="button" disabled>Coming soon</button>'
        }
      </div>`;
  }).join('');

  $('#dev-history').innerHTML = engine.reports
    .map(
      (report) => `
      <button class="history-row" type="button" data-report="${esc(report.id)}">
        <span class="history-main">
          <span class="mono history-id">${esc(report.id)}</span>
          <span class="history-title">${esc(report.assessmentTitle)}</span>
          <span class="history-date">${esc(formatDate(report.completedAt))}</span>
        </span>
        <span class="history-score">${report.overall.toFixed(1)}</span>
        <span class="pill pill-${report.profileKey === 'high' ? 'approved' : report.profileKey === 'growth' ? 'reviewed' : 'accent'}">${esc(report.profileLabel)}</span>
      </button>`
    )
    .join('');
  $$('#dev-history [data-report]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedReportId = btn.dataset.report;
      goto('profile');
    });
  });

  const architecture = [
    ['Configurable question engine', 'Multiple choice, situational, rating-scale and open-text questions mapped to competencies.'],
    ['Weighted scoring', 'Transparent section and question weights produce section ratings and an overall index.'],
    ['Personalized reporting', 'Deterministic insight fixtures explain strengths, development areas and practical actions.'],
    ['Collective intelligence', 'Moderated, anonymized practices are reused in future growth plans.'],
  ];
  $('#dev-architecture').innerHTML = architecture
    .map(
      ([title, detail], index) => `
      <div class="arch-step">
        <div class="arch-num">${String(index + 1).padStart(2, '0')}</div>
        <div class="arch-title">${esc(title)}</div>
        <div class="arch-detail">${esc(detail)}</div>
      </div>`
    )
    .join('');

  bindGoto($('#tab-development'));
}

function bindGoto(root = document) {
  $$('[data-goto]', root).forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => goto(btn.dataset.goto));
  });
}

/* ---------------- Assessment Studio ---------------- */

function answeredCount() {
  return QUESTIONS.filter((q) => isAnswered(q, state.answers[q.id])).length;
}

function renderAssessment() {
  const container = $('#assessment-content');
  const statusPill = $('#assessment-status-pill');

  if (!state.assessmentStarted) {
    const draftCount = answeredCount();
    statusPill.textContent = draftCount ? `${draftCount}/${QUESTIONS.length} answered` : 'Not started';
    statusPill.className = `pill ${draftCount ? 'pill-processing' : 'pill-neutral'}`;
    container.innerHTML = `
      <div class="assessment-intro">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">${esc(ASSESSMENT.title)}</div>
            <span class="pill pill-accent">${esc(ASSESSMENT.subtitle)}</span>
          </div>
          <div class="panel-body assessment-intro-body">
            <p class="assessment-lead">${esc(ASSESSMENT.description)}</p>
            <div class="assessment-meta-row">
              <span class="meta-chip"><strong>${QUESTIONS.length}</strong> questions</span>
              <span class="meta-chip"><strong>${ASSESSMENT.minutes} min</strong> reflection</span>
              <span class="meta-chip"><strong>4</strong> question formats</span>
              <span class="meta-chip"><strong>${COMPETENCIES.length}</strong> competencies</span>
            </div>
            <div class="assessment-formats">
              ${Object.entries(ASSESSMENT_TYPES)
                .map(([key, label]) => `<span class="format-pill">${esc(label)}</span>`)
                .join('')}
            </div>
            <div class="competency-chips">
              ${COMPETENCIES.map((c) => `<span class="competency-chip">${esc(c.label)}</span>`).join('')}
            </div>
            <div class="assessment-actions">
              <button class="btn btn-primary" type="button" data-action="${draftCount ? 'resume' : 'start'}">${draftCount ? `Continue assessment (${draftCount}/${QUESTIONS.length})` : 'Start assessment'}</button>
              ${draftCount ? '<button class="btn btn-ghost" type="button" data-action="restart">Start over</button>' : ''}
            </div>
            <p class="muted-note">This is an illustrative development assessment, not a clinical or psychometric instrument. Responses are kept in memory for this demo session only.</p>
          </div>
        </div>
      </div>`;
    return;
  }

  const question = QUESTIONS[state.currentIndex];
  const total = QUESTIONS.length;
  const currentAnswer = state.answers[question.id];
  const answered = isAnswered(question, currentAnswer);
  const progress = Math.round(((state.currentIndex + (answered ? 1 : 0)) / total) * 100);
  statusPill.textContent = `Question ${state.currentIndex + 1} of ${total}`;
  statusPill.className = 'pill pill-processing';

  const dots = QUESTIONS.map((q, index) => {
    const done = isAnswered(q, state.answers[q.id]);
    const current = index === state.currentIndex;
    return `<button type="button" class="q-dot ${current ? 'current' : ''} ${done ? 'done' : ''}" data-action="dot" data-index="${index}" aria-label="Question ${index + 1}${done ? ' answered' : ''}">${index + 1}</button>`;
  }).join('');

  let inputHtml = '';
  if (question.type === 'multiple-choice' || question.type === 'situational') {
    inputHtml = `
      <div class="option-list" role="group" aria-label="Answer options">
        ${question.options
          .map(
            (option, index) => `
          <button type="button" class="option-card ${Number(currentAnswer) === index ? 'selected' : ''}" data-action="option" data-option="${index}" aria-pressed="${Number(currentAnswer) === index}">
            <span class="option-letter">${String.fromCharCode(65 + index)}</span>
            <span class="option-text">${esc(option.text)}</span>
          </button>`
          )
          .join('')}
      </div>`;
  } else if (question.type === 'rating-scale') {
    inputHtml = `
      <div class="scale-row" role="group" aria-label="Rating scale">
        ${[1, 2, 3, 4, 5]
          .map(
            (value) => `
          <button type="button" class="scale-btn ${Number(currentAnswer) === value ? 'selected' : ''}" data-action="scale" data-scale="${value}" aria-pressed="${Number(currentAnswer) === value}">
            <span class="scale-num">${value}</span>
            <span class="scale-label">${esc(question.scaleLabels?.[value - 1] || value)}</span>
          </button>`
          )
          .join('')}
      </div>`;
  } else {
    inputHtml = `
      <div class="open-answer-wrap">
        <textarea id="assessment-textarea" class="textarea" rows="5" placeholder="${esc(question.placeholder || 'Write your response…')}" maxlength="700" aria-label="Your response">${esc(currentAnswer || '')}</textarea>
        <div class="open-answer-tools">
          <button type="button" class="btn btn-ghost btn-small" data-action="sample">Use sample response</button>
          <span class="muted-note">Suggested length: 2–4 sentences</span>
        </div>
      </div>`;
  }

  container.innerHTML = `
    <div class="assessment-shell">
      <div class="panel assessment-panel">
        <div class="assessment-progress-head">
          <div>
            <div class="eyebrow" style="margin-bottom:2px">${esc(ASSESSMENT.title)}</div>
            <div class="assessment-step-label">Question ${state.currentIndex + 1} of ${total}</div>
          </div>
          <div class="assessment-progress-right">
            <span class="pill pill-accent">${esc(COMPETENCY_MAP[question.competency]?.label || question.competency)}</span>
            <span class="pill pill-neutral">${esc(ASSESSMENT_TYPES[question.type])}</span>
          </div>
        </div>
        <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><div class="progress-bar" style="width:${progress}%"></div></div>
        <div class="q-dots" aria-label="Question navigator">${dots}</div>
        <div class="assessment-question-card">
          ${question.scenario ? `<div class="scenario-box"><span class="scenario-label">Scenario</span><p>${esc(question.scenario)}</p></div>` : ''}
          <h3 class="question-prompt">${esc(question.prompt)}</h3>
          ${inputHtml}
        </div>
        <div class="assessment-footer">
          <button type="button" class="btn" data-action="back" ${state.currentIndex === 0 ? 'disabled' : ''}>← Back</button>
          <span class="assessment-hint muted-note">${answered ? 'Response saved in this session.' : question.type === 'open-text' ? 'Write at least a sentence to continue.' : 'Choose an option to continue.'}</span>
          <button type="button" class="btn btn-primary" data-action="next" ${answered ? '' : 'disabled'}>${state.currentIndex === total - 1 ? 'Generate my profile' : 'Next →'}</button>
        </div>
      </div>
    </div>`;

  if (question.type === 'open-text') {
    const textarea = $('#assessment-textarea');
    if (textarea) {
      textarea.addEventListener('input', () => {
        state.answers[question.id] = textarea.value;
        updateAssessmentControls();
      });
    }
  }
}

function updateAssessmentControls() {
  const question = QUESTIONS[state.currentIndex];
  const answered = isAnswered(question, state.answers[question.id]);
  const nextBtn = $('[data-action="next"]');
  if (nextBtn) nextBtn.disabled = !answered;
  const hint = $('.assessment-hint');
  if (hint) hint.textContent = answered ? 'Response saved in this session.' : question.type === 'open-text' ? 'Write at least a sentence to continue.' : 'Choose an option to continue.';
  const dots = $$('.q-dot');
  dots.forEach((dot, index) => dot.classList.toggle('done', isAnswered(QUESTIONS[index], state.answers[QUESTIONS[index].id])));
}

function submitAssessment() {
  const unanswered = QUESTIONS.findIndex((q) => !isAnswered(q, state.answers[q.id]));
  if (unanswered >= 0) {
    state.currentIndex = unanswered;
    renderAssessment();
    showToast(`Please answer question ${unanswered + 1} before generating your profile.`, 'notice-warn');
    return;
  }
  const { report } = engine.completeAssessment(state.answers);
  state.selectedReportId = report.id;
  state.assessmentStarted = false;
  state.currentIndex = 0;
  state.answers = {};
  state.mobileAssessmentOpen = false;
  document.body.classList.remove('assessment-active');
  state.mobileTab = 'profile';
  goto('profile');
  showToast('Assessment complete — your competency profile and growth report are ready.');
}

function startAssessmentFresh() {
  state.answers = {};
  state.currentIndex = 0;
  state.assessmentStarted = true;
  renderAssessment();
}

/* ---------------- Competency Profile ---------------- */

function reportOptionsHtml() {
  return engine.reports
    .map(
      (report) =>
        `<option value="${esc(report.id)}">${esc(report.id)} · ${esc(formatDate(report.completedAt))} · ${report.overall.toFixed(1)}</option>`
    )
    .join('');
}

function syncReportSelects() {
  ['#profile-report-select', '#report-select'].forEach((selector) => {
    const select = $(selector);
    if (!select) return;
    select.innerHTML = reportOptionsHtml();
    select.value = state.selectedReportId;
  });
}

function renderProfile() {
  syncReportSelects();
  const report = engine.getReport(state.selectedReportId);
  const previous = engine.getPreviousReport(report.id);
  const comparison = compareReports(report, previous);

  const mobile = $('#profile-mobile-summary');
  if (mobile) {
    mobile.className = `mobile-decision mobile-only ${report.profileKey === 'high' ? 'high' : report.profileKey === 'growth' ? 'medium' : 'duplicate'}`;
    mobile.innerHTML = `
      <div class="mobile-decision-top">
        <div>
          <div class="mobile-decision-label">Overall index</div>
          <div class="mobile-decision-value">${report.overall.toFixed(1)} / 100</div>
        </div>
        <span class="pill pill-accent">${esc(report.profileLabel)}</span>
      </div>
      <div class="mobile-decision-meta">${esc(report.assessmentTitle)} · ${esc(formatDate(report.completedAt))}${comparison ? ` · ${comparison.overallDelta > 0 ? '+' : ''}${comparison.overallDelta} vs previous` : ''}</div>`;
  }

  const competencyRows = report.orderedScores
    .map((item) => {
      const delta = comparison?.deltas?.[item.key];
      const band = scoreBand(item.score);
      return `
        <div class="competency-row">
          <div class="competency-row-head">
            <div>
              <div class="competency-row-name">${esc(item.label)}</div>
              <div class="competency-row-desc">${esc(COMPETENCY_MAP[item.key]?.description || '')}</div>
            </div>
            <div class="competency-row-score">
              <strong>${item.score}</strong>
              ${comparison ? deltaChip(delta) : ''}
            </div>
          </div>
          <div class="confidence-bar"><div class="confidence-fill ${band}" style="width:${item.score}%"></div></div>
        </div>`;
    })
    .join('');

  const strengthsHtml = report.strengths
    .map(
      (item) => `
      <div class="strength-item">
        <span class="strength-mark">↗</span>
        <div>
          <div class="strength-name">${esc(item.label)} <span class="strength-score">${item.score}</span></div>
          <div class="strength-detail">${esc(COMPETENCY_MAP[item.key]?.description || '')}</div>
        </div>
      </div>`
    )
    .join('');

  const developmentHtml = report.developmentAreas
    .map(
      (item) => `
      <div class="strength-item growth">
        <span class="strength-mark">→</span>
        <div>
          <div class="strength-name">${esc(item.label)} <span class="strength-score">${item.score}</span></div>
          <div class="strength-detail">${esc(COMPETENCY_MAP[item.key]?.description || '')}</div>
        </div>
      </div>`
    )
    .join('');

  $('#profile-content').innerHTML = `
    <div class="profile-grid">
      <div class="panel radar-panel">
        <div class="panel-head">
          <div class="panel-title">Competency map</div>
          <span class="panel-sub">${esc(report.assessmentTitle)} · ${esc(formatDate(report.completedAt))}</span>
        </div>
        <div class="panel-body">
          <div class="profile-overall-row">
            ${overallRing(report.overall)}
            <div class="profile-overall-text">
              <span class="pill pill-accent">${esc(report.profileLabel)}</span>
              <div class="profile-overall-sub">${comparison ? `${comparison.overallDelta >= 0 ? '+' : ''}${comparison.overallDelta} vs previous assessment` : 'Baseline assessment snapshot'}</div>
              <div class="muted-note">${esc(report.id)} · ${esc(DEMO_USER.name)}</div>
            </div>
          </div>
          <div class="radar-wrap">${radarSvg(report.scores, previous?.scores)}</div>
          <div class="radar-legend centered"><span class="legend-current">Current</span>${previous ? '<span class="legend-previous">Previous</span>' : ''}</div>
        </div>
      </div>

      <div class="stack">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">Competency scores</div>
            <span class="panel-sub">0–100 scale</span>
          </div>
          <div class="panel-body competency-list">${competencyRows}</div>
        </div>

        <div class="profile-two-col">
          <div class="panel">
            <div class="panel-head"><div class="panel-title">Strengths</div><span class="panel-sub">${report.strengths.length}</span></div>
            <div class="panel-body">${strengthsHtml}</div>
          </div>
          <div class="panel">
            <div class="panel-head"><div class="panel-title">Development areas</div><span class="panel-sub">${report.developmentAreas.length}</span></div>
            <div class="panel-body">${developmentHtml}</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-body profile-actions-row">
            <button class="btn btn-primary" type="button" data-goto="report">View growth report →</button>
            <button class="btn" type="button" data-action="retake-assessment">Retake assessment</button>
            <span class="muted-note">Reports are immutable snapshots — older results keep their original scores.</span>
          </div>
        </div>
      </div>
    </div>`;

  bindGoto($('#tab-profile'));
  const retake = $('#tab-profile [data-action="retake-assessment"]');
  if (retake) retake.addEventListener('click', () => {
    startAssessmentFresh();
    goto('assessment');
  });
}

/* ---------------- Growth Report ---------------- */

function renderReport() {
  syncReportSelects();
  const report = engine.getReport(state.selectedReportId);
  const previous = engine.getPreviousReport(report.id);
  const comparison = compareReports(report, previous);

  const competencyBars = report.orderedScores
    .map(
      (item) => `
      <div class="report-competency-row">
        <span class="report-comp-name">${esc(item.label)}</span>
        <div class="confidence-bar"><div class="confidence-fill ${scoreBand(item.score)}" style="width:${item.score}%"></div></div>
        <span class="report-comp-score">${item.score}</span>
      </div>`
    )
    .join('');

  const recommendations = report.recommendations
    .map(
      (rec, index) => `
      <div class="recommendation-card">
        <div class="recommendation-head">
          <span class="recommendation-num">0${index + 1}</span>
          <span class="pill pill-accent">${esc(rec.competencyLabel)}</span>
          <span class="pill pill-neutral">${esc(rec.timeframe)}</span>
        </div>
        <h5>${esc(rec.title)}</h5>
        <p><strong>Why it matters:</strong> ${esc(rec.why)}</p>
        <p><strong>Action:</strong> ${esc(rec.action)}</p>
        <p class="recommendation-practice"><strong>Practice:</strong> ${esc(rec.practice)}</p>
      </div>`
    )
    .join('');

  const insights = report.insights
    .map(
      (insight) => `
      <div class="report-insight">
        <div class="report-insight-head">
          <span class="pill pill-neutral">${esc(COMPETENCY_MAP[insight.category]?.label || insight.category)}</span>
          ${statusPill(insight.status)}
        </div>
        <strong>${esc(insight.title)}</strong>
        <p>${esc(insight.summary)}</p>
        <p class="report-tip"><strong>Try this:</strong> ${esc(insight.tip)}</p>
        <span class="report-source">${esc(insight.source)}</span>
      </div>`
    )
    .join('');

  $('#report-document').innerHTML = `
    <div class="report-paper">
      <div class="report-top">
        <div class="report-brand"><span class="report-mark">◭</span> Prism Assessment</div>
        <div class="report-meta">Growth Report · ${esc(report.id)}<br>${esc(formatDate(report.completedAt))}</div>
      </div>
      <div class="report-title-row">
        <div>
          <div class="eyebrow">Personalized growth report</div>
          <h3>${esc(report.profileLabel)}</h3>
          <p class="report-subtitle">Prepared for ${esc(report.participant || DEMO_USER.name)} · ${esc(report.assessmentTitle)}${comparison ? ` · ${comparison.overallDelta >= 0 ? '+' : ''}${comparison.overallDelta} vs previous` : ''}</p>
        </div>
        ${overallRing(report.overall, 'small')}
      </div>

      <section class="report-section">
        <h4>Executive summary</h4>
        <p>${esc(report.summary)}</p>
        <p>${esc(report.coachNote)}</p>
      </section>

      <section class="report-section report-two-col">
        <div>
          <h4>Strengths</h4>
          <ul class="report-list strengths">${report.strengths.map((item) => `<li><strong>${esc(item.label)}</strong> — ${esc(item.score)}/100</li>`).join('')}</ul>
        </div>
        <div>
          <h4>Development areas</h4>
          <ul class="report-list growth">${report.developmentAreas.map((item) => `<li><strong>${esc(item.label)}</strong> — ${esc(item.score)}/100</li>`).join('')}</ul>
        </div>
      </section>

      <section class="report-section">
        <h4>Competency snapshot</h4>
        <div class="report-competency-list">${competencyBars}</div>
      </section>

      <section class="report-section">
        <h4>Recommended actions</h4>
        <div class="recommendation-list">${recommendations}</div>
      </section>

      <section class="report-section">
        <h4>Practices from the Collective Intelligence</h4>
        <div class="report-insight-list">${insights}</div>
      </section>

      <footer class="report-footer">
        <p><strong>About this report:</strong> This is an illustrative demo artifact generated from deterministic fixtures. AI-style analysis is simulated and does not represent a clinical, legal or psychometric assessment. Report ${esc(report.id)} is stored as an immutable snapshot.</p>
      </footer>
    </div>`;
}

/* ---------------- Collective Intelligence ---------------- */

function renderInsightNetwork() {
  const counts = Object.fromEntries(COMPETENCIES.map((c) => [c.key, INSIGHTS.filter((i) => i.category === c.key).length]));
  const cx = 210;
  const cy = 110;
  const radius = 78;
  const nodes = COMPETENCIES.map((competency, index) => {
    const angle = ((index * 60 - 90) * Math.PI) / 180;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    const count = counts[competency.key] || 0;
    return { competency, x, y, count, angle };
  });
  const edges = nodes
    .map((node) => `<line x1="${cx}" y1="${cy}" x2="${node.x.toFixed(1)}" y2="${node.y.toFixed(1)}" stroke="#D9D5C9" stroke-width="1"/>`)
    .join('');
  const nodeSvg = nodes
    .map((node) => {
      const r = 7 + node.count * 2;
      const lx = cx + (radius + 24) * Math.cos(node.angle);
      const ly = cy + (radius + 24) * Math.sin(node.angle);
      const cos = Math.cos(node.angle);
      const anchor = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
      const shortName = node.competency.short.split(' ')[0];
      return `<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="${r}" fill="${node.count >= 2 ? '#C5F05A' : '#EBE9DE'}" stroke="#20231F" stroke-width="1.2"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="${anchor}" font-family="IBM Plex Mono, monospace" font-size="8" fill="#51544A">${esc(shortName)} (${node.count})</text>`;
    })
    .join('');
  const svg = `<svg viewBox="0 0 420 220" role="img" aria-label="Collective intelligence network">
    ${edges}
    <circle cx="${cx}" cy="${cy}" r="30" fill="#20231F"/>
    <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10" fill="#C5F05A">CI / ${INSIGHTS.length}</text>
    <text x="${cx}" y="${cy + 11}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="7" fill="#F5F3EA">PRACTICES</text>
    ${nodeSvg}
  </svg>`;
  const map = $('#insight-network');
  if (map) map.innerHTML = svg;
}

function renderInsights() {
  const latest = engine.getLatestReport();
  const focusKeys = new Set(latest.developmentAreas.map((item) => item.key));
  const categories = [{ key: 'all', label: 'All practices' }, ...COMPETENCIES.map((c) => ({ key: c.key, label: c.label }))];

  $('#insight-filters').innerHTML = categories
    .map((category) => {
      const count = category.key === 'all' ? INSIGHTS.length : INSIGHTS.filter((item) => item.category === category.key).length;
      return `<button type="button" class="filter-chip ${state.insightCategory === category.key ? 'active' : ''}" data-category="${esc(category.key)}">${esc(category.label)} <span>${count}</span></button>`;
    })
    .join('');
  $$('#insight-filters .filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.insightCategory = btn.dataset.category;
      renderInsights();
    });
  });

  const search = $('#insight-search');
  if (document.activeElement !== search) search.value = state.insightSearch;
  const statusSelect = $('#insight-status');
  statusSelect.value = state.insightStatus;

  const q = state.insightSearch.trim().toLowerCase();
  const filtered = INSIGHTS.filter((item) => {
    if (state.insightCategory !== 'all' && item.category !== state.insightCategory) return false;
    if (state.insightStatus !== 'all' && item.status !== state.insightStatus) return false;
    if (!q) return true;
    return [item.title, item.summary, item.tip, item.source].some((value) => String(value || '').toLowerCase().includes(q));
  });

  $('#insights-count').textContent = `${filtered.length} of ${INSIGHTS.length} practices`;
  const totalEl = $('#observatory-total');
  if (totalEl) totalEl.textContent = String(INSIGHTS.length);
  const metaEl = $('#observatory-meta');
  if (metaEl) {
    const countStatus = (status) => INSIGHTS.filter((i) => i.status === status).length;
    metaEl.textContent = `${countStatus('approved')} approved · ${countStatus('reviewed')} reviewed · ${countStatus('pending')} pending moderation · ${COMPETENCIES.length} competency areas`;
  }
  renderInsightNetwork();
  $('#insights-grid').innerHTML = filtered.length
    ? filtered
        .map(
          (insight) => `
        <article class="insight-card ${focusKeys.has(insight.category) ? 'focus-match' : ''}">
          <div class="insight-card-head">
            <span class="pill pill-accent">${esc(COMPETENCY_MAP[insight.category]?.label || insight.category)}</span>
            ${statusPill(insight.status)}
          </div>
          ${focusKeys.has(insight.category) ? '<span class="focus-badge">Supports your focus area</span>' : ''}
          <h3>${esc(insight.title)}</h3>
          <p>${esc(insight.summary)}</p>
          <div class="insight-tip"><strong>Try this</strong><span>${esc(insight.tip)}</span></div>
          <div class="insight-card-foot"><span>${esc(insight.source)}</span><span class="mono">${esc(formatDate(insight.date))}</span></div>
        </article>`
        )
        .join('')
    : '<div class="panel"><div class="panel-body"><div class="empty-state">No practices match the current search and filters.</div></div></div>';
}


/* ---------------- Dedicated mobile application (<=767px) ---------------- */

function reportSelectOptionsHtml() {
  return engine.reports
    .map(
      (report) =>
        `<option value="${esc(report.id)}">${esc(report.id)} · ${esc(formatDate(report.completedAt))} · ${report.overall.toFixed(1)}</option>`
    )
    .join('');
}

function mobileScreenHead(kicker, title, desc = '') {
  return `<div class="m-screen-head">
    <div class="m-eyebrow">${esc(kicker)}</div>
    <h1 class="m-title">${esc(title)}</h1>
    ${desc ? `<p class="m-lead">${esc(desc)}</p>` : ''}
  </div>`;
}

function mobileCompetencyRow(item, delta = null) {
  const band = scoreBand(item.score);
  return `<div class="m-comp-row">
    <div class="m-comp-head">
      <div><span class="m-comp-name">${esc(item.label)}</span><span class="m-comp-desc">${esc(COMPETENCY_MAP[item.key]?.description || '')}</span></div>
      <div class="m-comp-score"><strong>${item.score}</strong>${delta != null ? deltaChip(delta) : ''}</div>
    </div>
    <div class="m-track"><div class="m-fill ${band}" style="width:${item.score}%"></div></div>
  </div>`;
}

function renderMobileDevelopment() {
  const el = $('#m-development');
  if (!el) return;
  const latest = engine.getLatestReport();
  const previous = engine.getPreviousReport(latest.id);
  const comparison = compareReports(latest, previous);
  const draft = answeredCount();
  el.innerHTML = `
    ${mobileScreenHead('Your capability overview', 'Your capability landscape.', 'Understand your strengths and choose one clear next step.')}
    <div class="m-card m-score-card">
      ${overallRing(latest.overall, 'compact')}
      <div class="m-score-copy">
        <span class="profile-label-pill">${esc(latest.profileLabel)}</span>
        <div class="m-score-meta">${esc(latest.assessmentTitle)} · ${esc(formatDate(latest.completedAt))}${comparison ? ` · ${comparison.overallDelta >= 0 ? '+' : ''}${comparison.overallDelta}` : ''}</div>
      </div>
    </div>
    <div class="m-primary-actions">
      <button class="m-btn m-btn-primary" type="button" data-m-go="assessment">${draft ? `Continue assessment (${draft}/${QUESTIONS.length})` : 'Start assessment →'}</button>
      <button class="m-btn" type="button" data-m-go="profile">View profile</button>
    </div>
    <div class="m-card">
      <div class="m-card-head"><span>Competency overview</span><span class="m-mono">0–100</span></div>
      <div class="m-comp-list">
        ${latest.orderedScores.map((item) => mobileCompetencyRow(item, comparison?.deltas?.[item.key])).join('')}
      </div>
    </div>
    <button class="m-card m-report-card" type="button" data-m-go="report">
      <span class="m-card-head"><span>Latest growth report</span><span class="m-link">Open →</span></span>
      <span class="m-report-title">${esc(latest.profileLabel)} · ${esc(latest.id)}</span>
      <span class="m-report-meta">${esc(formatDate(latest.completedAt))} · ${esc(latest.assessmentTitle)}</span>
      <span class="m-report-summary">${esc(latest.coachNote)}</span>
    </button>
    <div class="m-card">
      <div class="m-card-head"><span>Next assessment</span><span class="pill pill-available">Active</span></div>
      <div class="m-catalog-title">${esc(ASSESSMENT.title)}</div>
      <div class="m-mono">${QUESTIONS.length} questions · ${ASSESSMENT.minutes} min · ${COMPETENCIES.length} competencies</div>
      <p class="m-card-text">${esc(ASSESSMENT.description)}</p>
      <button class="m-btn m-btn-primary" type="button" data-m-go="assessment">${draft ? 'Continue assessment' : 'Start assessment'}</button>
    </div>`;
}

function renderMobileProfile() {
  const el = $('#m-profile');
  if (!el) return;
  const report = engine.getReport(state.selectedReportId);
  const previous = engine.getPreviousReport(report.id);
  const comparison = compareReports(report, previous);
  const segment = state.mobileProfileSegment || 'overview';

  let body = '';
  if (segment === 'overview') {
    body = `
      <div class="m-card">
        <div class="m-card-head"><span>Competencies</span><span class="m-mono">0–100</span></div>
        <div class="m-comp-list">
          ${report.orderedScores.map((item) => mobileCompetencyRow(item, comparison?.deltas?.[item.key])).join('')}
        </div>
      </div>
      <details class="m-card m-details">
        <summary>Competency radar map</summary>
        <div class="m-radar">${radarSvg(report.scores, previous?.scores)}</div>
        <div class="radar-legend centered"><span class="legend-current">Current</span>${previous ? '<span class="legend-previous">Previous</span>' : ''}</div>
      </details>`;
  } else if (segment === 'strengths') {
    body = `<div class="m-card"><div class="m-card-head"><span>Your strongest capabilities</span><span class="m-mono">${report.strengths.length}</span></div>
      ${report.strengths
        .map(
          (item) => `<div class="m-list-row"><div class="m-list-main"><strong>${esc(item.label)}</strong><span>${esc(COMPETENCY_MAP[item.key]?.description || '')}</span></div><span class="m-list-score">${item.score}</span></div>`
        )
        .join('')}</div>`;
  } else {
    body = `<div class="m-card"><div class="m-card-head"><span>Where to focus next</span><span class="m-mono">${report.developmentAreas.length}</span></div>
      ${report.developmentAreas
        .map(
          (item) => `<div class="m-list-row"><div class="m-list-main"><strong>${esc(item.label)}</strong><span>${esc(COMPETENCY_MAP[item.key]?.description || '')}</span></div><span class="m-list-score">${item.score}</span></div>`
        )
        .join('')}</div>
      <div class="m-card"><div class="m-card-head"><span>Suggested first action</span></div>
        <div class="m-catalog-title">${esc(report.recommendations[0]?.title || 'Keep practising')}</div>
        <p class="m-card-text">${esc(report.recommendations[0]?.action || '')}</p>
        <div class="m-mono">${esc(report.recommendations[0]?.timeframe || '')}</div>
      </div>`;
  }

  el.innerHTML = `
    ${mobileScreenHead('Competency profile', 'Your strengths, mapped.')}
    <label class="m-field-label" for="m-profile-report">Report</label>
    <select class="m-select" id="m-profile-report" data-m-report-select>${reportSelectOptionsHtml()}</select>
    <div class="m-card m-score-card">
      ${overallRing(report.overall, 'compact')}
      <div class="m-score-copy">
        <span class="profile-label-pill">${esc(report.profileLabel)}</span>
        <div class="m-score-meta">${esc(report.assessmentTitle)} · ${esc(formatDate(report.completedAt))}${comparison ? ` · ${comparison.overallDelta >= 0 ? '+' : ''}${comparison.overallDelta} vs previous` : ''}</div>
      </div>
    </div>
    <div class="m-segments" role="group" aria-label="Profile sections">
      ${[
        ['overview', 'Overview'],
        ['strengths', 'Strengths'],
        ['growth', 'Growth'],
      ]
        .map(([key, label]) => `<button type="button" class="${segment === key ? 'active' : ''}" aria-pressed="${segment === key}" data-m-profile-seg="${key}">${label}</button>`)
        .join('')}
    </div>
    ${body}
    <div class="m-actions-stack">
      <button class="m-btn m-btn-primary" type="button" data-m-go="report">Open growth report →</button>
      <button class="m-btn" type="button" data-m-action="retake-mobile">Retake assessment</button>
    </div>`;
  const sel = $('#m-profile-report');
  if (sel) sel.value = state.selectedReportId;
}

function mobileReportPaperHtml(report, previous, comparison) {
  const compRows = report.orderedScores
    .map(
      (item) => `<div class="report-competency-row"><span class="report-comp-name">${esc(item.label)}</span><div class="confidence-bar"><div class="confidence-fill ${scoreBand(item.score)}" style="width:${item.score}%"></div></div><span class="report-comp-score">${item.score}</span></div>`
    )
    .join('');
  return `<div class="report-paper mobile-report-paper">
    <div class="report-top">
      <div class="report-brand"><span class="report-mark">◭</span> Prism Assessment</div>
      <div class="report-meta">Growth Report · ${esc(report.id)}<br>${esc(formatDate(report.completedAt))}</div>
    </div>
    <div class="report-title-row">
      <div>
        <div class="eyebrow">Personalized growth report</div>
        <h3>${esc(report.profileLabel)}</h3>
        <p class="report-subtitle">${esc(report.participant || DEMO_USER.name)} · ${esc(report.assessmentTitle)}${comparison ? ` · ${comparison.overallDelta >= 0 ? '+' : ''}${comparison.overallDelta} vs previous` : ''}</p>
      </div>
      ${overallRing(report.overall, 'small')}
    </div>
    <section class="report-section">
      <h4>Executive summary</h4>
      <p>${esc(report.summary)}</p>
      <p>${esc(report.coachNote)}</p>
    </section>
    <section class="report-section report-two-col">
      <div><h4>Strengths</h4><ul class="report-list strengths">${report.strengths.map((item) => `<li><strong>${esc(item.label)}</strong> — ${esc(item.score)}/100</li>`).join('')}</ul></div>
      <div><h4>Development areas</h4><ul class="report-list growth">${report.developmentAreas.map((item) => `<li><strong>${esc(item.label)}</strong> — ${esc(item.score)}/100</li>`).join('')}</ul></div>
    </section>
    <section class="report-section"><h4>Competency snapshot</h4><div class="report-competency-list">${compRows}</div></section>
    <section class="report-section"><h4>Recommended actions</h4>
      <div class="recommendation-list">${report.recommendations
        .map(
          (rec, index) => `<div class="recommendation-card"><div class="recommendation-head"><span class="recommendation-num">0${index + 1}</span><span class="pill pill-accent">${esc(rec.competencyLabel)}</span><span class="pill pill-neutral">${esc(rec.timeframe)}</span></div><h5>${esc(rec.title)}</h5><p><strong>Why it matters:</strong> ${esc(rec.why)}</p><p><strong>Action:</strong> ${esc(rec.action)}</p><p class="recommendation-practice"><strong>Practice:</strong> ${esc(rec.practice)}</p></div>`
        )
        .join('')}</div>
    </section>
    <section class="report-section"><h4>Practices from the Collective Intelligence</h4>
      <div class="report-insight-list">${report.insights
        .map(
          (insight) => `<div class="report-insight"><div class="report-insight-head"><span class="pill pill-neutral">${esc(COMPETENCY_MAP[insight.category]?.label || insight.category)}</span>${statusPill(insight.status)}</div><strong>${esc(insight.title)}</strong><p>${esc(insight.summary)}</p><p class="report-tip"><strong>Try this:</strong> ${esc(insight.tip)}</p><span class="report-source">${esc(insight.source)}</span></div>`
        )
        .join('')}</div>
    </section>
    <footer class="report-footer"><p><strong>About this report:</strong> Illustrative demo artifact generated from deterministic fixtures; simulated analysis, not a clinical or psychometric assessment. Snapshot ${esc(report.id)} is immutable.</p></footer>
  </div>`;
}

function renderMobileReport() {
  const el = $('#m-report');
  if (!el) return;
  const report = engine.getReport(state.selectedReportId);
  const previous = engine.getPreviousReport(report.id);
  const comparison = compareReports(report, previous);
  el.innerHTML = `
    <div class="m-screen-head mobile-report-head">
      <div class="m-eyebrow">Growth report</div>
      <h1 class="m-title">Your growth report</h1>
    </div>
    <div class="m-report-tools">
      <label class="m-field-label" for="m-report-select">Report</label>
      <select class="m-select" id="m-report-select" data-m-report-select>${reportSelectOptionsHtml()}</select>
      <button class="m-btn m-btn-primary" type="button" data-m-print>Print / Save PDF</button>
    </div>
    ${mobileReportPaperHtml(report, previous, comparison)}`;
  const sel = $('#m-report-select');
  if (sel) sel.value = state.selectedReportId;
}

function renderMobileInsightCards() {
  const latest = engine.getLatestReport();
  const focusKeys = new Set(latest.developmentAreas.map((item) => item.key));
  const q = state.insightSearch.trim().toLowerCase();
  const filtered = INSIGHTS.filter((item) => {
    if (state.insightCategory !== 'all' && item.category !== state.insightCategory) return false;
    if (state.insightStatus !== 'all' && item.status !== state.insightStatus) return false;
    if (!q) return true;
    return [item.title, item.summary, item.tip, item.source].some((value) => String(value || '').toLowerCase().includes(q));
  });
  const count = $('#m-insights-count');
  if (count) count.textContent = `${filtered.length} of ${INSIGHTS.length} practices`;
  const grid = $('#m-insights-grid');
  if (!grid) return;
  grid.innerHTML = filtered.length
    ? filtered
        .map(
          (insight) => `<article class="m-insight-card ${focusKeys.has(insight.category) ? 'focus-match' : ''}">
          <div class="m-insight-top"><span class="pill pill-accent">${esc(COMPETENCY_MAP[insight.category]?.label || insight.category)}</span>${statusPill(insight.status)}</div>
          ${focusKeys.has(insight.category) ? '<span class="focus-badge">Supports your focus area</span>' : ''}
          <h3>${esc(insight.title)}</h3>
          <p>${esc(insight.summary)}</p>
          <div class="insight-tip"><strong>Try this</strong><span>${esc(insight.tip)}</span></div>
          <div class="insight-card-foot"><span>${esc(insight.source)}</span><span>${esc(formatDate(insight.date))}</span></div>
        </article>`
        )
        .join('')
    : '<div class="m-card"><div class="empty-state">No practices match the current search and filters.</div></div>';
}

function renderMobileInsights() {
  const el = $('#m-insights');
  if (!el) return;
  const categories = [{ key: 'all', label: 'All' }, ...COMPETENCIES.map((c) => ({ key: c.key, label: c.short }))];
  el.innerHTML = `
    ${mobileScreenHead('Collective intelligence', 'Shared practices.', 'Anonymized, moderated insights from participants.')}
    <div class="m-observatory">
      <div><strong>${INSIGHTS.length}</strong><span>practices from ${COMPETENCIES.length} competency areas</span></div>
      <div class="m-mono">${
        ['approved', 'reviewed', 'pending'].map((s) => `${INSIGHTS.filter((i) => i.status === s).length} ${STATUS_LABELS[s].toLowerCase()}`).join(' · ')
      }</div>
    </div>
    <div class="m-search-row">
      <input class="m-input" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Search practices…" value="${esc(state.insightSearch)}" data-m-insight-search aria-label="Search practices" />
      <select class="m-select" data-m-insight-status aria-label="Moderation state">
        <option value="all">All states</option>
        <option value="approved">Approved</option>
        <option value="reviewed">Reviewed</option>
        <option value="pending">Pending</option>
      </select>
    </div>
    <div class="m-chips" role="group" aria-label="Competency filter">
      ${categories
        .map((c) => `<button type="button" class="m-chip ${state.insightCategory === c.key ? 'active' : ''}" data-m-insight-chip="${esc(c.key)}">${esc(c.label)}</button>`)
        .join('')}
    </div>
    <div class="m-mono" id="m-insights-count"></div>
    <div class="m-insights-grid" id="m-insights-grid"></div>`;
  const statusSel = el.querySelector('[data-m-insight-status]');
  if (statusSel) statusSel.value = state.insightStatus;
  renderMobileInsightCards();
}

function renderMobile() {
  if (!isMobileApp()) return;
  const tab = state.mobileTab || 'development';
  $$('#mobile-content .mobile-screen').forEach((section) => {
    section.classList.toggle('active', section.id === `m-${tab}`);
  });
  const kicker = $('#mobile-screen-kicker');
  if (kicker) {
    kicker.textContent = {
      development: 'Human Capability Atlas',
      profile: 'Competency profile',
      report: 'Growth report',
      insights: 'Collective intelligence',
    }[tab] || 'Human Capability Atlas';
  }
  if (tab === 'development') renderMobileDevelopment();
  if (tab === 'profile') renderMobileProfile();
  if (tab === 'report') renderMobileReport();
  if (tab === 'insights') renderMobileInsights();
  $$('#mobile-dock .mobile-dock-btn').forEach((btn) => {
    const active = btn.dataset.mobileTab === tab;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  const content = $('#mobile-content');
  if (content) content.scrollTop = 0;
}

function openMobileAssessment() {
  state.mobileAssessmentOpen = true;
  document.body.classList.add('assessment-active');
  renderMobileAssessment();
}

function closeMobileAssessment() {
  state.mobileAssessmentOpen = false;
  document.body.classList.remove('assessment-active');
  renderMobile();
}

function startMobileAssessmentFresh() {
  state.answers = {};
  state.currentIndex = 0;
  state.assessmentStarted = true;
  state.mobileAssessmentOpen = true;
  document.body.classList.add('assessment-active');
  renderMobileAssessment();
}

function renderMobileAssessment() {
  const root = $('#mobile-assessment');
  if (!root) return;
  if (!state.mobileAssessmentOpen) {
    root.innerHTML = '';
    return;
  }

  if (!state.assessmentStarted) {
    const draft = answeredCount();
    root.innerHTML = `
      <div class="ma-header">
        <button class="ma-header-btn" type="button" data-m-a="close">← Back</button>
        <span class="ma-header-title">Assessment</span>
        <span class="ma-header-spacer"></span>
      </div>
      <div class="ma-content">
        <div class="ma-eyebrow">Development assessment</div>
        <h1 class="ma-title">Discover your capabilities.</h1>
        <p class="ma-lead">A structured reflection across six professional competencies.</p>
        <div class="ma-meta-grid">
          <div><strong>${QUESTIONS.length}</strong><span>Questions</span></div>
          <div><strong>${ASSESSMENT.minutes} min</strong><span>Estimated</span></div>
        </div>
        <div class="ma-explore">
          <div class="ma-label">What you’ll explore</div>
          <div class="ma-chips">
            ${COMPETENCIES.slice(0, 4).map((c) => `<span>${esc(c.short)}</span>`).join('')}
            <span>+2 more</span>
          </div>
        </div>
        <p class="ma-note">Your progress is saved in this browser session only. Illustrative assessment — not a clinical or psychometric instrument.</p>
        ${draft ? `<button class="ma-link-btn" type="button" data-m-a="restart">Start over</button>` : ''}
      </div>
      <div class="ma-footer ma-footer-single">
        <button class="ma-primary" type="button" data-m-a="${draft ? 'resume' : 'start'}">${draft ? `Continue assessment (${draft}/${QUESTIONS.length})` : 'Start assessment →'}</button>
      </div>`;
    return;
  }

  const question = QUESTIONS[state.currentIndex];
  const total = QUESTIONS.length;
  const currentAnswer = state.answers[question.id];
  const answered = isAnswered(question, currentAnswer);
  const progress = Math.round(((state.currentIndex + (answered ? 1 : 0)) / total) * 100);

  let inputHtml = '';
  if (question.type === 'multiple-choice' || question.type === 'situational') {
    inputHtml = `<div class="ma-options" role="group" aria-label="Answer options">
      ${question.options
        .map(
          (option, index) => `<button type="button" class="ma-option ${Number(currentAnswer) === index ? 'selected' : ''}" data-m-option="${index}" aria-pressed="${Number(currentAnswer) === index}">
            <span class="ma-option-letter">${String.fromCharCode(65 + index)}</span>
            <span>${esc(option.text)}</span>
          </button>`
        )
        .join('')}
    </div>`;
  } else if (question.type === 'rating-scale') {
    inputHtml = `<div class="ma-scale" role="group" aria-label="Rating scale">
      ${[1, 2, 3, 4, 5]
        .map(
          (value) => `<button type="button" class="ma-scale-btn ${Number(currentAnswer) === value ? 'selected' : ''}" data-m-scale="${value}" aria-pressed="${Number(currentAnswer) === value}">
            <span class="ma-scale-num">${value}</span>
            <span class="ma-scale-label">${esc(question.scaleLabels?.[value - 1] || value)}</span>
          </button>`
        )
        .join('')}
    </div>`;
  } else {
    inputHtml = `<textarea class="ma-textarea" id="ma-textarea" rows="6" maxlength="700" placeholder="${esc(question.placeholder || 'Write your response…')}" aria-label="Your response">${esc(currentAnswer || '')}</textarea>
      <div class="ma-textarea-tools">
        <button type="button" class="ma-link-btn" data-m-a="sample">Use sample response</button>
        <span class="ma-note">Suggested length: 2–4 sentences</span>
      </div>`;
  }

  root.innerHTML = `
    <div class="ma-header">
      <button class="ma-header-btn" type="button" data-m-a="exit">← Exit</button>
      <span class="ma-header-title">Question ${state.currentIndex + 1} of ${total}</span>
      <span class="ma-percent">${progress}%</span>
    </div>
    <div class="ma-content" id="ma-content">
      <div class="ma-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><div style="width:${progress}%"></div></div>
      <div class="ma-question-meta">
        <span class="pill pill-accent">${esc(COMPETENCY_MAP[question.competency]?.label || question.competency)}</span>
        <span class="pill pill-neutral">${esc(ASSESSMENT_TYPES[question.type])}</span>
      </div>
      ${question.scenario ? `<div class="ma-scenario"><span>Scenario</span><p>${esc(question.scenario)}</p></div>` : ''}
      <h1 class="ma-question">${esc(question.prompt)}</h1>
      ${inputHtml}
      <div class="ma-saved" id="ma-saved">${answered ? '✓ Response saved in this session' : question.type === 'open-text' ? 'Write at least a sentence to continue' : 'Choose an option to continue'}</div>
    </div>
    <div class="ma-footer">
      <button class="ma-secondary" type="button" data-m-a="back" ${state.currentIndex === 0 ? 'disabled' : ''}>Back</button>
      <button class="ma-primary" type="button" data-m-a="next" id="ma-next" ${answered ? '' : 'disabled'}>${state.currentIndex === total - 1 ? 'Generate my profile' : 'Next →'}</button>
    </div>`;

  const textarea = $('#ma-textarea');
  if (textarea) {
    textarea.addEventListener('input', () => {
      state.answers[question.id] = textarea.value;
      const ok = isAnswered(question, textarea.value);
      const next = $('#ma-next');
      if (next) next.disabled = !ok;
      const saved = $('#ma-saved');
      if (saved) saved.textContent = ok ? '✓ Response saved in this session' : 'Write at least a sentence to continue';
    });
  }
}

/* ---------------- Events & init ---------------- */

function resetDemo() {
  engine.reset();
  state.selectedReportId = engine.getLatestReport().id;
  state.assessmentStarted = false;
  state.currentIndex = 0;
  state.answers = {};
  state.insightCategory = 'all';
  state.insightStatus = 'all';
  state.insightSearch = '';
  state.mobileTab = 'development';
  state.mobileProfileSegment = 'overview';
  state.mobileAssessmentOpen = false;
  document.body.classList.remove('assessment-active');
  const search = $('#insight-search');
  if (search) search.value = '';
  goto('development');
  renderSideAssessments();
  showToast('Demo reset — sample reports and assessment state restored.');
}

function renderAll() {
  renderSideAssessments();
  if (isMobileApp()) {
    if (state.mobileAssessmentOpen) renderMobileAssessment();
    else renderMobile();
    return;
  }
  renderDesktopTab(state.tab);
}

function bindEvents() {
  $$('#main-nav .nav-btn, #mobile-menu [data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => goto(btn.dataset.tab));
  });
  const menuBtn = $('#btn-mobile-menu');
  if (menuBtn) {
    menuBtn.addEventListener('click', () => {
      const menu = $('#mobile-menu');
      const isHidden = menu.classList.contains('hidden');
      menu.classList.toggle('hidden', !isHidden);
      menuBtn.setAttribute('aria-expanded', String(isHidden));
      menuBtn.innerHTML = isHidden ? 'Close <span aria-hidden="true">×</span>' : 'Menu <span aria-hidden="true">+</span>';
    });
  }
  const closeBtn = $('#btn-mobile-menu-close');
  if (closeBtn) closeBtn.addEventListener('click', closeMobileMenu);

  const mobileReset = $('#btn-mobile-reset');
  if (mobileReset) mobileReset.addEventListener('click', resetDemo);

  $('#mobile-app').addEventListener('click', (event) => {
    const target = event.target.closest('button, [data-m-insight-chip]');
    if (!target) return;
    const dockTab = target.closest('[data-mobile-tab]');
    if (dockTab) {
      const tab = dockTab.dataset.mobileTab;
      if (tab === 'assessment') openMobileAssessment();
      else {
        state.mobileTab = tab;
        state.tab = tab;
        renderMobile();
      }
      return;
    }
    const go = target.closest('[data-m-go]');
    if (go) {
      const dest = go.dataset.mGo;
      if (dest === 'assessment') openMobileAssessment();
      else {
        state.mobileTab = dest;
        state.tab = dest;
        renderMobile();
      }
      return;
    }
    const seg = target.closest('[data-m-profile-seg]');
    if (seg) {
      state.mobileProfileSegment = seg.dataset.mProfileSeg;
      renderMobileProfile();
      return;
    }
    const chip = target.closest('[data-m-insight-chip]');
    if (chip) {
      state.insightCategory = chip.dataset.mInsightChip;
      renderMobileInsights();
      return;
    }
    if (target.closest('[data-m-print]')) {
      document.body.classList.add('mobile-print');
      window.print();
      document.body.classList.remove('mobile-print');
      return;
    }
    if (target.closest('[data-m-action="retake-mobile"]')) {
      startMobileAssessmentFresh();
      return;
    }
  });

  $('#mobile-app').addEventListener('change', (event) => {
    const target = event.target;
    if (target.matches('[data-m-report-select]')) {
      state.selectedReportId = target.value;
      renderMobile();
      return;
    }
    if (target.matches('[data-m-insight-status]')) {
      state.insightStatus = target.value;
      renderMobileInsightCards();
    }
  });

  $('#mobile-app').addEventListener('input', (event) => {
    const target = event.target;
    if (target.matches('[data-m-insight-search]')) {
      state.insightSearch = target.value;
      renderMobileInsightCards();
    }
  });

  $('#mobile-assessment').addEventListener('click', (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.mOption != null) {
      state.answers[QUESTIONS[state.currentIndex].id] = Number(target.dataset.mOption);
      renderMobileAssessment();
      return;
    }
    if (target.dataset.mScale != null) {
      state.answers[QUESTIONS[state.currentIndex].id] = Number(target.dataset.mScale);
      renderMobileAssessment();
      return;
    }
    const action = target.dataset.mA;
    if (action === 'close' || action === 'exit') {
      closeMobileAssessment();
      return;
    }
    if (action === 'start' || action === 'resume') {
      state.assessmentStarted = true;
      renderMobileAssessment();
      return;
    }
    if (action === 'restart') {
      startMobileAssessmentFresh();
      return;
    }
    if (action === 'sample') {
      const question = QUESTIONS[state.currentIndex];
      state.answers[question.id] = question.sampleAnswer || '';
      renderMobileAssessment();
      return;
    }
    if (action === 'back') {
      if (state.currentIndex > 0) state.currentIndex -= 1;
      renderMobileAssessment();
      return;
    }
    if (action === 'next') {
      const question = QUESTIONS[state.currentIndex];
      if (!isAnswered(question, state.answers[question.id])) return;
      if (state.currentIndex === QUESTIONS.length - 1) submitAssessment();
      else {
        state.currentIndex += 1;
        renderMobileAssessment();
      }
    }
  });

  window.addEventListener('resize', () => {
    const nowMobile = isMobileApp();
    // Ignore height-only changes (mobile virtual keyboard open/close) and
    // in-mode resizes so focused inputs are never destroyed while typing.
    if (nowMobile === lastMobileLayout) return;
    lastMobileLayout = nowMobile;
    if (nowMobile) {
      if (state.mobileAssessmentOpen) renderMobileAssessment();
      else renderMobile();
    } else {
      state.mobileAssessmentOpen = false;
      document.body.classList.remove('assessment-active');
      renderDesktopTab(state.assessmentStarted ? 'assessment' : state.tab);
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMobileMenu();
  });
  bindGoto(document);
  $('#btn-reset').addEventListener('click', resetDemo);

  $('#profile-report-select').addEventListener('change', (event) => {
    state.selectedReportId = event.target.value;
    renderProfile();
  });
  $('#report-select').addEventListener('change', (event) => {
    state.selectedReportId = event.target.value;
    renderReport();
  });
  $('#btn-print-report').addEventListener('click', () => window.print());

  $('#insight-search').addEventListener('input', (event) => {
    state.insightSearch = event.target.value;
    renderInsights();
  });
  $('#insight-status').addEventListener('change', (event) => {
    state.insightStatus = event.target.value;
    renderInsights();
  });

  $('#assessment-content').addEventListener('click', (event) => {
    const target = event.target.closest('[data-action], [data-option], [data-scale]');
    if (!target) return;
    const action = target.dataset.action || (target.dataset.option != null ? 'option' : target.dataset.scale != null ? 'scale' : '');
    const question = QUESTIONS[state.currentIndex];

    if (action === 'start' || action === 'resume') {
      state.assessmentStarted = true;
      renderAssessment();
      return;
    }
    if (action === 'restart') {
      startAssessmentFresh();
      return;
    }
    if (action === 'option') {
      state.answers[question.id] = Number(target.dataset.option);
      renderAssessment();
      return;
    }
    if (action === 'scale') {
      state.answers[question.id] = Number(target.dataset.scale);
      renderAssessment();
      return;
    }
    if (action === 'sample') {
      state.answers[question.id] = question.sampleAnswer || '';
      renderAssessment();
      return;
    }
    if (action === 'back') {
      if (state.currentIndex > 0) state.currentIndex -= 1;
      renderAssessment();
      return;
    }
    if (action === 'next') {
      if (!isAnswered(question, state.answers[question.id])) return;
      if (state.currentIndex === QUESTIONS.length - 1) submitAssessment();
      else {
        state.currentIndex += 1;
        renderAssessment();
      }
      return;
    }
    if (action === 'dot') {
      const index = Number(target.dataset.index);
      if (Number.isInteger(index) && index >= 0 && index < QUESTIONS.length) {
        state.currentIndex = index;
        renderAssessment();
      }
    }
  });

  window.addEventListener('beforeprint', () => {
    document.body.classList.add('printing-report');
  });
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-report');
    document.body.classList.remove('mobile-print');
  });
}

function init() {
  bindEvents();
  renderSideAssessments();
  goto('development');
}

init();
