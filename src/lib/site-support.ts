export type Placement = 'home' | 'practice' | 'tools' | 'support';

function publicLink(value: string | undefined) {
  const url = value ? URL.parse(value) : null;
  return url?.protocol === 'https:' && !url.username && !url.password ? url.href : null;
}

function campaign(name: string | undefined, value: string | undefined, logo: string | undefined, note: string | undefined, placements: string | undefined, defaults: Placement[]) {
  const title = name?.trim().slice(0, 80);
  const url = publicLink(value);
  const logoUrl = publicLink(logo);
  const slots = placements === undefined ? defaults : placements.split(',').map((placement) => placement.trim().toLowerCase());
  return title && url ? { name: title, url, logo: logoUrl, note: note?.trim().slice(0, 180), slots } : null;
}

export function supportConfig() {
  const email = process.env.CHROMALAB_SPONSOR_EMAIL?.trim();
  return {
    sponsor: campaign(
      process.env.CHROMALAB_SPONSOR_NAME, process.env.CHROMALAB_SPONSOR_URL, process.env.CHROMALAB_SPONSOR_LOGO_URL, process.env.CHROMALAB_SPONSOR_NOTE,
      process.env.CHROMALAB_SPONSOR_PLACEMENTS, ['home', 'practice', 'support'],
    ),
    ad: campaign(
      process.env.CHROMALAB_AD_NAME, process.env.CHROMALAB_AD_URL, process.env.CHROMALAB_AD_LOGO_URL, process.env.CHROMALAB_AD_NOTE,
      process.env.CHROMALAB_AD_PLACEMENTS, ['tools'],
    ),
    donation: publicLink(process.env.CHROMALAB_DONATION_URL),
    contact: email && /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email) ? email : null,
  };
}
