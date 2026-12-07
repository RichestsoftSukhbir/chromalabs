function publicLink(value: string | undefined) {
  const url = value ? URL.parse(value) : null;
  return url?.protocol === 'https:' && !url.username && !url.password ? url.href : null;
}

export function supportConfig() {
  const name = process.env.CHROMALAB_SPONSOR_NAME?.trim().slice(0, 80);
  const url = publicLink(process.env.CHROMALAB_SPONSOR_URL);
  const email = process.env.CHROMALAB_SPONSOR_EMAIL?.trim();
  return {
    sponsor: name && url ? { name, url, note: process.env.CHROMALAB_SPONSOR_NOTE?.trim().slice(0, 180) } : null,
    donation: publicLink(process.env.CHROMALAB_DONATION_URL),
    contact: email && /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email) ? email : null,
  };
}
