# ChromaLab

A browser photo editor and colour-grading school. Organise and develop photos (RAW included) with a GPU engine, read every edit as a plain-language recipe, and learn from zero through interactive readings, quizzes, guided edits, and assignments on your own photos.

Photo editing, project storage, and learning progress run on your device. Optional Pro billing runs through Stripe and optional accounts use Supabase Auth.

## Continuing this project

This handoff records the local setup and the checks that still need an owner or a production deployment.

- **Product and design.** ChromaLab is a browser-first RAW editor, with a free Studio and a beginner-friendly Academy. Keep the photo editor the focus of the homepage and pricing. Use restrained, square-edged desktop panels, Inter Tight, custom tooltips and dialogs, and touch-friendly layouts. Keep the core edit and export workflows open to guests.
- **Accounts.** The local app uses Supabase at `http://localhost:3000` with Google and email/password enabled in the app. Google’s redirect through Supabase was verified. Email signup, verification, resend, and password reset support links and configured codes. Confirm a complete user sign-in and live email delivery with the project owner. Public email needs working SMTP. GitHub can be enabled when its Supabase provider is configured.
- **Billing.** Free remains available. Pro is ₹399/month or ₹3,990/year. Creator is planned at ₹799/month. Guests can manage Stripe billing by checkout email when the hosted portal is configured, and a recovery code restores Pro in another browser. Signed-in users can link Pro after the Supabase billing migration and server credential are configured. Live Stripe checkout and the portal still need configuration and end-to-end verification.
- **Support and sponsorships.** The local Donate button points to [Buy Me a Coffee](https://buymeacoffee.com/sukhfx). Its placement was verified locally. The provider rejected the automated page check, so the actual checkout remains unverified. Sponsor inquiries need a public contact email. Direct ads and sponsor cards need real campaigns. Placement options are Home, Practice, Tools, and Support. There are no ad placements in Studio or export.
- **On-device assistance.** Edit Coach in Develop explains suggested adjustments and supports preview, apply, and undo. Exposure Inspector also gives editing suggestions and links to Academy lessons. Both use local photo analysis with no model service or API key.
- **Release checks.** Do not assume `chromalab.vercel.app` belongs to this project. Confirm the production domain in the deployment dashboard before adding it to Google OAuth. Publish public privacy and terms pages before submitting OAuth branding for production verification. The last feature build passed with 58 tests. Verify live Google sign-in, email delivery, checkout, and donations before treating those paths as launch-ready.

See the configuration sections below for environment names. The local configuration is in `.env.local`. Keep provider secrets there or in the host environment.

## Run it

Requires Node 20 or newer (tested on Node 24).

```bash
npm install
npm run dev -- -p 3456      # http://localhost:3456
npm run build && npm start
```

Checks:

```bash
npm test          # Vitest: engine maths, recipes, XMP, CIEDE2000, analysis, geometry, export, course content
npm run typecheck
npm run lint
npm run icons     # regenerate the Phosphor icon subset after adding icon names
```

## Studio (`/editor`)

**Library** (`/editor`)
- Import files or whole folders: JPEG, PNG, WebP, AVIF, TIFF and camera RAW (DNG, CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF and more, decoded with LibRaw in WebAssembly)
- Grid, Compare (two photos) and Survey (many) views; thumbnail size
- Star ratings, pick and reject flags, colour labels, keywords, albums; EXIF camera data and GPS link
- Filter by rating, flag, label, text search; sort by date, capture time, name, rating or sharpness
- Lightroom-style keys: 0–5 rating, P/X/U flags, 6–9 labels, arrows, Enter to develop, Ctrl A
- Duplicate finder (perceptual hash), blurry-shot culling (focus score), HDR merge (exposure fusion), slideshow
- Batch: apply presets, sync or paste settings by group, reset, export to ZIP

**Develop** (`/editor?project=<id>`)
- Light and colour: profiles (including monochrome), white balance with eyedropper and auto, tone with auto, texture, clarity, dehaze, vibrance, saturation
- Tone curve: point curves (RGB, R, G, B) and parametric curve with region splits
- Colour mixer (HSL) and B&W mixer; colour grading with shadows, midtones, highlights and global wheels
- Detail: sharpening (amount, radius, detail, masking), luminance and colour noise reduction
- Lens corrections: distortion, vignetting, chromatic aberration, defringe
- Geometry: auto level, vertical/horizontal perspective, rotate, aspect, scale, offset
- Effects: vignette (midpoint, roundness, feather, highlights), grain, glow, lens blur, motion blur
- Calibration: shadow tint and red, green, blue primaries
- Tools: crop and straighten (aspect presets, rotate, flip), heal/clone/red-eye with dust detection, masks (brush, linear, radial, luminance range, colour range; invert, overlay, up to 8)
- Scopes: histogram, waveform, RGB parade, vectorscope with skin-tone line
- Suggestions (the grading "brain"): reads the photo's scene from measurable features (sky, foliage, skin tones, brightness, range, colour cast, backlight, haze) and proposes grades that suit it, each with the reason and what it teaches. Style memory (Pro) blends the edits you made to your most similar photos.
- Detected masks (Pro): Subject, Sky and Background, refinable with the mask brush
- Reference match: match light and colour separately, from a file or from another photo you have graded
- Compose button: opens the current edit as a layered document
- Edit Coach checks the current render on-device for light, contrast, and color. Preview each proposed adjustment, apply the ones you want, and undo through History.
- History, versions, presets with amount, favourites panel, copy and paste settings, filmstrip, split and side-by-side compare, and a desktop focus view
- Export: JPEG, PNG, WebP, AVIF (when supported), TIFF; resize by edge, size or percentage; output sharpening; watermark; recipe and copyright embedded as XMP

## Compose (`/compose`)

A layered editor in the spirit of Photoshop, all on the device.

- Home screen with recent documents (kept in IndexedDB), new-document presets, sample photos and drag and drop
- Opens JPEG, PNG, WebP, AVIF, HEIC, TIFF, camera RAW and layered PSD; saves PSD (ag-psd) with layers, masks, blend modes, clipping and the common adjustment layers; exports JPEG, PNG and WebP at any scale
- Layers: pixel, type, shape and 15 adjustment layers (Brightness/Contrast, Levels, Curves, Exposure, Vibrance, Hue/Saturation, Color Balance, Black & White, Photo Filter, Channel Mixer, Selective Color, Invert, Posterize, Threshold, Gradient Map); 17 blend modes, opacity, lock, masks, clipping masks, drop shadow, stroke and outer glow; merge, stamp, flatten
- Tools: move with auto-select, rectangular and elliptical marquee, lasso, polygonal lasso, quick selection, magic wand, crop with ratios, eyedropper, spot healing, healing brush, Remove (Pro), clone stamp, brush, pencil, eraser, gradient, paint bucket, blur, sharpen, smudge, dodge, burn, sponge, type, rectangle, ellipse, line, hand, zoom; free transform with scale and rotate
- Selections: add, subtract, intersect, feather, expand, contract, border, smooth, inverse, color range, load layer pixels; Subject, Sky, Skin and Focus Area (Pro)
- Filters with live preview: Gaussian and motion blur, unsharp mask, high pass, add and reduce noise, median, find edges, emboss, oil paint, solarize, mosaic, vignette, clouds
- Smart selections for everyone: select subject, sky, skin, focus area, object selection (draw a box) and remove background; Pro runs them in a high-detail mode
- Smart tools (Pro): content-aware fill, the Remove brush, sky replacement, depth blur, skin smoothing, denoise, harmonize, match color, super zoom
- Pen tool with curves (to selection, fill, stroke or shape layer), magic eraser, red eye, polygon and star shapes, rulers and guides
- Panels: Navigator, Histogram, Info, Color, Swatches, Properties, Adjustments, Layers and History, each collapsible and switchable from Window; Tab hides them
- Right-click menus on the canvas, layers and tools; Alt + right-drag sets brush size and hardness
- Export As with a live preview and file size: PNG, JPEG, WebP, AVIF, GIF, TIFF, BMP, ICO, PDF, SVG and PSD, any size, matte and resampling; Quick export as PNG; layers to files (ZIP)
- Image: auto tone, auto contrast, auto color, image size, canvas size, rotation, crop to selection, trim; full history panel; Photoshop shortcuts (Edit, Keyboard shortcuts lists them)

The smart tools use classical computer vision in `src/lib/vision.ts` (colour statistics, edges, guided filtering and multi-scale PatchMatch), not AI models.

## Academy (`/learn`)

Twelve units in five modules, from exposure and white balance through matching a series and reviewing exports. Browse any unit or follow the suggested order. Each unit:
1. **Learn**: readings with worked examples and interactive comparisons or simulations
2. **Quick check**: answer one question at a time, see an explanation, and retry any missed questions
3. **Practice**: a task in the real editor with only the relevant tools, scored by measuring the render against a reference (CIEDE2000)
4. **Assignment**: your own photo, checked automatically (clipping, neutral greys, tools used) plus a short self-check

Reading position, missed answers, XP, levels and a daily streak are saved on this device. After a quick check, you can move to the next lesson or continue with the guided edit and assignment. `/practice` has six free exercises with every tool unlocked.

## Photo tools (`/tools`)

Resize or convert to JPEG, PNG, or WebP, inspect exposure and RGB histograms, extract palettes, or inspect XMP presets. Photos are processed locally. Exposure Inspector also offers editing suggestions and links to the relevant Academy lesson.

## Plans and optional billing (`/pricing`)

Studio, batch export, the core Academy, and practice challenges are free. Pro is ₹399 monthly or ₹3,990 annually and adds delivery profiles, named export recipes saved on this browser, numbered contact sheets in Library batch export, advanced grading labs at `/labs`, and downloadable native presets. Creator is listed as planned at ₹799 monthly. Creator features, cloud storage, and AI feedback are roadmap items.

To enable Checkout, configure the following on the server. Start with a Stripe sandbox.

| Variable | Value |
| --- | --- |
| `CHROMALAB_APP_URL` | Public app origin using HTTPS, or `http://localhost:3456` with a test key |
| `CHROMALAB_BILLING_SECRET` | Stable signing secret of at least 32 characters |
| `STRIPE_SECRET_KEY` | Stripe server key |
| `STRIPE_PRO_INR_MONTHLY_PRICE` | Active recurring INR ₹399 monthly Price ID |
| `STRIPE_PRO_INR_ANNUAL_PRICE` | Active recurring INR ₹3,990 annual Price ID |
| `STRIPE_AD_FREE_7D_PRICE` | Optional one-time Stripe Price ID for a seven-day public-page ad-free pass |
| `STRIPE_PORTAL_LOGIN_URL` | Hosted Stripe portal login link shown on `/account` for guest billing by email |

For India-first checkout, Razorpay is supported through the production webhook at `/api/razorpay/webhook`. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PRO_MONTHLY_PLAN_ID`, and `RAZORPAY_PRO_ANNUAL_PLAN_ID`, plus the 32-character `CHROMALAB_BILLING_SECRET` used to sign browser Pro access. The Razorpay webhook secret is separate from the Razorpay API secret and from the ChromaLab access secret.

The old `STRIPE_PRO_MONTHLY_PRICE` and `STRIPE_PRO_ANNUAL_PRICE` variables still grant access to existing subscribers. New checkout uses only the INR prices. Test India-issued card setup and renewals in a supported Stripe account before enabling live subscriptions.

Enable cancellation, invoices and payment method changes in the [Stripe Customer Portal](https://dashboard.stripe.com/settings/billing/portal). Activate its [hosted email login link](https://docs.stripe.com/customer-management/activate-no-code-customer-portal) and set `STRIPE_PORTAL_LOGIN_URL`. A guest can manage billing from their purchase browser or sign in to Stripe with the email used at checkout. A separate downloadable recovery code restores Studio Pro on another browser. Keep the billing signing secret stable across deployments and store the migration-backed account links with your regular database backups.

### Optional accounts

Set `CHROMALAB_OWNER_EMAIL` on the server to give one verified ChromaLab account complimentary access to released Pro features. Use the email that account signs in with. The owner grant requires a signed-in Supabase session and does not create a subscription.

For a free launch, use [Supabase Free](https://supabase.com/pricing). Set `CHROMALAB_AUTH_METHODS=google,email` to show Google and email/password sign-in. Supabase’s default SMTP is for testing. For public emails, use a custom SMTP service such as [Resend Free](https://resend.com/pricing) with a verified sending domain. For local email testing, the [Supabase CLI and Mailpit](https://supabase.com/docs/guides/auth/testing-auth-flows) capture messages without sending to real addresses.

Copy `.env.example` to `.env.local` in the workspace root and enter your Supabase settings. Use the exact origin you open in the browser, including the port. Restart the dev server after saving the file. The account screen shows a setup message until the origin, URL, and publishable key are present. The official Supabase `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` names are accepted too.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | HTTPS Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase project publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service-role key, required for linking a Pro purchase |

1. Apply `supabase/migrations/20261207_billing_links.sql` using a migration-enabled Supabase deployment or the project's SQL editor.
2. Set the Supabase Site URL to your app origin and allow `<app origin>/api/auth/callback` under redirect URLs. Add a separate localhost callback while testing.
3. Enable Google in Supabase. Use the Supabase project callback URL shown in the provider panel when registering your app. [Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
4. Keep **Confirm email** enabled. The default **Confirm signup** and **Reset password** links work when opened in the browser that requested the email. To also support a typed code, include `<p>Your ChromaLab code is <strong>{{ .Token }}</strong>.</p>`. ChromaLab accepts the numeric code in either flow. Configure custom SMTP and Auth rate limits before opening signup to the public. [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates) and [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
5. Test both social providers, email verification, resend and password reset. In Stripe sandbox, test guest checkout, email portal access, recovery in another browser, linking a guest purchase, signed-in checkout, cancellation, and loss of premium access after the paid period. For contact sheets, select 2–36 edits in Library and open Export.

### Sponsorships and donations

Public sponsorship and advertiser cards appear only on the configured public pages. Active Pro subscriptions and valid ad-free passes suppress those cards. Configure `STRIPE_AD_FREE_7D_PRICE` with a one-time Stripe Price whose product clearly describes the seven-day pass; checkout verifies the paid session and the exact configured Price ID before issuing a signed, seven-day cookie.

| Variable | Placement or effect |
| --- | --- |
| `CHROMALAB_SPONSOR_NAME` and `CHROMALAB_SPONSOR_URL` | Labeled sponsored placement below the homepage workflow, beneath Practice, and on `/support` |
| `CHROMALAB_SPONSOR_NOTE` | Optional short sponsor copy |
| `CHROMALAB_SPONSOR_PLACEMENTS` | Comma-separated destinations. Defaults to `home,practice,support` |
| `CHROMALAB_AD_NAME` and `CHROMALAB_AD_URL` | Labeled direct-ad card. Defaults to the bottom of Tools |
| `CHROMALAB_AD_NOTE` | Optional short advertiser copy |
| `CHROMALAB_AD_PLACEMENTS` | Comma-separated destinations. Defaults to `tools` |
| `CHROMALAB_SPONSOR_EMAIL` | Sponsorship inquiry email on `/support` |
| `CHROMALAB_DONATION_URL` | HTTPS payment or donation link on `/support` |

The available placement names are `home`, `practice`, `tools`, and `support`. Cards use first-party text and an outbound link. Blank names or invalid URLs hide their cards. The Studio, checkout, and export views have no placements. Set these values in your deployment and rebuild the static pages.

- For one-time project support, create a hosted page such as [Buy Me a Coffee](https://buymeacoffee.com/) and confirm payouts for your account before publishing its HTTPS link as `CHROMALAB_DONATION_URL`. Suggested page name is **Support ChromaLab**. A contribution carries no Pro entitlement.
- For a direct sponsor or advertiser, point them to `/support` for the placement list. Set `CHROMALAB_SPONSOR_EMAIL` to an inbox you want publicly visible, then enter the approved campaign name, URL, and copy. For a future ad network, [AdSense reviews the site](https://support.google.com/adsense/answer/12131223) before it can serve ads. The current cards display direct campaigns.
- Set the production `CHROMALAB_APP_URL` before building so the sitemap and robots file use the correct domain.

## Sample photos

`public/samples` holds eleven real camera RAW files from raw.pixls.us (CC0), developed neutrally so they look like a photo before grading. See `/credits` and `src/lib/scenes.ts`.

## Layout

```
src/
  app/(site)/          home, learn path, practice, presets, tools, credits
  app/(studio)/        editor (Library + Develop), learn units, practice and assignment runners
  lib/engine/          WebGL 2 engine, shaders, curves, geometry, mask rasteriser — no React
  lib/recipe/          recipe schema v2, history, presets, explanations, XMP/.chroma files
  lib/color/           sRGB→Lab, CIEDE2000, image statistics
  lib/analysis.ts      auto tone, auto straighten, dust, sharpness, hashes, exposure fusion
  lib/vision.ts        select subject, sky, skin, focus; content-aware fill; Lab colour transfer
  lib/brain.ts         scene reading, grade suggestions, style memory
  lib/compose/         Compose document model, renderer, adjustments, filters, selections, brushes, PSD
  lib/raw.ts, exif.ts  LibRaw (WASM) and exifr
  lib/export.ts        encoders (browser, UTIF), watermark, XMP, ZIP (fflate)
  lib/storage.ts       IndexedDB catalog and originals
  store/               Zustand: editor, preferences, presets, progress, albums
  content/             course units and practice tasks
  components/          editor, library, learn, site, ui
scripts/build-icons.mjs  extracts used Phosphor icons from Iconify
tests/unit/
```

## Not included

These need AI models, cloud services or hardware access:

- Model-based features: people and object masks by name, generative expand or fill from a prompt, natural-language search, face recognition. The subject, sky, content-aware and upscaling tools here are classical algorithms, so very busy scenes can need a brush touch-up.
- Cloud sync, public community, marketplace, seller payments
- Tethered capture, video editing, panorama stitching, book/print/web modules, signed Content Credentials (exports carry an unsigned XMP edit summary)
