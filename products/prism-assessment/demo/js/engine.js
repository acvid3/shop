import {
  COMPETENCIES,
  QUESTIONS,
  PROFILE_FIXTURES,
  RECOMMENDATION_LIBRARY,
  INSIGHTS,
  SEED_REPORTS,
  ASSESSMENT_ID,
  ASSESSMENTS,
} from './data.js';

const COMPETENCY_MAP = Object.fromEntries(COMPETENCIES.map((c) => [c.key, c]));

export function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function scoreOpenText(text) {
  const value = String(text || '').trim();
  if (!value) return 15;
  let score = 28;
  if (value.length >= 35) score += 12;
  if (value.length >= 80) score += 14;
  if (value.length >= 140) score += 10;
  if (value.length >= 220) score += 6;
  const keywords = ['team', 'listen', 'feedback', 'change', 'plan', 'learn', 'learned', 'understand', 'asked', 'support', 'step', 'adapt', 'reflect', 'communicate', 'clarify', 'adjust', 'review'];
  const lower = value.toLowerCase();
  const hits = keywords.filter((word) => lower.includes(word)).length;
  score += Math.min(30, hits * 5);
  return Math.max(0, Math.min(96, Math.round(score)));
}

export function normalizeAnswer(question, value) {
  if (value == null || value === '') return 0;
  if (question.type === 'multiple-choice' || question.type === 'situational') {
    const option = question.options?.[Number(value)];
    return option ? Number(option.score) : 0;
  }
  if (question.type === 'rating-scale') {
    const n = Math.max(1, Math.min(5, Number(value) || 1));
    return Math.round(((n - 1) / 4) * 100);
  }
  if (question.type === 'open-text') return scoreOpenText(value);
  return 0;
}

export function isAnswered(question, value) {
  if (value == null) return false;
  if (question.type === 'open-text') return String(value).trim().length >= 10;
  if (question.type === 'rating-scale') return Number(value) >= 1 && Number(value) <= 5;
  return Number.isInteger(Number(value)) && Number(value) >= 0;
}

export function scoreAssessment(answers, questions = QUESTIONS, assessmentId = ASSESSMENT_ID) {
  const assessment = ASSESSMENTS.find((a) => a.id === assessmentId) || ASSESSMENTS[0];
  const sectionTotals = {};
  const sectionWeights = {};
  for (const competency of assessment.competencies) {
    sectionTotals[competency] = 0;
    sectionWeights[competency] = 0;
  }
  for (const question of questions) {
    const raw = normalizeAnswer(question, answers[question.id]);
    const weight = Number(question.weight) || 1;
    sectionTotals[question.competency] = (sectionTotals[question.competency] || 0) + raw * weight;
    sectionWeights[question.competency] = (sectionWeights[question.competency] || 0) + weight;
  }
  const scores = {};
  for (const competency of assessment.competencies) {
    const weight = sectionWeights[competency] || 1;
    scores[competency] = Math.round(sectionTotals[competency] / weight);
  }
  let weightedSum = 0;
  let totalWeight = 0;
  for (const section of assessment.sections) {
    const score = scores[section.key] ?? 0;
    const weight = Number(section.weight) || 1;
    weightedSum += score * weight;
    totalWeight += weight;
  }
  const overall = totalWeight ? Number((weightedSum / totalWeight).toFixed(1)) : 0;
  return { scores, overall };
}

