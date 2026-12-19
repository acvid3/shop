// Deterministic demo fixtures. All data is synthetic.

export const DECISION_LABELS = {
  approved: 'Approved',
  rejected: 'Rejected',
  manual_review: 'Manual review',
  processing: 'Processing',
  failed: 'Failed',
};

export function evaluateRules(checks) {
  const reasonCodes = [];
  const quality = checks?.quality?.status;
  const signature = checks?.signature?.status;
  const stamp = checks?.stamp?.status;

  if (quality === 'poor' || quality === 'uncertain') reasonCodes.push('LOW_IMAGE_QUALITY');
  if (signature === 'missing') reasonCodes.push('SIGNATURE_MISSING');
  if (stamp === 'missing') reasonCodes.push('STAMP_MISSING');
  if (signature === 'uncertain') reasonCodes.push('SIGNATURE_UNCERTAIN');
  if (stamp === 'uncertain') reasonCodes.push('STAMP_UNCERTAIN');

  let decision = 'approved';
  if (quality === 'poor' || quality === 'uncertain') {
    decision = 'manual_review';
  } else if (signature === 'missing' || stamp === 'missing') {
    decision = 'rejected';
  } else if (signature === 'uncertain' || stamp === 'uncertain') {
    decision = 'manual_review';
  }

  const confidences = [checks?.signature?.confidence, checks?.stamp?.confidence, checks?.quality?.confidence]
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const minConfidence = confidences.length ? Math.min(...confidences) : 0;
  if (decision === 'approved' && minConfidence < 0.75) {
    decision = 'manual_review';
    reasonCodes.push('LOW_CONFIDENCE');
  }

  return { decision, reasonCodes };
}

const CHECK_TEMPLATES = {
  valid: {
    signature: { status: 'present', confidence: 0.96, evidence: 'Visible handwritten signature on the authorized line.' },
    stamp: { status: 'present', confidence: 0.91, evidence: 'Circular verification stamp detected near the total.' },
    quality: { status: 'pass', confidence: 0.98, evidence: 'Text is sharp and sufficiently readable.' },
  },
  'missing-signature': {
    signature: { status: 'missing', confidence: 0.97, evidence: 'No signature detected on the authorized signature line.' },
    stamp: { status: 'present', confidence: 0.88, evidence: 'Circular verification stamp detected near the total.' },
    quality: { status: 'pass', confidence: 0.96, evidence: 'Text is sharp and sufficiently readable.' },
  },
  'poor-quality': {
    signature: { status: 'uncertain', confidence: 0.41, evidence: 'Handwritten mark partially visible but heavily blurred.' },
    stamp: { status: 'uncertain', confidence: 0.38, evidence: 'Circular outline suggested, stamp text is unreadable.' },
    quality: { status: 'poor', confidence: 0.94, evidence: 'Image is blurred, low-contrast and skewed.' },
  },
  'stamp-missing': {
    signature: { status: 'present', confidence: 0.94, evidence: 'Visible handwritten signature on the authorized line.' },
    stamp: { status: 'missing', confidence: 0.95, evidence: 'No circular stamp or seal detected on the document.' },
    quality: { status: 'pass', confidence: 0.97, evidence: 'Text is sharp and sufficiently readable.' },
  },
};

function ocrTextFor(doc, variant) {
  if (variant === 'poor-quality') {
    return [
      'FIELD SERVICE C[unreadable]PLETION FORM',
      `DOCUMENT NO: ${doc.docNumber}`,
      `CLIENT: ${doc.client.slice(0, 14)}[unreadable]`,
      `TECHNICIAN: ${doc.technician}`,
      `WORK ORDER: ${doc.workOrder}`,
      'TOTAL: $1,[unreadable].00',
      'AUTHORIZED SIGNATURE: [illegible]',
    ].join('\n');
  }
  return [
    'FIELD SERVICE COMPLETION FORM',
    `DOCUMENT NO: ${doc.docNumber}`,
    `CLIENT: ${doc.client}`,
    `TECHNICIAN: ${doc.technician}`,
    `WORK ORDER: ${doc.workOrder}`,
    `SERVICE DATE: ${doc.date}`,
    `TOTAL: ${doc.amount}`,
    'SERVICE SUMMARY: All scheduled maintenance tasks completed.',
    'Safety inspection passed. Client representative confirmed completion.',
    'AUTHORIZED SIGNATURE: present',
  ].join('\n');
}

