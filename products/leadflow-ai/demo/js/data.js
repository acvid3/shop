// Deterministic demo fixtures and rules for LeadFlow AI. No external APIs.

export const DEFAULT_RULES = {
  size: { enterprise: 30, midMarket: 24, small: 12, unknown: 0 },
  industry: { ideal: 30, good: 20, poor: 6 },
  title: { decisionMaker: 25, manager: 16, employee: 8 },
  emailVerified: 15,
  thresholds: { high: 70, medium: 45 },
  routing: {
    high: {
      key: 'high',
      label: 'Account Executive',
      channels: ['Slack #sales-ae', 'HubSpot task'],
    },
    medium: {
      key: 'medium',
      label: 'Inbound Pool',
      channels: ['HubSpot task queue'],
    },
    low: {
      key: 'low',
      label: 'Nurture',
      channels: ['HubSpot nurture list'],
    },
  },
};

export const FREE_EMAIL_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'mail.com',
  'aol.com',
  'gmx.com',
];

export const SPAM_KEYWORDS = [
  'guaranteed returns',
  '10x returns',
  'buy followers',
  'cheap loan offer',
  'crypto bonus',
  'seo services package',
  'click here to claim',
];

const BUSINESS_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export const SIZE_LABELS = {
  enterprise: 'Enterprise',
  midMarket: 'Mid-market',
  small: 'Small',
  unknown: 'Unknown',
};

export const INDUSTRY_FIT_LABELS = {
  ideal: 'Ideal fit',
  good: 'Good fit',
  poor: 'Poor fit',
};

export const TITLE_LABELS = {
  decisionMaker: 'Decision maker',
  manager: 'Manager',
  employee: 'Individual contributor',
};

export const SCENARIO_CATALOG = [
  {
    key: 'qualified',
    title: 'Qualified enterprise lead',
    description: 'Enterprise SaaS CEO with a verified business email.',
    leadId: 'LEAD-1042',
  },
  {
    key: 'free-email',
    title: 'Personal email filtered',
    description: 'Gmail address blocked before enrichment.',
    leadId: 'LEAD-1043',
  },
  {
    key: 'medium',
    title: 'Medium-fit lead',
    description: 'Small company, good industry fit → inbound pool.',
    leadId: 'LEAD-1044',
  },
  {
    key: 'duplicate',
    title: 'Duplicate submission',
    description: 'Existing contact matched by normalized email.',
    leadId: 'LEAD-1045',
  },
  {
    key: 'timeout',
    title: 'Provider timeout + retry',
    description: 'Enrichment timeout recovered without re-upload.',
    leadId: 'LEAD-1046',
  },
  {
    key: 'low-fit',
    title: 'Low-fit lead',
    description: 'Poor fit and unverified email → nurture.',
    leadId: 'LEAD-1047',
  },
];

