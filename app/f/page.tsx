'use client';

/**
 * The shoot screen. Entry point from a QR sticker, or a bare link.
 *
 * Nothing stands between the shutter and a saved record (DESIGN 9.2): the
 * moment a photo is captured it is POSTed and the page navigates on. No
 * category picker, no description field, no confirmation dialog — the finder
 * types nothing anywhere in this flow.
 */
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { COPY } from '@/lib/copy';
import { Screen, Heading, Body, Primary } from '@/components/ui';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function FinderShoot() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Stickers encode their building (DESIGN 3.3, 19.8) — a location signal at
  // least as good as GPS, and one that costs no permission prompt.
  const buildingId = searchParams.get('b');

  const inputRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const positionRef = useRef<{ lat: number; lng: number; accuracy: number } | null>(null);

  useEffect(() => {
    // Quiet, background request. On the finder side GPS is correct — the
    // phone is physically at the sighting (DESIGN 6.1, 13.2). Ignore denial;
    // never nag for it.
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        positionRef.current = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
      },
      () => {},
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, []);

  async function onCapture(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || submitting) return;
    setSubmitting(true);
    try {
      const photo = await fileToDataUrl(file);
      const pos = positionRef.current;
      const res = await fetch('/api/sightings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photo,
          lat: pos?.lat ?? null,
          lng: pos?.lng ?? null,
          accuracy: pos?.accuracy ?? null,
          buildingId: buildingId ?? undefined,
        }),
      });
      const data = await res.json();
      router.push(`/f/${data.sightingId}`);
    } catch {
      // Camera or network hiccup — let them tap again rather than stranding
      // them on a dead button.
      setSubmitting(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onCapture}
      />
      <Primary onClick={() => inputRef.current?.click()} disabled={submitting}>
        {COPY.finder.shoot}
      </Primary>
    </>
  );
}

export default function FinderPage() {
  // The copy is rendered outside the Suspense boundary on purpose. This screen
  // is what a sticker on a wall resolves to, and the person reading it is
  // walking, often mid-conversation with someone else (DESIGN 19.8). A blank
  // first paint while the client boundary hydrates would spend the entire
  // budget the poster just bought.
  return (
    <Screen>
      <Heading>{COPY.finder.prompt}</Heading>
      <Body>{COPY.finder.action}</Body>
      <Body>{COPY.finder.efficacy}</Body>
      <p className="mt-4 text-sm text-[var(--color-muted)]">{COPY.finder.meta}</p>
      <Suspense fallback={null}>
        <FinderShoot />
      </Suspense>
    </Screen>
  );
}