function fieldsFor(doc) {
  return {
    document_number: doc.docNumber,
    document_type: 'Field Service Completion Form',
    client: doc.client,
    technician: doc.technician,
    work_order: doc.workOrder,
    service_date: doc.date,
    total: doc.amount,
  };
}

function makeStages(scenario, checks, decision, reasonCodes) {
  const sigLabel = checks.signature.status === 'present' ? 'present' : checks.signature.status;
  const stampLabel = checks.stamp.status === 'present' ? 'present' : checks.stamp.status;
  const qualityLabel = checks.quality.status === 'pass' ? 'pass' : checks.quality.status;
  const decisionText = DECISION_LABELS[decision];
  const reasonsText = reasonCodes.length ? ` · ${reasonCodes.join(', ')}` : '';

  return [
    {
      key: 'received',
      label: 'Webhook received',
      detail: `Telegram update ${scenario.telegram.updateId} from ${scenario.telegram.group}`,
      logType: 'webhook_received',
      message: `Update ${scenario.telegram.updateId} received · chat ${scenario.telegram.chatId}`,
      ms: 180,
    },
    {
      key: 'dedup',
      label: 'Event deduplication',
      detail: `Event ${scenario.telegram.eventId} is new — job ${scenario.jobId} created`,
      logType: 'dedup_passed',
      message: `Event ID ${scenario.telegram.eventId} not seen before · job ${scenario.jobId} created`,
      ms: 140,
    },
    {
      key: 'state',
      label: 'Job state machine',
      detail: 'CREATED → WAITING_FOR_DOCUMENT → PROCESSING',
      logType: 'state_transition',
      message: 'Job accepted · transition CREATED → WAITING_FOR_DOCUMENT → PROCESSING',
      ms: 160,
    },
    {
      key: 'extract',
      label: 'Extract document fields',
      detail: 'MIME type, size and document number validated',
      logType: 'fields_extracted',
      message: `Document ${scenario.doc.docNumber} validated · image/png · 412 KB`,
      ms: 210,
    },
    {
      key: 'ocr',
      label: 'OCR extraction',
      detail: `${(scenario.ocrText.match(/\n/g) || []).length + 1} lines of text extracted`,
      logType: 'ocr_completed',
      message: `OCR completed · document ${scenario.doc.docNumber} · text extracted`,
      ms: 420,
    },
    {
      key: 'vision',
      label: 'Vision AI verification',
      detail: `signature: ${sigLabel} · stamp: ${stampLabel} · quality: ${qualityLabel}`,
      logType: 'vision_completed',
      message: `Signature ${checks.signature.status} (${checks.signature.confidence.toFixed(2)}) · stamp ${checks.stamp.status} (${checks.stamp.confidence.toFixed(2)}) · quality ${checks.quality.status} (${checks.quality.confidence.toFixed(2)})`,
      ms: 760,
    },
    {
      key: 'rules',
      label: 'Rules engine',
      detail: 'Required checks and confidence thresholds evaluated',
      logType: 'rules_evaluated',
      message: `Rules evaluated → ${decision}${reasonsText}`,
      ms: 190,
    },
    {
      key: 'decision',
      label: 'Final decision',
      detail: `${decisionText}${reasonsText}`,
      logType: 'decision_made',
      message: `DECISION: ${decision.toUpperCase()}${reasonCodes.length ? ' · ' + reasonCodes.join(', ') : ''}`,
      ms: 170,
    },
    {
      key: 'store',
      label: 'Structured result stored',
      detail: 'Verification result saved · JSON event log updated',
      logType: 'result_stored',
      message: `Structured result saved for ${scenario.jobId} · JSON event log appended`,
      ms: 130,
    },
  ];
}

