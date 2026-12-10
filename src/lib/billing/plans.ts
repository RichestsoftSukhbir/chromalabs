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

/**
 * The one list of AI tools and their plan. Pricing text, the homepage and the in-app
 * Pro gates must agree with it (see tests/unit/plans.test.ts). `gate` is the
 * requirePro key that enforces a Pro tool.
 */
export const AI_TOOLS = [
  { name: 'AI remove background', text: 'Clean cutouts of people, pets and products, hair included. Old-background color is cleaned out of the edges.', tier: 'Free', href: '/compose' },
  { name: 'AI object select', text: 'Hover and the object under the cursor lights up. Click to select it, Shift-click to add more.', tier: 'Free', href: '/compose' },
  { name: 'AI remove', text: 'Brush over a person, sign or cable and it is replaced with matching scenery.', tier: 'Pro', gate: 'remove', href: '/compose' },
  { name: 'AI backgrounds', text: 'Put a cutout on a studio sweep, gradient or blurred original with a soft ground shadow.', tier: 'Free', href: '/compose' },
  { name: 'AI lens blur', text: 'Estimates depth across the frame and blurs like a fast lens, sharp at the distance you pick.', tier: 'Pro', gate: 'depthBlur', href: '/compose' },
  { name: 'AI relight', text: 'Reads the shape of the scene and lights it from a new direction, warm or cool.', tier: 'Pro', gate: 'aiRelight', href: '/compose' },
  { name: 'AI fog', text: 'Haze that thickens with distance, the way real atmosphere does.', tier: 'Pro', gate: 'aiFog', href: '/compose' },
  { name: 'AI crop to subject', text: 'Finds the subject and crops around it with room to breathe.', tier: 'Free', href: '/compose' },
  { name: 'AI masks in Develop', text: 'Subject, background, foreground and distance masks for local RAW adjustments.', tier: 'Free', href: '/editor' },
  { name: 'Smart Grade', text: 'Reads exposure, color cast and contrast, then suggests a grade and explains each change.', tier: 'Pro', href: '/editor' },
] as const;

const aiNames = (tier: 'Free' | 'Pro') => AI_TOOLS.filter((t) => t.tier === tier && t.name !== 'Smart Grade').map((t) => t.name.replace(/^AI /, ''));
const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];

export const FREE_FEATURES = [
  'RAW and JPEG editing with curves, masks, and scopes',
  `On-device AI: ${list(aiNames('Free'))}`,
  'Local photo library, albums, and comparison views',
  'Full-resolution and batch export',
  'Compose layered editor: layers, masks, smart objects, adjustment layers, filters, healing, type, PSD and project files',
  'Photo utilities, starter presets, and the core Academy',
];

export const PRO_FEATURES = [
  `Pro AI: ${list(aiNames('Pro'))}`,
  'Smart Grade: adaptive local correction and intent-based looks',
  'Style memory: grading suggestions learned from your own edits',
  'Content-aware fill, sky replacement, skin smoothing, denoise, and super zoom',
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
  { feature: 'AI selections and cutouts', free: 'AI object select, AI select subject, foreground and background, AI remove background with clean edges', pro: 'Included', creator: 'All Pro tools' },
  { feature: 'AI backgrounds and crop', free: 'Studio, gradient and blurred backdrops with shadow, AI crop to subject', pro: 'Included', creator: 'All Pro tools' },
  { feature: 'AI remove and content-aware tools', free: 'Spot healing up to 160 px', pro: 'AI remove brush and selection, content-aware fill', creator: 'All Pro tools' },
  { feature: 'AI depth effects and smart filters', free: '—', pro: 'AI lens blur, AI fog, AI relight, sky replacement, skin smoothing, denoise, and super zoom', creator: 'All Pro tools' },
  { feature: 'Full-resolution and batch export', free: 'Manual controls', pro: 'Delivery profiles and saved recipes', creator: 'All Pro export tools' },
  { feature: 'Numbered contact sheets', free: '—', pro: 'Up to 36 edits per sheet', creator: 'All Pro export tools' },
  { feature: 'Resize, exposure, palette, and XMP tools', free: 'Included', pro: 'Included', creator: 'Included in the planned tier' },
  { feature: 'Presets', free: 'Starter and custom presets', pro: 'Starter presets + three downloadable grades', creator: 'Pro presets + planned storefront' },
  { feature: 'Academy and practice', free: 'Core units and scored challenges', pro: 'Core Academy + three advanced labs', creator: 'All Pro learning tools' },
  { feature: 'Storefront analytics, proofing, and collaboration', free: '—', pro: '—', creator: 'Planned' },
  { feature: 'Cloud project storage', free: 'Local projects', pro: 'Local projects', creator: 'Planned' },
] as const;