const rawLeads = [
  {
    id: 'LEAD-1036',
    name: 'Priya Nair',
    email: 'priya.nair@meridian-health.com',
    company: 'Meridian Health Systems',
    domain: 'meridian-health.com',
    jobTitle: 'Head of Operations',
    titleLevel: 'decisionMaker',
    companySize: 'enterprise',
    employees: 1200,
    industry: 'Healthcare',
    industryFit: 'ideal',
    location: 'Boston, US',
    website: 'meridian-health.com',
    source: 'Contact form',
    message: 'We need to standardize intake across 12 clinics and route qualified requests to our ops team.',
    submittedAt: '2026-12-19T01:18:00.000Z',
    emailStatus: 'verified',
    historical: true,
  },
  {
    id: 'LEAD-1037',
    name: 'Lucas Meyer',
    email: 'lucas.meyer@greenline-pack.com',
    company: 'Greenline Packaging',
    domain: 'greenline-pack.com',
    jobTitle: 'Procurement Coordinator',
    titleLevel: 'employee',
    companySize: 'midMarket',
    employees: 140,
    industry: 'Manufacturing',
    industryFit: 'good',
    location: 'Chicago, US',
    website: 'greenline-pack.com',
    source: 'Newsletter',
    message: 'Looking for a better way to prioritize inbound supplier requests.',
    submittedAt: '2026-12-19T01:32:00.000Z',
    emailStatus: 'verified',
    historical: true,
  },
  {
    id: 'LEAD-1038',
    name: 'Olivia Chen',
    email: 'olivia@runway-studio.co',
    company: 'Runway Studio',
    domain: 'runway-studio.co',
    jobTitle: 'Founder',
    titleLevel: 'decisionMaker',
    companySize: 'small',
    employees: 18,
    industry: 'Creative Services',
    industryFit: 'good',
    location: 'London, UK',
    website: 'runway-studio.co',
    source: 'Demo request',
    message: 'Interested in automating lead qualification for our design studio.',
    submittedAt: '2026-12-19T01:44:00.000Z',
    emailStatus: 'verified',
    historical: true,
  },
  {
    id: 'LEAD-1039',
    name: 'Marcus Reed',
    email: 'marcus.reed@brightpath-learning.org',
    company: 'BrightPath Learning',
    domain: 'brightpath-learning.org',
    jobTitle: 'Data Entry Specialist',
    titleLevel: 'employee',
    companySize: 'small',
    employees: 8,
    industry: 'Education',
    industryFit: 'poor',
    location: 'Toronto, CA',
    website: 'brightpath-learning.org',
    source: 'Contact form',
    message: 'Can your tool export form submissions to a spreadsheet?',
    submittedAt: '2026-12-19T01:55:00.000Z',
    emailStatus: 'unverified',
    historical: true,
  },
  {
    id: 'LEAD-1040',
    name: 'Crypto Promo',
    email: 'crypto-deals@mail-promo.top',
    company: 'Global Crypto Deals',
    domain: 'mail-promo.top',
    jobTitle: 'Marketing',
    titleLevel: 'employee',
    companySize: 'unknown',
    employees: 0,
    industry: 'Finance',
    industryFit: 'poor',
    location: 'Unknown',
    website: 'mail-promo.top',
    source: 'Contact form',
    message: 'Guaranteed returns with our crypto bonus — click here to claim your 10x returns package now!',
    submittedAt: '2026-12-19T02:02:00.000Z',
    emailStatus: 'unverified',
    isSpam: true,
    historical: true,
  },
  {
    id: 'LEAD-1042',
    name: 'Sarah Mitchell',
    email: 'sarah.mitchell@northwind-cloud.com',
    company: 'Northwind Cloud',
    domain: 'northwind-cloud.com',
    jobTitle: 'CEO',
    titleLevel: 'decisionMaker',
    companySize: 'enterprise',
    employees: 850,
    industry: 'Cloud Infrastructure',
    industryFit: 'ideal',
    location: 'Austin, US',
    website: 'northwind-cloud.com',
    source: 'Demo request',
    message: 'We are evaluating automation for inbound demo requests and want qualified leads routed to our enterprise AEs.',
    submittedAt: '2026-12-19T02:10:00.000Z',
    emailStatus: 'verified',
    scenarioKey: 'qualified',
  },
  {
    id: 'LEAD-1043',
    name: 'Alex Morgan',
    email: 'alex.morgan@gmail.com',
    company: 'Independent',
    domain: 'gmail.com',
    jobTitle: 'Freelance Designer',
    titleLevel: 'employee',
    companySize: 'small',
    employees: 1,
    industry: 'Creative Services',
    industryFit: 'poor',
    location: 'Remote',
    website: '',
    source: 'Newsletter',
    message: 'I downloaded a template and wanted to see how the demo works.',
    submittedAt: '2026-12-19T02:12:00.000Z',
    emailStatus: 'unverified',
    scenarioKey: 'free-email',
  },
  {
    id: 'LEAD-1044',
    name: 'Emily Brooks',
    email: 'emily.brooks@brightline.studio',
    company: 'Brightline Studio',
    domain: 'brightline.studio',
    jobTitle: 'Marketing Manager',
    titleLevel: 'manager',
    companySize: 'small',
    employees: 35,
    industry: 'Retail & E-commerce',
    industryFit: 'good',
    location: 'Denver, US',
    website: 'brightline.studio',
    source: 'Contact form',
    message: 'We get 40–60 inbound inquiries a month and want a simple scoring and routing layer.',
    submittedAt: '2026-12-19T02:14:00.000Z',
    emailStatus: 'verified',
    scenarioKey: 'medium',
  },
  {
    id: 'LEAD-1045',
    name: 'Sarah Mitchell',
    email: 'sarah.mitchell@northwind-cloud.com',
    company: 'Northwind Cloud',
    domain: 'northwind-cloud.com',
    jobTitle: 'CEO',
    titleLevel: 'decisionMaker',
    companySize: 'enterprise',
    employees: 850,
    industry: 'Cloud Infrastructure',
    industryFit: 'ideal',
    location: 'Austin, US',
    website: 'northwind-cloud.com',
    source: 'Demo request',
    message: 'Follow-up: same request submitted twice after our form reset.',
    submittedAt: '2026-12-19T02:16:00.000Z',
    emailStatus: 'verified',
    scenarioKey: 'duplicate',
  },
  {
    id: 'LEAD-1046',
    name: 'James Carter',
    email: 'james.carter@harborline-logistics.com',
    company: 'Harborline Logistics',
    domain: 'harborline-logistics.com',
    jobTitle: 'Operations Manager',
    titleLevel: 'manager',
    companySize: 'midMarket',
    employees: 320,
    industry: 'Logistics & Supply Chain',
    industryFit: 'ideal',
    location: 'Seattle, US',
    website: 'harborline-logistics.com',
    source: 'Demo request',
    message: 'Need lead routing for three regional sales teams and clean HubSpot records.',
    submittedAt: '2026-12-19T02:18:00.000Z',
    emailStatus: 'verified',
    scenarioKey: 'timeout',
  },
  {
    id: 'LEAD-1047',
    name: 'David Wilson',
    email: 'david.wilson@campus-labs.edu',
    company: 'Campus Labs',
    domain: 'campus-labs.edu',
    jobTitle: 'Research Assistant',
    titleLevel: 'employee',
    companySize: 'small',
    employees: 2,
    industry: 'Education',
    industryFit: 'poor',
    location: 'Ann Arbor, US',
    website: 'campus-labs.edu',
    source: 'Newsletter',
    message: 'I am researching CRM tools for a university project.',
    submittedAt: '2026-12-19T02:20:00.000Z',
    emailStatus: 'unverified',
    scenarioKey: 'low-fit',
  },
];

