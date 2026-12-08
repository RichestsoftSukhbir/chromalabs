import type { Metadata } from 'next';
import Link from 'next/link';

const SUPPORT_EMAIL = 'sukhbir.richestsoft@gmail.com';
const UPDATED = '8 December 2026';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What ChromaLab collects, how Google sign-in data is used, how browser photo processing works, and how to delete your account.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return <article className="mx-auto w-full max-w-3xl px-6 py-16 leading-7 [&_a]:underline [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mb-2 [&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-6">
    <h1 className="mb-2 text-4xl font-semibold">Privacy Policy</h1><p><em>Last updated: {UPDATED}</em></p>
    <p>ChromaLab is a browser-based photo editor and color grading course operated by Sukhbir Singh in India. This policy explains what information we handle when you use it.</p>
    <h2>Your photos stay on your device</h2><p>Photos, RAW files, presets, and projects you open in ChromaLab are processed in your browser and are not uploaded to our servers. They are stored in your browser until you remove them or clear your browser data.</p>
    <h2>Information we collect</h2><ul><li><strong>Account details.</strong> If you create an account, we store your email address and an account ID.</li><li><strong>Google sign-in details.</strong> If you sign in with Google, we receive your name, email address, profile picture, and Google account ID. We do not receive your Google password and do not request access to Gmail, Drive, Google Photos, or your contacts.</li><li><strong>Billing details.</strong> If you buy a plan or pass, we keep your plan, payment status, and payment reference. Card, UPI, and bank details are entered with Razorpay and are not stored by us.</li><li><strong>Technical logs.</strong> Our hosting providers may record your IP address, browser type, and requested pages to run and protect the service.</li><li><strong>Messages.</strong> If you email us, we keep the conversation so we can help you.</li></ul>
    <h2>How we use Google user data</h2><p>We use Google sign-in data only to create your account, sign you in, and connect your purchases to you. We do not sell it, use it for advertising, or use it to train AI models. We share it only with the providers below that need it to run ChromaLab, or where the law requires it.</p>
    <h2>Service providers</h2><ul><li>Supabase: accounts and sign-in</li><li>Google: optional sign-in</li><li>Razorpay: payments and subscriptions</li><li>Vercel: website hosting</li></ul><p>These providers may process information outside your country under their own privacy terms.</p>
    <h2>Cookies and browser storage</h2><p>We use cookies and browser storage to keep you signed in, remember your settings, save your work on your device, and confirm paid access.</p>
    <h2>Website analytics</h2><p>We use Microsoft Clarity to understand how visitors use ChromaLab and improve the site. Clarity can use cookies and collect interaction data, such as clicks and scrolling, to create usage metrics, heatmaps, and session replays. See the <a href="https://privacy.microsoft.com/privacystatement">Microsoft Privacy Statement</a> for how Microsoft handles this data.</p>
    <h2>Keeping and deleting information</h2><p>We keep account information while your account is open. To get a copy of it, correct it, or delete it, email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> from the address on your account. We may keep payment records for as long as tax or accounting law requires. You can also remove ChromaLab&apos;s access in your <a href="https://myaccount.google.com/connections">Google Account settings</a>.</p>
    <h2>Security</h2><p>The site uses encrypted connections, and we limit access to account information. No online service can guarantee complete security.</p>
    <h2>Children</h2><p>Accounts and purchases are for people aged 18 or over, or for younger people whose parent or guardian has given permission and manages the account.</p>
    <h2>Changes and contact</h2><p>We will update this page and its date when our practices change. For privacy questions or complaints, contact Sukhbir Singh at <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    <p>See also our <Link href="/terms">Terms of Service</Link>.</p>
  </article>;
}
