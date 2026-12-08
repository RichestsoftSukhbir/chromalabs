import Link from 'next/link';
import type { ReactNode } from 'react';

type ToolLandingProps = {
  eyebrow: string;
  title: string;
  intro: string;
  children: ReactNode;
  steps: string[];
  formats: string;
  faqs: { question: string; answer: string }[];
};

export function ToolLanding({ eyebrow, title, intro, children, steps, formats, faqs }: ToolLandingProps) {
  return (
    <main className="site-frame py-12 md:py-16">
      <header className="mx-auto max-w-3xl">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display-title mt-3">{title}</h1>
        <p className="mt-5 max-w-2xl text-[17px] leading-7 text-fg-2">{intro}</p>
      </header>
      <section className="mx-auto mt-10 max-w-4xl border border-line bg-panel p-4 md:p-7" aria-label={title} data-clarity-mask="True">
        {children}
      </section>
      <div className="mx-auto mt-10 grid max-w-4xl gap-8 border-t border-line pt-8 md:grid-cols-2">
        <section>
          <h2 className="text-xl font-medium">How it works</h2>
          <ol className="mt-4 grid gap-3 text-fg-2">
            {steps.map((step, index) => <li key={step}><span className="mono mr-3 text-accent">0{index + 1}</span>{step}</li>)}
          </ol>
        </section>
        <section>
          <h2 className="text-xl font-medium">Supported formats</h2>
          <p className="mt-4 leading-7 text-fg-2">{formats}</p>
          <p className="mt-4 text-fg-2">Need full editing controls? <Link className="text-accent underline underline-offset-4" href="/editor">Open Studio</Link>.</p>
        </section>
      </div>
      <section className="mx-auto mt-10 max-w-4xl border-t border-line pt-8">
        <h2 className="text-xl font-medium">Frequently asked questions</h2>
        <div className="mt-4 grid gap-5">
          {faqs.map(({ question, answer }) => <div key={question}><h3 className="font-medium">{question}</h3><p className="mt-1 leading-6 text-fg-2">{answer}</p></div>)}
        </div>
      </section>
    </main>
  );
}
