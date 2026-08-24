'use client';

import { useEffect, useRef, useState } from 'react';
import { COPY } from '@/lib/copy';
import { Heading, Body, Primary, Quiet, inputClass } from '@/components/ui';
import type { Question } from '@/lib/ai/types';

interface Reveal {
  building_name: string | null;
  drain_room: string | null;
  drain_floor: string | null;
  directions_text: string | null;
  hours: string | null;
  door_photo_url: string | null;
  landmark: string | null;
}

interface RouteInfo {
  building_name: string | null;
  drain_room: string | null;
}

type Phase =
  | 'intro'
  | 'loading'
  | 'questions'
  | 'submitting'
  | 'passed'
  | 'fail'
  | 'exhausted'
  | 'appeal'
  | 'appealed';

interface QAnswer {
  text: string;
  context: string;
  contextOpen: boolean;
  skipped: boolean;
}

const emptyAnswer: QAnswer = { text: '', context: '', contextOpen: false, skipped: false };

/**
 * The challenge itself. One question at a time, free response only — four
 * options would be a 25% coin flip (DESIGN 12.2). Every answer is collected
 * client-side and sent together on submit; there is no per-question
 * feedback, which would hand a fisher a per-question oracle.
 */
export function ClaimForm({ itemId }: { itemId: string }) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [claimId, setClaimId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, QAnswer>>({});
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [triesLeft, setTriesLeft] = useState(0);
  const [cooldownSecs, setCooldownSecs] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Cooldown between attempts on the same item — invisible to an honest
  // owner, fatal to a script (DESIGN 12.3).
  useEffect(() => {
    if (phase !== 'fail' || cooldownSecs <= 0) return;
    const t = setInterval(() => setCooldownSecs((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [phase, cooldownSecs]);

  function applyClaimState(data: any) {
    setClaimId(data.claimId);
    setQuestions(data.questions ?? []);
    if (data.state === 'passed') {
      setReveal(data.reveal);
      setPhase('passed');
    } else if (data.state === 'exhausted') {
      setRoute(data.route);
      setPhase('exhausted');
    } else if (data.state === 'appealed') {
      setPhase('appealed');
    } else if (data.nextAttemptAt && new Date(data.nextAttemptAt).getTime() > Date.now()) {
      setTriesLeft(data.attemptsRemaining ?? 0);
      setCooldownSecs(Math.ceil((new Date(data.nextAttemptAt).getTime() - Date.now()) / 1000));
      setPhase('fail');
    } else {
      setAnswers({});
      setQIndex(0);
      setPhase('questions');
    }
  }

  async function start() {
    setPhase('loading');
    setError(null);
    const res = await fetch('/api/claims', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ itemId }),
    });
    if (!res.ok) {
      // Neutral and factual on purpose. A rate limit is not an accusation,
      // and DESIGN 19.7 rules out anything that reads as a verdict on the
      // person.
      setError(res.status === 429 ? COPY.claim.weeklyLimit : COPY.errorGeneric);
      setPhase('intro');
      return;
    }
    applyClaimState(await res.json());
  }

  function setAnswer(id: string, patch: Partial<QAnswer>) {
    setAnswers((prev) => ({ ...prev, [id]: { ...emptyAnswer, ...prev[id], ...patch } }));
  }

  function dontRemember(id: string) {
    setAnswer(id, { text: '', skipped: true });
    advance();
  }

  function advance() {
    if (qIndex + 1 < questions.length) {
      setQIndex((i) => i + 1);
    } else {
      submit();
    }
  }

  async function submit() {
    setPhase('submitting');
    const payload: Record<string, string> = {};
    for (const q of questions) {
      const a = answers[q.id];
      if (!a) continue;
      if (a.skipped) {
        payload[q.id] = a.context ? `(doesn't remember) ${a.context}` : "(doesn't remember)";
      } else {
        payload[q.id] = a.context ? `${a.text} (${a.context})` : a.text;
      }
    }
    const res = await fetch(`/api/claims/${claimId}/attempt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answers: payload }),
    });
    if (!res.ok) {
      setError('Something went wrong.');
      setPhase('questions');
      return;
    }
    const data = await res.json();
    if (data.passed) {
      setReveal(data.reveal);
      setPhase('passed');
    } else if (data.exhausted) {
      setRoute(data.route);
      setPhase('exhausted');
    } else {
      setTriesLeft(data.attemptsRemaining);
      setCooldownSecs(data.cooldownSeconds);
      setPhase('fail');
    }
  }

  if (phase === 'intro') {
    return (
      <>
        {error && <Body>{error}</Body>}
        <Primary onClick={start}>{COPY.claim.start}</Primary>
      </>
    );
  }

  if (phase === 'loading' || phase === 'submitting') {
    return <Body>…</Body>;
  }

  if (phase === 'questions') {
    const q = questions[qIndex];
    if (!q) return null;
    const a = answers[q.id] ?? emptyAnswer;
    const isLast = qIndex + 1 === questions.length;
    const canAdvance = a.skipped || a.text.trim().length > 0;
    return (
      <>
        <Quiet>{COPY.claim.progress(qIndex + 1, questions.length)}</Quiet>
        <Heading>{q.prompt}</Heading>
        <textarea
          className={inputClass}
          rows={3}
          value={a.text}
          onChange={(e) => setAnswer(q.id, { text: e.target.value, skipped: false })}
        />
        {a.contextOpen ? (
          <textarea
            className={inputClass}
            rows={2}
            value={a.context}
            onChange={(e) => setAnswer(q.id, { context: e.target.value })}
          />
        ) : (
          <Quiet onClick={() => setAnswer(q.id, { contextOpen: true })}>{COPY.claim.addContext}</Quiet>
        )}
        <Primary onClick={advance} disabled={!canAdvance}>
          {isLast ? COPY.claim.submit : COPY.claim.next}
        </Primary>
        {/* Never force someone to invent an answer (DESIGN 19.4). */}
        <Quiet onClick={() => dontRemember(q.id)}>{COPY.claim.dontRemember}</Quiet>
      </>
    );
  }

  if (phase === 'fail') {
    return (
      <>
        <Heading>{COPY.claim.failHeading}</Heading>
        <Body>{COPY.claim.failBody}</Body>
        <Body>{COPY.claim.triesLeft(triesLeft)}</Body>
        {cooldownSecs > 0 ? (
          <Body>{COPY.claim.cooldown(cooldownSecs)}</Body>
        ) : (
          <Primary
            onClick={() => {
              setAnswers({});
              setQIndex(0);
              setPhase('questions');
            }}
          >
            {COPY.claim.tryAgain}
          </Primary>
        )}
      </>
    );
  }

  if (phase === 'exhausted') {
    return (
      <>
        <Heading>{COPY.claim.finalHeading}</Heading>
        <Body>{COPY.claim.finalBody}</Body>
        {/* The appeal is the primary action here, not a footnote (DESIGN 12.4). */}
        <Primary onClick={() => setPhase('appeal')}>{COPY.claim.appealCta}</Primary>
        {route?.building_name && route.drain_room && (
          <Quiet>{COPY.claim.routeToDesk(route.building_name, route.drain_room)}</Quiet>
        )}
      </>
    );
  }

  if (phase === 'appeal') {
    return <AppealForm claimId={claimId!} onSent={() => setPhase('appealed')} />;
  }

  if (phase === 'appealed') {
    return <Body>{COPY.claim.appealSent}</Body>;
  }

  if (phase === 'passed' && reveal) {
    return (
      <>
        <Heading>{COPY.claim.passHeading}</Heading>
        <Body>{COPY.claim.passSub}</Body>
        {reveal.building_name && <Body>{reveal.building_name}</Body>}
        {reveal.landmark && <Body>{reveal.landmark}</Body>}
        {reveal.drain_room && (
          <Body>
            {reveal.drain_room}
            {reveal.drain_floor ? `, ${reveal.drain_floor}` : ''}
          </Body>
        )}
        {reveal.directions_text && <Body>{reveal.directions_text}</Body>}
        {reveal.hours && <Body>{reveal.hours}</Body>}
        {reveal.door_photo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={reveal.door_photo_url} alt="" className="mt-4 w-full rounded-2xl" />
        )}
      </>
    );
  }

  return null;
}

function AppealForm({ claimId, onSent }: { claimId: string; onSent: () => void }) {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhoto(reader.result as string);
    reader.readAsDataURL(file);
  }

  async function send() {
    setSending(true);
    await fetch(`/api/claims/${claimId}/appeal`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, evidenceUrl: photo }),
    });
    setSending(false);
    onSent();
  }

  return (
    <>
      <textarea
        className={inputClass}
        rows={4}
        placeholder={COPY.claim.appealPlaceholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {/* Strongest evidence: a photo from the claimant's own camera roll
          predating the sighting (DESIGN 12.4). */}
      <input ref={fileRef} type="file" accept="image/*" onChange={onFile} className="mt-3 text-sm" />
      <Primary onClick={send} disabled={!text.trim() || sending}>
        {COPY.claim.appealCta}
      </Primary>
    </>
  );
}