export const LEADS = rawLeads;

export const SCENARIOS = SCENARIO_CATALOG.map((scenario) => ({
  ...scenario,
  ...LEADS.find((lead) => lead.id === scenario.leadId),
}));

export const HISTORICAL_METRICS = {
  processed: 128,
  qualified: 46,
  avgScore: 71,
  filtered: 17,
  duplicatesBlocked: 9,
  retriesRecovered: 5,
  crmSynced: 83,
};

export const ARCHITECTURE_STEPS = [
  {
    title: 'Form intake',
    detail: 'Webhook receives website submissions from forms or landing pages.',
  },
  {
    title: 'Validate & clean',
    detail: 'Email syntax, free-domain filter, spam signals and required fields.',
  },
  {
    title: 'Enrichment',
    detail: 'Company size, industry and location; business email verification.',
  },
  {
    title: 'Deduplication',
    detail: 'Normalize email and match existing CRM contacts before sync.',
  },
  {
    title: 'Explainable scoring',
    detail: 'Company size, industry fit, job title and email quality points.',
  },
  {
    title: 'Routing',
    detail: 'High → Account Executive, Medium → Inbound Pool, Low → Nurture.',
  },
  {
    title: 'CRM sync',
    detail: 'Create or update HubSpot contact and company without duplicates.',
  },
];

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function emailDomain(email) {
  const normalized = normalizeEmail(email);
  const at = normalized.lastIndexOf('@');
  return at >= 0 ? normalized.slice(at + 1) : '';
}

export function isBusinessEmailSyntax(email) {
  const normalized = normalizeEmail(email);
  return BUSINESS_EMAIL_RE.test(normalized) && !FREE_EMAIL_DOMAINS.includes(emailDomain(normalized));
}
