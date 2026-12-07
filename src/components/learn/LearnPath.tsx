'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, Check, Clock3, Flame, RotateCcw } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { getActivity } from '@/content/activities';
import { SECTIONS, UNITS } from '@/content/course';
import { useProgress, streakOf } from '@/store/library';
import { useHydrated } from '@/lib/use-client';
import { levelFor, unitStatus } from './progress';
import './academy.css';

const emptyProgress = { steps: {}, activities: {}, lessonPages: {} as Record<string, number>, xp: 0, activeLesson: null, quizReview: {} as Record<string, number[]>, days: [] as string[] };
const filters = ['All units', 'In progress', 'Completed'] as const;
type Filter = (typeof filters)[number];

export function LearnPath() {
  const hydrated = useHydrated();
  const stored = useProgress();
  const progress = hydrated ? stored : emptyProgress;
  const [filter, setFilter] = useState<Filter>('All units');
  const statuses = new Map(UNITS.map((unit) => [unit.id, unitStatus(progress, unit)]));
  const completed = UNITS.filter((unit) => statuses.get(unit.id)?.complete).length;
  const level = levelFor(progress.xp);
  const current = UNITS.find((unit) => unit.id === progress.activeLesson && !statuses.get(unit.id)?.coreComplete)
    ?? UNITS.find((unit) => !statuses.get(unit.id)?.coreComplete);
  const coreCompleted = UNITS.filter((unit) => statuses.get(unit.id)?.coreComplete).length;
  const reviewUnits = UNITS.map((unit) => ({ unit, count: progress.quizReview[unit.id]?.filter((index) => !!unit.quiz[index]).length ?? 0 }))
    .filter(({ count }) => count > 0);
  const currentStatus = current && statuses.get(current.id);
  const sections = SECTIONS.map((section) => ({
    ...section,
    visible: section.units.filter(({ id }) => {
      const status = statuses.get(id)!;
      return filter === 'All units' || (filter === 'Completed' ? status.complete : (status.count > 0 || (progress.lessonPages[id] ?? 0) > 0) && !status.complete);
    }),
  }));

  return (
    <div className="site-frame academy">
      <header className="academy-hero">
        <div className="academy-hero-copy">
          <p className="eyebrow"><BookOpen size={15} /> ChromaLab Academy</p>
          <h1 className="section-title">Learn photo editing one step at a time.</h1>
          <p>Start with exposure. Read one idea at a time, check your understanding, then try it on a sample when you’re ready.</p>
          <div className="flex flex-wrap items-center gap-3">
            {current && <Link href={`/learn/${current.id}`} className={buttonVariants({ className: 'site-cta' })}>{currentStatus?.done.learn ? 'Resume quick check' : progress.lessonPages[current.id] ? 'Resume lesson' : `Start ${current.id === 'exposure' ? 'with exposure' : current.title.toLowerCase()}`} <ArrowRight /></Link>}
            <a className="text-sm text-fg-2 underline-offset-4 hover:underline" href="#syllabus">Browse all {UNITS.length} units</a>
          </div>
        </div>
        <div className="academy-hero-photo">
          <Image src="/samples/mossy-waterfall.jpg" alt="Water passing over rock in a wooded ravine" fill sizes="(max-width: 750px) 100vw, 560px" priority />
          <span className="mono">Field study · Mossy waterfall</span>
        </div>
      </header>

      <div className="academy-grid">
        <div className="min-w-0">
          <div className="academy-toolbar">
            <h2 id="syllabus">Course syllabus</h2>
            <ToggleGroup value={[filter]} onValueChange={(values) => { if (values[0]) setFilter(values[0] as Filter); }} aria-label="Filter syllabus" size="sm">
              {filters.map((name) => <ToggleGroupItem key={name} value={name} className="px-2 text-xs data-pressed:bg-primary data-pressed:text-primary-foreground">{name}</ToggleGroupItem>)}
            </ToggleGroup>
          </div>
          {sections.every((section) => !section.visible.length) && <p className="rounded-lg border border-line p-5 text-fg-2" role="status">{filter === 'Completed' ? 'Completed units will appear here.' : 'Start a lesson to see it here.'}</p>}
          {sections.map((section, index) => section.visible.length > 0 && (
            <section className="academy-module" id={`module-${index + 1}`} key={section.title} aria-labelledby={`module-title-${index}`}>
              <header className="academy-module-head">
                <span className="academy-module-index mono">{String(index + 1).padStart(2, '0')}</span>
                <div><h3 id={`module-title-${index}`}>{section.title}</h3><p>{section.note}</p></div>
                <span className="mono text-xs text-fg-3">{section.units.length} units</span>
              </header>
              <ol>
                {section.visible.map((unit) => {
                  const status = statuses.get(unit.id)!;
                  const activity = getActivity(unit.practice);
                  return (
                    <li key={unit.id}>
                      <Link href={`/learn/${unit.id}`} className="academy-unit" aria-current={unit.id === current?.id ? 'step' : undefined}>
                        <span className="academy-unit-icon">{status.complete ? <Check size={18} /> : <Icon name={unit.icon} size={19} />}</span>
                        <span className="academy-unit-name"><strong>{unit.title}</strong><span>{unit.tagline}</span></span>
                        {(status.count > 0 || unit.id === current?.id) && <Badge variant="secondary" className="academy-unit-status">{status.complete ? 'All steps complete' : status.coreComplete ? 'Quick check complete' : unit.id === current?.id ? 'Up next' : 'In progress'}</Badge>}
                        <span className="academy-duration mono"><Clock3 size={13} />{unit.learn.length * 2 + (activity?.minutes ?? 0)} min</span>
                        <ArrowUpRight className="academy-unit-arrow" size={16} />
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>

        <aside className="academy-aside" aria-label="Progress and labs">
          <Card className="gap-4 p-5">
            <h2 className="text-base font-medium">Your progress</h2>
            <p className="text-fg-2"><strong className="text-xl text-fg">{coreCompleted} / {UNITS.length}</strong> quick checks complete</p>
            <Progress max={UNITS.length} value={coreCompleted} aria-label="Completed quick checks" />
            <p className="text-xs text-fg-3">{completed} units completed including practice and the assignment.</p>
            <div className="academy-stats">
              <span><Flame size={16} /> {streakOf(progress.days)} day streak</span>
              <span className="mono">Level {level.level} · {progress.xp} XP</span>
            </div>
          </Card>
          <Card className="gap-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-medium"><RotateCcw size={15} /> Review missed answers</h2>
            {reviewUnits.length > 0 ? (
              <ul className="academy-review">{reviewUnits.map(({ unit, count }) => <li key={unit.id}>
                <Link href={`/learn/${unit.id}?step=quiz&review=1`}>{unit.title}<span>{count} <ArrowRight size={14} /></span></Link>
              </li>)}</ul>
            ) : <p className="text-sm text-fg-2">Missed answers from your quick checks appear here for practice.</p>}
          </Card>
          <Card className="gap-3 p-5">
            <p className="eyebrow">ChromaLab Pro</p>
            <h2 className="text-base font-medium">Advanced grading labs</h2>
            <p className="text-sm leading-5 text-fg-2">Work through longer briefs on landscape, documentary color, and grading for print.</p>
            <Link href="/labs" className={buttonVariants({ variant: 'outline', className: 'self-start' })}>Explore labs <ArrowRight /></Link>
          </Card>
        </aside>
      </div>
    </div>
  );
}
