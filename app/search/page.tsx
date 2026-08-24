'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Field, Heading, Primary, Screen, inputClass } from '@/components/ui';
import { COPY } from '@/lib/copy';

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('photo read failed'));
    });
    reader.addEventListener('error', () => reject(reader.error ?? new Error('photo read failed')));
    reader.readAsDataURL(file);
  });
}

export default function SearchPage() {
  const router = useRouter();
  const [raw, setRaw] = useState('');
  const [lastSeen, setLastSeen] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stage, setStage] = useState(0);

  useEffect(() => {
    if (!submitting) return;

    const timer = window.setInterval(() => {
      setStage((current) => Math.min(current + 1, COPY.search.stages.length - 1));
    }, 700);
    return () => window.clearInterval(timer);
  }, [submitting]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setStage(0);

    try {
      const photoUrl = photo ? await readAsDataUrl(photo) : undefined;
      const body: { raw: string; photoUrl?: string; lastSeen?: string } = { raw };
      if (photoUrl) body.photoUrl = photoUrl;
      if (lastSeen.trim()) body.lastSeen = lastSeen.trim();

      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        setSubmitting(false);
        return;
      }

      const result = (await response.json()) as { reportId?: string };
      if (result.reportId) router.push(`/search/${encodeURIComponent(result.reportId)}`);
      else setSubmitting(false);
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <Heading>{COPY.search.prompt}</Heading>
      <form onSubmit={submit}>
        <textarea
          required
          rows={4}
          value={raw}
          onChange={(event) => setRaw(event.target.value)}
          placeholder={COPY.search.placeholder}
          aria-label={COPY.search.prompt}
          className={inputClass}
        />

        <Field label={COPY.search.addPhoto}>
          <input
            type="file"
            accept="image/*"
            onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            className={`${inputClass} file:mr-3 file:border-0 file:bg-transparent file:font-medium`}
          />
        </Field>

        <Field label={COPY.search.lastSeen}>
          <input
            type="text"
            value={lastSeen}
            onChange={(event) => setLastSeen(event.target.value)}
            className={inputClass}
          />
        </Field>

        <Primary type="submit" disabled={submitting}>
          {submitting ? (
            <span aria-live="polite">{COPY.search.stages[stage]}</span>
          ) : (
            COPY.search.go
          )}
        </Primary>
      </form>
    </Screen>
  );
}
