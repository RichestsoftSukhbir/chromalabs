import type { Metadata } from 'next';
import Link from 'next/link';

const SUPPORT_EMAIL = 'sukhbir.richestsoft@gmail.com';
const UPDATED = '8 December 2026';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The terms for using ChromaLab, including Pro billing, cancellation, refunds, presets, and browser-based editing.',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return <article className="mx-auto w-full max-w-3xl px-6 py-16 leading-7 [&_a]:underline [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mb-2 [&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-6">
    <h1 className="mb-2 text-4xl font-semibold">Terms of Service</h1><p><em>Last updated: {UPDATED}</em></p>
    <p>These terms apply when you use ChromaLab, operated by Sukhbir Singh in India. By using the service, you agree to them.</p>
    <h2>The service</h2><p>ChromaLab provides browser-based photo editing, photo tools, presets, and color grading lessons. Some features are free and others need a paid plan. Features may change as we improve the service.</p>
    <h2>Your photos and edits</h2><p>You keep all rights to your photos and edits. Your projects are stored in your browser, so clearing browser data or losing your device can delete them. Keep your own backups of original files and exports.</p>
    <h2>Your account</h2><p>Give accurate details, keep your sign-in secure, and tell us if you think someone else has used your account. If you are under 18, a parent or guardian must give permission and manage the account and any purchases.</p>
    <h2 id="billing">Paid plans and renewal</h2><p>Prices are shown before you pay. Pro subscriptions renew automatically each month or year, depending on the plan you choose, until you cancel or the subscription ends. Payments are processed by Razorpay. One-time passes do not renew.</p>
    <h2 id="refunds">Cancellation and refunds</h2><ul><li>You can cancel at any time from your account or by emailing us. Cancelling stops future renewals, and you keep paid access until the end of the period you have paid for.</li><li>We refund duplicate or incorrect charges. Other refund requests are considered case by case.</li><li>To ask for a refund, email us with your payment reference. Approved refunds go back to the original payment method.</li><li>Nothing here limits refund rights you have by law.</li></ul>
    <h2>Acceptable use</h2><p>Do not use ChromaLab to break the law, infringe other people&apos;s rights, interfere with the service, get around paid access, or resell our presets and lessons without permission.</p>
    <h2>Our content</h2><p>The ChromaLab software, lessons, presets, and branding belong to us or our licensors. You may use our presets in your own personal and commercial photos.</p>
    <h2>Availability and liability</h2><p>We provide the service as available and cannot promise that it will always be uninterrupted or error-free. As far as the law allows, we are not responsible for indirect losses or for files you have not backed up, and our total liability is limited to what you paid us in the 12 months before the claim.</p>
    <h2>Ending access</h2><p>You can stop using ChromaLab at any time. We may suspend accounts that seriously or repeatedly break these terms.</p>
    <h2>Changes, law and contact</h2><p>We will update this page and its date when these terms change. They are governed by the laws of India. Questions can be sent to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    <p>See also our <Link href="/privacy">Privacy Policy</Link>.</p>
  </article>;
}
