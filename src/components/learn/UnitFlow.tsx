'use client';

import './learn.css';
import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, ChevronLeft, RotateCcw, Target } from 'lucide-react';
import { Hint } from '@/components/ui/Hint';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { Button, buttonVariants } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Icon } from '@/components/ui/Icon';
import { Toaster, toast } from '@/components/ui/Toast';
import { GradePreview } from '@/components/site/GradePreview';
import { Simulator } from './Simulators';
import { getUnit, unitIndex, UNITS, XP, type Card, type Question, type Unit, type Visual } from '@/content/course';
import { getActivity } from '@/content/activities';
import { useProgress } from '@/store/library';
import { useHydrated } from '@/lib/use-client';
import { STEPS, stepDone, unitStatus, type StepId } from './progress';
import { ACCEPT_ATTR, importFiles } from '@/lib/editor-actions';
import { listProjects, type ProjectRecord } from '@/lib/storage';
import { SCENES, getScene } from '@/lib/scenes';
import { openScene } from '@/lib/editor-actions';

function VisualBlock({ v }: { v: Visual }) {
  if (v.kind === 'sim') return <div className="card-sim"><Simulator kind={v.sim} /></div>;
  return (
    <figure className="card-visual">
      <GradePreview scene={v.scene} recipe={v.recipe} label={v.caption} />
      <figcaption>{v.caption} · drag to compare</figcaption>
    </figure>
  );
}

export function UnitFlow({ id }: { id: string }) {
  const unit = getUnit(id)!;
  const params = useSearchParams();
  const hydrated = useHydrated();
  const progress = useProgress();
  const p = hydrated ? progress : { steps: {}, activities: {} };
  const status = unitStatus(p, unit);
  const [step, setStep] = useState<StepId | null>(null);
  const requested = STEPS.find((item) => item.id === params.get('step'))?.id;
  const shown = step ?? requested ?? (hydrated ? status.next : 'learn');
  const reviewOnly = params.get('review') === '1';
  const idx = unitIndex(id);
  const next = UNITS[idx + 1];

  return (
    <Tabs className="flow gap-0" value={shown} onValueChange={(value) => setStep(value as StepId)}>
      <header className="flow-top">
        <Link href="/learn" className="flow-back" aria-label="Back to the Academy"><ChevronLeft size={18} /><span>Academy</span></Link>
        <TabsList className="flow-steps" variant="line" aria-label="Unit steps">
          {STEPS.map((s, i) => {
            const done = hydrated && stepDone(p, unit, s.id);
            return (
              <TabsTrigger key={s.id} value={s.id} className={`flow-step ${done ? 'is-done' : ''}`}>
                <span className="flow-step-n">{done ? <Icon name="check" size={12} /> : i + 1}</span>{s.label}
              </TabsTrigger>
            );
          })}
        </TabsList>
        <span className="flow-xp mono"><Icon name="lightning" size={14} className="is-xp" />{hydrated ? progress.xp : 0}</span>
      </header>

      <main className="flow-main">
        <div className="flow-title">
          <span className="flow-icon"><Icon name={unit.icon} size={22} /></span>
          <div><span className="mono muted">Unit {idx + 1} · {UNITS.length} units</span><h1>{unit.title}</h1></div>
        </div>
        <TabsContent value="learn"><LearnStep unit={unit} hydrated={hydrated} onDone={() => setStep('quiz')} /></TabsContent>
        <TabsContent value="quiz">
          {reviewOnly && !hydrated
            ? <p className="flow-card" role="status">Loading your saved review…</p>
            : <QuizStep key={reviewOnly ? 'review' : 'quiz'} unit={unit} next={next} reviewOnly={reviewOnly} onDone={() => setStep('practice')} />}
        </TabsContent>
        <TabsContent value="practice"><PracticeStep unit={unit} done={hydrated && stepDone(p, unit, 'practice')} onSkip={() => setStep('assignment')} /></TabsContent>
        <TabsContent value="assignment"><AssignmentStep unit={unit} done={hydrated && stepDone(p, unit, 'assignment')} next={next} /></TabsContent>
      </main>
      <Toaster />
    </Tabs>
  );
}

