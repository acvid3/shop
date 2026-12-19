// Synthetic document generator. No external images, fonts, or network calls.
// Every document is clearly marked as a sample and contains no personal data.

function escXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function makeDocumentSvg(doc) {
  const raw = doc || {};
  const docNumber = escXml(raw.docNumber ?? 'DOC-2048');
  const client = escXml(raw.client ?? 'Northwind Logistics');
  const technician = escXml(raw.technician ?? 'A. Sample');
  const workOrder = escXml(raw.workOrder ?? 'WO-7731');
  const date = escXml(raw.date ?? '2026-12-18');
  const amount = escXml(raw.amount ?? '$1,240.00');
  const variant = raw.variant ?? 'valid';
  const seed = raw.seed ?? 0;

  const missingSignature = variant === 'missing-signature';
  const poorQuality = variant === 'poor-quality';
  const hasStamp = variant !== 'poor-quality' || seed % 2 === 0;
  const clipId = `clip-${seed}`;
  const noiseId = `noise-${seed}`;
  const blurId = `blur-${seed}`;
  const paperId = `paper-${seed}`;

  const signaturePath = (() => {
    if (missingSignature) return '';
    const jitter = (seed % 7) * 2;
    return `<path d="M ${118 + jitter} 432
      C ${140 + jitter} 400, ${152 + jitter} 456, ${170 + jitter} 426
      S ${196 + jitter} 398, ${210 + jitter} 432
      S ${232 + jitter} 456, ${246 + jitter} 424
      c 8 -18 18 -20 26 -14
      c 10 8 16 22 30 8
      c 10 -10 18 -28 34 -16"
      fill="none" stroke="#1c2a4a" stroke-width="3.2" stroke-linecap="round"/>`;
  })();

  const stamp = !hasStamp
    ? ''
    : `<g transform="translate(628 404) rotate(-9)" opacity="${poorQuality ? 0.55 : 0.88}">
        <circle r="54" fill="none" stroke="#0F8C7C" stroke-width="4"/>
        <circle r="43" fill="none" stroke="#0F8C7C" stroke-width="1.6" stroke-dasharray="4 3"/>
        <text y="-8" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" fill="#0F8C7C" letter-spacing="2">VERIFIED</text>
        <text y="8" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9" font-weight="700" fill="#0F8C7C" letter-spacing="1.5">SAMPLE STAMP</text>
        <text y="24" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9" fill="#0F8C7C">${docNumber}</text>
      </g>`;

  const rows = [
    ['Site inspection &amp; safety checklist', '1', '$420.00'],
    ['Preventive maintenance labor', '4', '$640.00'],
    ['Parts &amp; consumables', '—', '$180.00'],
  ]
    .map(([item, qty, total], i) => {
      const y = 228 + i * 32;
      const sepY = y + 12;
      return `
      <text x="58" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="12.5" fill="#24324e">${item}</text>
      <text x="486" y="${y}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="12.5" fill="#24324e">${qty}</text>
      <text x="726" y="${y}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="12.5" fill="#24324e">${total}</text>
      ${i < 2 ? `<line x1="56" y1="${sepY}" x2="744" y2="${sepY}" stroke="#e2e8f0" stroke-width="1"/>` : ''}`;
    })
    .join('');

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560" width="800" height="560" role="img" aria-label="Synthetic sample document ${docNumber}">
  <defs>
    <linearGradient id="${paperId}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#f2f5fb"/>
    </linearGradient>
    <filter id="${blurId}" x="-5%" y="-5%" width="110%" height="110%">
      <feGaussianBlur stdDeviation="2.1"/>
    </filter>
    <filter id="${noiseId}">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" result="n"/>
      <feColorMatrix in="n" type="saturate" values="0"/>
      <feComponentTransfer>
        <feFuncA type="table" tableValues="0 0.16"/>
      </feComponentTransfer>
    </filter>
    <clipPath id="${clipId}"><rect width="800" height="560" rx="14"/></clipPath>
  </defs>
  <rect width="800" height="560" rx="14" fill="url(#${paperId})"/>
  <g clip-path="url(#${clipId})" ${poorQuality ? `filter="url(#${blurId})" transform="rotate(-1.2 400 280)"` : ''}>
    <rect x="0" y="0" width="800" height="86" fill="#061B1C"/>
    <rect x="0" y="86" width="800" height="4" fill="#00D6B5"/>
    <text x="44" y="42" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#ffffff" letter-spacing="0.4">FIELD SERVICE COMPLETION FORM</text>
    <text x="44" y="66" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#8FC7C0" letter-spacing="1.4">SYNTHETIC SAMPLE · DOCUMENT VERIFICATION DEMO</text>
    <text x="756" y="50" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#35F0CF">${docNumber}</text>

    <g font-family="Arial, Helvetica, sans-serif">
      <text x="44" y="128" font-size="10" fill="#7a879e" letter-spacing="1.2">CLIENT</text>
      <text x="44" y="148" font-size="15" font-weight="700" fill="#17233c">${client}</text>
      <text x="288" y="128" font-size="10" fill="#7a879e" letter-spacing="1.2">TECHNICIAN</text>
      <text x="288" y="148" font-size="15" font-weight="700" fill="#17233c">${technician}</text>
      <text x="492" y="128" font-size="10" fill="#7a879e" letter-spacing="1.2">WORK ORDER</text>
      <text x="492" y="148" font-size="15" font-weight="700" fill="#17233c">${workOrder}</text>
      <text x="660" y="128" font-size="10" fill="#7a879e" letter-spacing="1.2">SERVICE DATE</text>
      <text x="660" y="148" font-size="15" font-weight="700" fill="#17233c">${date}</text>
    </g>

    <rect x="44" y="174" width="712" height="152" rx="8" fill="#ffffff" stroke="#d8deea"/>
    <rect x="44" y="174" width="712" height="34" rx="8" fill="#eef2f9"/>
    <text x="58" y="196" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" fill="#5b6a84" letter-spacing="1.2">DESCRIPTION</text>
    <text x="486" y="196" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" fill="#5b6a84" letter-spacing="1.2">QTY</text>
    <text x="726" y="196" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" fill="#5b6a84" letter-spacing="1.2">AMOUNT</text>
    ${rows}
    <text x="742" y="344" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="700" fill="#17233c">TOTAL  ${amount}</text>

    <g font-family="Arial, Helvetica, sans-serif">
      <text x="44" y="374" font-size="10" fill="#7a879e" letter-spacing="1.2">SERVICE SUMMARY</text>
      <text x="44" y="392" font-size="12.5" fill="#33415c">All scheduled maintenance tasks completed. Safety inspection passed.</text>
      <text x="44" y="409" font-size="12.5" fill="#33415c">Client representative confirmed work completion on site.</text>
    </g>

    <line x1="44" y1="450" x2="340" y2="450" stroke="#7a879e" stroke-width="1.2"/>
    <text x="44" y="468" font-family="Arial, Helvetica, sans-serif" font-size="10" fill="#7a879e" letter-spacing="1.2">AUTHORIZED SIGNATURE</text>
    ${signaturePath}
    <text x="44" y="500" font-family="Arial, Helvetica, sans-serif" font-size="10" fill="#9aa6ba">Signed copy required for approval</text>

    <line x1="44" y1="528" x2="756" y2="528" stroke="#d8deea"/>
    <text x="44" y="546" font-family="Arial, Helvetica, sans-serif" font-size="9.5" fill="#8b97ab" letter-spacing="0.6">SYNTHETIC SAMPLE DOCUMENT · GENERATED FOR PIPELINE DEMONSTRATION · NO REAL PERSONAL DATA</text>
    ${stamp}
  </g>
  ${
    poorQuality
      ? `<rect width="800" height="560" rx="14" fill="#64748b" opacity="0.1"/>
         <rect width="800" height="560" rx="14" filter="url(#${noiseId})" opacity="0.85"/>
         <g font-family="Arial, Helvetica, sans-serif">
           <rect x="596" y="20" width="172" height="28" rx="14" fill="#7c2d12" opacity="0.92"/>
           <text x="682" y="38" text-anchor="middle" font-size="11" font-weight="700" fill="#fed7aa" letter-spacing="0.8">LOW QUALITY SAMPLE</text>
         </g>`
      : ''
  }
</svg>`.trim();

  return svg;
}

export function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Rasterize a synthetic SVG into PNG data for the optional LIVE AI mode.
export async function svgToPngDataUrl(svg, width = 800, height = 560) {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Could not render synthetic document'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected file'));
    reader.readAsDataURL(file);
  });
}