function makeJob({ jobId, key, doc, email, group, chatId, user, updateId, eventId, timestamp, durationMs, seed }) {
  const checks = structuredClone(CHECK_TEMPLATES[key]);
  const { decision, reasonCodes } = evaluateRules(checks);
  const ocrText = ocrTextFor(doc, key);
  const fields = fieldsFor(doc);
  const scenarioLike = { jobId, doc, ocrText, telegram: { updateId, eventId, group, chatId, user } };
  const stages = makeStages(scenarioLike, checks, decision, reasonCodes);
  return {
    jobId,
    key,
    doc,
    variant: key,
    email,
    group,
    chatId,
    user,
    updateId,
    eventId,
    timestamp,
    durationMs,
    seed,
    checks,
    ocrText,
    fields,
    decision,
    reasonCodes,
    stages,
    retries: 0,
    duplicateBlocked: false,
  };
}

const DOCS = {
  valid: {
    docNumber: 'DOC-2048',
    client: 'Northwind Logistics',
    technician: 'A. Sample',
    workOrder: 'WO-7731',
    date: '2026-12-18',
    amount: '$1,240.00',
    variant: 'valid',
  },
  'missing-signature': {
    docNumber: 'DOC-2049',
    client: 'Cedar Retail Park',
    technician: 'M. Demo',
    workOrder: 'WO-7734',
    date: '2026-12-18',
    amount: '$860.00',
    variant: 'missing-signature',
  },
  'poor-quality': {
    docNumber: 'DOC-2050',
    client: 'Summit Cold Storage',
    technician: 'K. Sample',
    workOrder: 'WO-7738',
    date: '2026-12-18',
    amount: '$1,510.00',
    variant: 'poor-quality',
  },
  'stamp-missing': {
    docNumber: 'DOC-2051',
    client: 'Harborline Freight',
    technician: 'R. Demo',
    workOrder: 'WO-7741',
    date: '2026-12-18',
    amount: '$990.00',
    variant: 'valid',
  },
};

const SCENARIO_META = [
  {
    key: 'valid',
    title: 'Valid document',
    description: 'Complete, readable form with signature and stamp.',
    expected: 'approved',
    jobId: 'JOB-1042',
    email: 'demo-tech@example.test',
    group: 'Field Ops — Group A',
    chatId: '-1002183045',
    user: '@demo_tech_04',
    updateId: '871245901',
    eventId: 'evt_9f2a7c41',
    timestamp: '2026-12-19T01:42:18.000Z',
    durationMs: 2360,
    seed: 6,
  },
  {
    key: 'missing-signature',
    title: 'Missing signature',
    description: 'Form has no signature on the authorized line.',
    expected: 'rejected',
    jobId: 'JOB-1043',
    email: 'field-ops@example.test',
    group: 'Field Ops — Group A',
    chatId: '-1002183045',
    user: '@demo_tech_07',
    updateId: '871245917',
    eventId: 'evt_4b18de02',
    timestamp: '2026-12-19T01:44:05.000Z',
    durationMs: 2180,
    seed: 7,
  },
  {
    key: 'poor-quality',
    title: 'Poor image quality',
    description: 'Blurred, low-contrast photo — needs human review.',
    expected: 'manual_review',
    jobId: 'JOB-1044',
    email: 'field-ops-b@example.test',
    group: 'Field Ops — Group B',
    chatId: '-1002183077',
    user: '@demo_tech_11',
    updateId: '871245933',
    eventId: 'evt_c70a1f55',
    timestamp: '2026-12-19T01:45:31.000Z',
    durationMs: 2620,
    seed: 8,
  },
];

export const SCENARIOS = SCENARIO_META.map((item) => ({
  ...item,
  ...makeJob({ ...item, doc: DOCS[item.key] }),
}));