// ---------- learn ----------
function LearnStep({ unit, hydrated, onDone }: { unit: Unit; hydrated: boolean; onDone: () => void }) {
  const saved = useProgress((state) => state.lessonPages[unit.id] ?? 0);
  const index = hydrated ? Math.min(Math.max(0, saved), unit.learn.length - 1) : 0;
  const card: Card = unit.learn[index];
  const last = index === unit.learn.length - 1;
  const setIndex = (page: number) => useProgress.getState().setLessonPage(unit.id, page);
  const title = useRef<HTMLHeadingElement>(null);

  return (
    <section className="flow-card">
      <Progress max={unit.learn.length} value={index + 1} aria-label="Lesson reading progress" />
      <div className="flex items-center justify-between gap-4">
        <p className="eyebrow">Reading · {index + 1} of {unit.learn.length}</p>
        <div className="flow-contents"><FieldSelect label="Jump to reading topic" value={String(index)} onChange={(value) => setIndex(Number(value))}
          options={unit.learn.map(({ title }, index) => ({ label: title, value: String(index) }))} /></div>
      </div>
      <h2 ref={title} tabIndex={-1}>{card.title}</h2>
      <p className="card-body">{card.body}</p>
      {card.visual && <VisualBlock key={`${unit.id}-${index}`} v={card.visual} />}
      {card.tip && <p className="card-tip"><Icon name="lightbulb" size={14} />{card.tip}</p>}
      <footer className="flow-foot">
        <Button type="button" variant="outline" disabled={index === 0} onClick={() => { setIndex(index - 1); title.current?.focus(); }}><Icon name="arrowLeft" />Back</Button>
        <Button type="button" size="lg" onClick={() => {
          if (!last) { setIndex(index + 1); title.current?.focus(); return; }
          if (useProgress.getState().completeStep(`${unit.id}:learn`, XP.card * unit.learn.length)) toast(`+${XP.card * unit.learn.length} XP · lesson complete`);
          setIndex(0);
          onDone();
        }}>{last ? 'Start quick check' : 'Continue'}<Icon name="arrowRight" /></Button>
      </footer>
    </section>
  );
}

// ---------- quiz ----------
function QuizStep({ unit, next, reviewOnly, onDone }: { unit: Unit; next?: Unit; reviewOnly: boolean; onDone: () => void }) {
  const review = useProgress.getState().quizReview[unit.id] ?? [];
  const [round, setRound] = useState(() => reviewOnly ? review.filter((index) => !!unit.quiz[index]) : unit.quiz.map((_, index) => index));
  const [pos, setPos] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [missed, setMissed] = useState<number[]>([]);
  const [repeating, setRepeating] = useState(reviewOnly);
  const questionIndex = round[pos];
  const question: Question | undefined = unit.quiz[questionIndex];
  const right = picked === question?.answer;

  function check() {
    if (picked === null || checked || !question) return;
    useProgress.getState().recordAnswer(unit.id, questionIndex, right);
    if (!right) setMissed([...missed, questionIndex]);
    setChecked(true);
  }

  function nextQuestion() {
    if (!checked) return;
    setChecked(false);
    setPicked(null);
    if (pos + 1 < round.length) { setPos(pos + 1); return; }
    if (missed.length) {
      setRound(missed); setMissed([]); setPos(0); setRepeating(true);
      return;
    }
    if (!reviewOnly && useProgress.getState().completeStep(`${unit.id}:quiz`, XP.quizCorrect * unit.quiz.length)) {
      toast(`+${XP.quizCorrect * unit.quiz.length} XP · quick check complete`);
    }
    setRound([]);
  }

  if (!question) {
    return (
      <section className="flow-card flow-result">
        <Check size={38} className="text-primary" />
        <h2>{reviewOnly ? 'Review complete' : 'Quick check complete'}</h2>
        <p className="card-body">{reviewOnly ? 'You’ve cleared the missed questions from this unit.' : 'You’ve worked through every answer. Try these skills on a sample photo or continue to the next lesson.'}</p>
        <footer className="flow-foot">
          {!reviewOnly && <Button size="lg" onClick={onDone}>Try it in Studio<Icon name="arrowRight" /></Button>}
          <Link className={buttonVariants({ variant: 'outline', size: 'lg' })} href={!reviewOnly && next ? `/learn/${next.id}` : '/learn'}>{!reviewOnly && next ? 'Next lesson' : 'Back to the Academy'}</Link>
        </footer>
      </section>
    );
  }

  return (
    <form className="flow-card quiz-card" onSubmit={(event) => { event.preventDefault(); if (checked) nextQuestion(); else check(); }}
      onKeyDown={(event) => {
        if (checked || event.altKey || event.ctrlKey || event.metaKey) return;
        const index = Number(event.key) - 1;
        if (/^[1-9]$/.test(event.key) && question.options[index]) { event.preventDefault(); setPicked(index); }
      }}>
      <Progress max={round.length} value={pos + (checked ? 1 : 0)} aria-label={repeating ? 'Review progress' : 'Quick check progress'} />
      <p className="eyebrow flex items-center gap-2">{repeating && <RotateCcw size={13} />}{repeating ? 'Review missed answers' : 'Quick check'} · {pos + 1} of {round.length}</p>
      <h2 aria-live="polite">{question.q}</h2>
      {question.visual && <VisualBlock v={question.visual} />}
      <fieldset className="quiz-options" disabled={checked}>
        <legend className="sr-only">Choose one answer</legend>
        {question.options.map((option, index) => (
          <label key={option} className={`quiz-option ${checked && index === question.answer ? 'is-right' : ''} ${checked && picked === index && !right ? 'is-wrong' : ''}`} data-selected={picked === index || undefined}>
            <input type="radio" name="quiz-answer" value={index} checked={picked === index} onChange={() => setPicked(index)} />
            <span className="quiz-key mono" aria-hidden="true">{index + 1}</span>{option}
          </label>
        ))}
      </fieldset>
      {checked && (
        <div className={`quiz-feedback ${right ? 'is-right' : 'is-wrong'}`} role="status">
          <strong>{right ? 'Correct' : 'Try this one again at the end'}</strong>
          <p>{question.why}</p>
        </div>
      )}
      <footer className="flow-foot">
        <span className="quiz-shortcuts mono muted">Use 1–{question.options.length} to choose</span>
        <Button type="submit" size="lg" disabled={!checked && picked === null}>{checked ? 'Continue' : 'Check answer'}<Icon name="arrowRight" /></Button>
      </footer>
    </form>
  );
}

