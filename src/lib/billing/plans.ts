export const PRO_CURRENCY = 'inr';
export const PRICES = {
  month: { label: 'Monthly', rupees: 399, suffix: '/ month' },
  year: { label: 'Annual', rupees: 3990, suffix: '/ year' },
} as const;

export type BillingInterval = keyof typeof PRICES;

export const CREATOR_MONTHLY_RUPEES = 799;
export const ANNUAL_SAVINGS = PRICES.month.rupees * 12 - PRICES.year.rupees;
export const formatINR = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
}).format;

export const FREE_FEATURES = [
  'RAW and JPEG editing with curves, masks, and scopes',
  'Local photo library, albums, and comparison views',
  'Full-resolution and batch export',
  'Photo utilities, starter presets, and the core Academy',
  'Compose layered editor: layers, masks, adjustment layers, filters, healing, type, and PSD files',
];

export const PRO_FEATURES = [
  'Smart Grade: adaptive local correction and intent-based looks',
  'Style memory: grading suggestions learned from your own edits',
  'High-detail subject, sky, and background detection (free users get the standard version)',
  'Content-aware fill, the Remove brush, and background removal',
  'Sky replacement, depth blur, skin smoothing, denoise, and super zoom',
  'Delivery profiles and saved export recipes',
  'Numbered contact sheets for up to 36 edits',
  'Three downloadable grades for Studio',
  'Three advanced grading labs with worked examples',
];

export const CREATOR_FEATURES = [
  'Preset storefront and creator analytics',
  'Client proofing and collaboration',
  'Expanded cloud project storage',
];

export const PLAN_COMPARISON = [
  { feature: 'Smart Grade color correction', free: '—', pro: 'Adaptive local analysis and intent looks', creator: 'All Pro tools' },
  { feature: 'Local Library, RAW editor, curves, and masks', free: 'Included', pro: 'Included', creator: 'Included in the planned tier' },
  { feature: 'Compose layered editor and PSD files', free: 'Included', pro: 'Included', creator: 'Included in the planned tier' },
  { feature: 'Grade suggestions', free: 'Scene-aware suggestions with reasons', pro: 'Plus style memory from your own edits', creator: 'All Pro tools' },
  { feature: 'Automatic selections and masks', free: 'Select subject, sky, skin, focus area, object selection, and remove background', pro: 'High-detail versions with finer edges', creator: 'All Pro tools' },
  { feature: 'Content-aware tools', free: 'Spot healing up to 160 px', pro: 'Content-aware fill, Remove brush, and background removal', creator: 'All Pro tools' },
  { feature: 'Smart filters', free: '—', pro: 'Sky replacement, depth blur, skin smoothing, denoise, and super zoom', creator: 'All Pro tools' },
  { feature: 'Full-resolution and batch export', free: 'Manual controls', pro: 'Delivery profiles and saved recipes', creator: 'All Pro export tools' },
  { feature: 'Numbered contact sheets', free: '—', pro: 'Up to 36 edits per sheet', creator: 'All Pro export tools' },
  { feature: 'Resize, exposure, palette, and XMP tools', free: 'Included', pro: 'Included', creator: 'Included in the planned tier' },
  { feature: 'Presets', free: 'Starter and custom presets', pro: 'Starter presets + three downloadable grades', creator: 'Pro presets + planned storefront' },
  { feature: 'Academy and practice', free: 'Core units and scored challenges', pro: 'Core Academy + three advanced labs', creator: 'All Pro learning tools' },
  { feature: 'Storefront analytics, proofing, and collaboration', free: '—', pro: '—', creator: 'Planned' },
  { feature: 'Cloud project storage', free: 'Local projects', pro: 'Local projects', creator: 'Planned' },
] as const;