const HISTORY_SPECS = [
  {
    jobId: 'JOB-1037',
    key: 'valid',
    doc: { ...DOCS.valid, docNumber: 'DOC-2039', client: 'Harborline Freight', amount: '$980.00', seed: 1 },
    email: 'ops-a@example.test',
    group: 'Field Ops — Group A',
    chatId: '-1002183045',
    user: '@field_ops_12',
    updateId: '871244110',
    eventId: 'evt_11a0b3c4',
    timestamp: '2026-12-19T00:58:12.000Z',
    durationMs: 2290,
    seed: 1,
  },
  {
    jobId: 'JOB-1038',
    key: 'missing-signature',
    doc: { ...DOCS['missing-signature'], docNumber: 'DOC-2040', client: 'Cedar Retail Park', amount: '$740.00', seed: 2 },
    email: 'ops-b@example.test',
    group: 'Field Ops — Group B',
    chatId: '-1002183077',
    user: '@demo_tech_07',
    updateId: '871244283',
    eventId: 'evt_72e9d1aa',
    timestamp: '2026-12-19T01:04:41.000Z',
    durationMs: 2090,
    seed: 2,
  },
  {
    jobId: 'JOB-1039',
    key: 'valid',
    doc: { ...DOCS.valid, docNumber: 'DOC-2041', client: 'Atlas Facility Co', amount: '$1,120.00', seed: 3 },
    email: 'ops-c@example.test',
    group: 'Field Ops — Group C',
    chatId: '-1002183109',
    user: '@field_ops_03',
    updateId: '871244421',
    eventId: 'evt_a3c66f98',
    timestamp: '2026-12-19T01:11:09.000Z',
    durationMs: 2440,
    seed: 3,
  },
  {
    jobId: 'JOB-1040',
    key: 'poor-quality',
    doc: { ...DOCS['poor-quality'], docNumber: 'DOC-2042', client: 'Summit Cold Storage', amount: '$1,305.00', seed: 4 },
    email: 'ops-a@example.test',
    group: 'Field Ops — Group A',
    chatId: '-1002183045',
    user: '@demo_tech_11',
    updateId: '871244598',
    eventId: 'evt_58bd401e',
    timestamp: '2026-12-19T01:18:44.000Z',
    durationMs: 2710,
    seed: 4,
  },
  {
    jobId: 'JOB-1041',
    key: 'valid',
    doc: { ...DOCS.valid, docNumber: 'DOC-2043', client: 'Metro Utility Works', amount: '$1,460.00', seed: 5 },
    email: 'ops-c@example.test',
    group: 'Field Ops — Group C',
    chatId: '-1002183109',
    user: '@field_ops_08',
    updateId: '871244742',
    eventId: 'evt_e0f21176',
    timestamp: '2026-12-19T01:27:26.000Z',
    durationMs: 2310,
    seed: 5,
  },
  {
    jobId: 'JOB-1035',
    key: 'stamp-missing',
    doc: { ...DOCS['stamp-missing'], docNumber: 'DOC-2037', client: 'Harborline Freight', amount: '$660.00', seed: 9 },
    email: 'ops-b@example.test',
    group: 'Field Ops — Group B',
    chatId: '-1002183077',
    user: '@field_ops_12',
    updateId: '871243902',
    eventId: 'evt_0c5a912d',
    timestamp: '2026-12-18T23:46:18.000Z',
    durationMs: 2120,
    seed: 9,
  },
  {
    jobId: 'JOB-1036',
    key: 'valid',
    doc: { ...DOCS.valid, docNumber: 'DOC-2038', client: 'Atlas Facility Co', amount: '$1,050.00', seed: 10 },
    email: 'ops-a@example.test',
    group: 'Field Ops — Group A',
    chatId: '-1002183045',
    user: '@field_ops_03',
    updateId: '871243998',
    eventId: 'evt_d8c14b30',
    timestamp: '2026-12-18T23:52:04.000Z',
    durationMs: 2250,
    seed: 10,
  },
];

export const HISTORY_JOBS = HISTORY_SPECS.map((spec) => makeJob(spec));

export const HISTORICAL_METRICS = {
  processed: 128,
  approved: 94,
  rejected: 18,
  manualReview: 16,
  avgSeconds: 2.4,
  duplicatesBlocked: 7,
  retriesRecovered: 4,
};

export const ARCHITECTURE_STEPS = [
  {
    title: 'Telegram groups',
    detail: 'Multi-group webhook updates, per-chat isolation',
    icon: 'tg',
  },
  { title: 'Webhook receiver', detail: 'Validate update, extract chat + file metadata', icon: 'hook' },
  { title: 'Event deduplication', detail: 'Update ID uniqueness — retries never create duplicate jobs', icon: 'dedup' },
  { title: 'Job state machine', detail: 'Explicit transitions, retries and manual-review fallback', icon: 'state' },
  { title: 'OCR + Vision AI', detail: 'Text extraction + signature, stamp and quality checks', icon: 'ai' },
  { title: 'Rules engine', detail: 'Thresholds and required checks produce the final decision', icon: 'rules' },
  { title: 'Decision', detail: 'Approved · Rejected · Manual review', icon: 'check' },
];