// ---------- practice ----------
function PracticeStep({ unit, done, onSkip }: { unit: Unit; done: boolean; onSkip: () => void }) {
  const a = getActivity(unit.practice)!;
  const scene = getScene(a.scene);
  const best = useProgress((s) => s.activities[a.id]?.best ?? 0);
  return (
    <section className="flow-card">
      <span className="flow-kicker"><Target size={14} />Guided edit · {a.minutes} min</span>
      <h2>{a.title}</h2>
      <p className="card-body">{a.instructions}</p>
      {scene && <Image className="card-photo" src={scene.src} alt={scene.note} width={800} height={533} sizes="(min-width: 760px) 640px, 100vw" />}
      <p className="text-sm text-fg-2">Open the sample, follow the goals in the Task panel, then choose Check my edit. Use a hint if you get stuck.</p>
      <ul className="task-goals-lg">{a.goals.map((g) => <li key={g.label}><Icon name="target" size={14} />{g.label}</li>)}</ul>
      {done && <p className="card-tip"><Icon name="checkCircle" size={14} />Passed with a best score of {best}. You can practise again any time.</p>}
      <footer className="flow-foot">
        <button type="button" className="btn btn-quiet" onClick={onSkip}>{done ? 'Go to the assignment' : 'Skip for now'}</button>
        <Link href={`/learn/${unit.id}/practice`} className="btn btn-primary btn-lg">{done ? 'Practise again' : 'Open the editor'}<Icon name="arrowRight" /></Link>
      </footer>
    </section>
  );
}

// ---------- assignment ----------
function AssignmentStep({ unit, done, next }: { unit: Unit; done: boolean; next?: Unit }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [library, setLibrary] = useState<ProjectRecord[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { listProjects().then((l) => setLibrary(l.filter((x) => x.source.kind !== 'scene').slice(0, 8))); }, []);
  const go = (pid: string) => router.push(`/learn/${unit.id}/assignment?project=${pid}`);

  return (
    <section className="flow-card">
      <span className="flow-kicker"><Icon name="assignment" size={14} />Assignment · your own photo</span>
      <h2>{unit.assignment.brief}</h2>
      <div className="assign-checks">
        <span className="mono muted">You’ll be checked on</span>
        <ul className="task-goals-lg">{unit.assignment.checks.map((c) => <li key={c.label}><Icon name={c.kind === 'self' ? 'checkCircle' : 'target'} size={14} />{c.label}</li>)}</ul>
      </div>
      {unit.assignment.tips.map((t) => <p key={t} className="card-tip"><Icon name="lightbulb" size={14} />{t}</p>)}
      {done && <p className="card-tip is-done"><Icon name="trophy" size={14} />Assignment complete. Nice work.</p>}
      <div className="assign-pick">
        <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="importPhotos" />{busy ? 'Importing' : 'Upload a photo'}</button>
        <input ref={fileRef} type="file" accept={ACCEPT_ATTR} hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          const [pid] = await importFiles([f]);
          setBusy(false);
          if (pid) go(pid);
        }} />
        {library.length > 0 && <>
          <span className="mono muted">or pick from your library</span>
          <div className="assign-grid">
            {library.map((l) => (
              // eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail
              <Hint key={l.id} text={l.name}><button type="button" className="assign-thumb" aria-label={l.name} onClick={() => go(l.id)}>{l.thumbnail && <img src={l.thumbnail} alt="" />}</button></Hint>
            ))}
          </div>
        </>}
        <span className="mono muted">no photo handy? use an unedited RAW sample</span>
        <div className="assign-grid">
          {SCENES.slice(0, 6).map((s) => (
            <Hint key={s.id} text={s.name}><button type="button" className="assign-thumb" aria-label={s.name} onClick={async () => { const pid = await openScene(s.id); if (pid) go(pid); }}>
              <Image src={s.src} alt={s.name} width={160} height={107} sizes="120px" />
            </button></Hint>
          ))}
        </div>
      </div>
      {done && next && (
        <footer className="flow-foot">
          <span />
          <Link href={`/learn/${next.id}`} className="btn btn-primary btn-lg">Next unit: {next.title}<Icon name="arrowRight" /></Link>
        </footer>
      )}
    </section>
  );
}