export function deriveReport(report) {
  const scores = report.scores || {};
  const ordered = COMPETENCIES.map((competency) => ({
    key: competency.key,
    label: competency.label,
    score: Number(scores[competency.key] ?? 0),
  }));
  const descending = [...ordered].sort((a, b) => b.score - a.score);
  const ascending = [...ordered].sort((a, b) => a.score - b.score);
  let strengths = descending.filter((item) => item.score >= 78).slice(0, 3);
  if (strengths.length < 2) strengths = descending.slice(0, 2);
  let developmentAreas = ascending.filter((item) => item.score < 80).slice(0, 3);
  if (developmentAreas.length < 2) developmentAreas = ascending.slice(0, 2);

  const profileKey = report.overall >= 84 ? 'high' : report.overall >= 72 ? 'balanced' : 'growth';
  const fixture = PROFILE_FIXTURES[profileKey];
  const summary = `${fixture.summary} Strongest signals: ${strengths
    .map((item) => `${item.label} (${item.score})`)
    .join(', ')}. Highest-leverage focus: ${developmentAreas
    .map((item) => `${item.label} (${item.score})`)
    .join(', ')}.`;

  const recommendations = developmentAreas.slice(0, 3).map((item) => {
    const rec = RECOMMENDATION_LIBRARY[item.key] || RECOMMENDATION_LIBRARY.communication;
    return { competency: item.key, competencyLabel: COMPETENCY_MAP[item.key]?.label || item.label, ...rec };
  });

  const focusKeys = new Set(developmentAreas.map((item) => item.key));
  const preferredInsights = INSIGHTS.filter((item) => focusKeys.has(item.category) && item.status !== 'pending');
  const fallbackInsights = INSIGHTS.filter((item) => item.status === 'approved');
  const insights = [];
  for (const item of [...preferredInsights, ...fallbackInsights]) {
    if (insights.length >= 2) break;
    if (!insights.some((existing) => existing.id === item.id)) insights.push(item);
  }

  return {
    ...report,
    profileKey,
    profileLabel: fixture.label,
    coachNote: fixture.coachNote,
    summary,
    orderedScores: ordered,
    strengths,
    developmentAreas,
    recommendations,
    insights,
  };
}

export function compareReports(current, previous) {
  if (!current || !previous) return null;
  const overallDelta = Number((current.overall - previous.overall).toFixed(1));
  const deltas = {};
  for (const competency of COMPETENCIES) {
    deltas[competency.key] = Number(((current.scores?.[competency.key] ?? 0) - (previous.scores?.[competency.key] ?? 0)).toFixed(1));
  }
  return { overallDelta, deltas, previousId: previous.id, previousDate: previous.completedAt };
}

export function scoreBand(score) {
  if (score >= 80) return 'strength';
  if (score >= 70) return 'steady';
  return 'focus';
}

export class PrismEngine {
  constructor() {
    this.assessment = ASSESSMENTS.find((item) => item.id === ASSESSMENT_ID);
    this.reports = SEED_REPORTS.map((report) => deriveReport(structuredClone(report)));
    this._reportCounter = 2100;
    this.stats = { assessmentsCompleted: 0, insightsReused: 0 };
  }

  getLatestReport() {
    return this.reports[0];
  }

  getPreviousReport(reportId) {
    const index = this.reports.findIndex((report) => report.id === reportId);
    if (index < 0) return null;
    return this.reports[index + 1] || null;
  }

  getReport(id) {
    return this.reports.find((report) => report.id === id) || this.reports[0];
  }

  completeAssessment(answers) {
    const { scores, overall } = scoreAssessment(answers, QUESTIONS, ASSESSMENT_ID);
    const previous = this.reports[0] || null;
    const report = {
      id: `RPT-${this._reportCounter++}`,
      assessmentId: ASSESSMENT_ID,
      assessmentTitle: this.assessment.title,
      completedAt: new Date().toISOString(),
      participant: 'Demo Participant',
      scores,
      overall,
      answers: structuredClone(answers),
      seeded: false,
    };
    const enriched = deriveReport(report);
    this.reports.unshift(enriched);
    this.stats.assessmentsCompleted += 1;
    this.stats.insightsReused += enriched.insights.length;
    return { report: enriched, comparison: compareReports(enriched, previous) };
  }

  reset() {
    this.reports = SEED_REPORTS.map((report) => deriveReport(structuredClone(report)));
    this._reportCounter = 2100;
    this.stats = { assessmentsCompleted: 0, insightsReused: 0 };
  }
}
