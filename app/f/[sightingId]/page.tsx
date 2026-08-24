'use client';

/**
 * The confirmation screen. Everything here is optional enrichment on a
 * sighting that is already saved (DESIGN 9.2) — the closing line renders
 * immediately and unconditionally, then the rest fills in as the async
 * enrichment pass (see the enrich route) lands.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { COPY } from '@/lib/copy';
import { Screen, Heading, Body, Primary, Secondary, Quiet, Badge, Field, inputClass } from '@/components/ui';

interface SightingState {
  id: string;
  enriched: boolean;
  disposition: string;
  riskLevel: 'normal' | 'high';
  hasHiddenPhoto: boolean;
  buildingId: string | null;
  buildingName: string | null;
  floor: string | null;
  landmark: string | null;
  deskUpgradeMinutes: number | null;
  buildings: { id: string; name: string }[];
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function SightingConfirmPage() {
  const { sightingId } = useParams<{ sightingId: string }>();
  const [s, setS] = useState<SightingState | null>(null);
  const [showBuildingPicker, setShowBuildingPicker] = useState(false);
  const [securityText, setSecurityText] = useState('');
  const [hiddenSkipped, setHiddenSkipped] = useState(false);
  const [email, setEmail] = useState('');
  const [emailSaved, setEmailSaved] = useState(false);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const pollCount = useRef(0);

  const load = useCallback(async () => {
    const res = await fetch(`/api/sightings/${sightingId}`);
    if (!res.ok) return null;
    const data: SightingState = await res.json();
    setS(data);
    return data;
  }, [sightingId]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function tick() {
      const data = await load();
      pollCount.current += 1;
      // "Done" already rendered — this only fills in the optional bits below
      // it. Give up after a couple of minutes if the model stalls; nothing
      // downstream depends on this poll succeeding.
      if (!cancelled && (!data || !data.enriched) && pollCount.current < 40) {
        timer = setTimeout(tick, 3000);
      }
    }
    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [load]);

  async function patch(body: Record<string, unknown>) {
    await fetch(`/api/sightings/${sightingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  async function setDisposition(disposition: string) {
    setS((prev) => (prev ? { ...prev, disposition } : prev));
    await patch({ disposition });
  }

  async function correctBuilding(buildingId: string, name: string) {
    setS((prev) => (prev ? { ...prev, buildingId, buildingName: name, floor: null } : prev));
    setShowBuildingPicker(false);
    await patch({ buildingId });
  }

  async function saveSecurityLastSeen() {
    if (!securityText.trim()) return;
    await patch({ disposition: 'to_security', landmark: securityText.trim() });
  }

  async function onHiddenPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const photo = await fileToDataUrl(file);
    await patch({ hiddenPhoto: photo });
    setS((prev) => (prev ? { ...prev, hasHiddenPhoto: true } : prev));
  }

  async function saveEmail() {
    if (!email.trim()) return;
    await patch({ email: email.trim() });
    setEmailSaved(true);
  }

  const place = s?.buildingName ? `${s.buildingName}${s.floor ? `, ${s.floor}` : ''}` : (s?.landmark ?? null);

  return (
    <Screen>
      <Heading>{COPY.finder.done}</Heading>
      <Body>{COPY.finder.doneSub}</Body>

      {s && s.riskLevel !== 'high' && place && (
        <div className="mt-6 flex items-center gap-3">
          <Badge>{COPY.finder.locationChip(place)}</Badge>
          <button
            type="button"
            className="text-sm text-[var(--color-muted)] underline underline-offset-4"
            onClick={() => setShowBuildingPicker((v) => !v)}
          >
            {COPY.finder.locationWrong}
          </button>
        </div>
      )}

      {showBuildingPicker && s && (
        <select
          className={inputClass}
          defaultValue=""
          onChange={(e) => {
            const b = s.buildings.find((x) => x.id === e.target.value);
            if (b) correctBuilding(b.id, b.name);
          }}
        >
          <option value="" disabled>
            —
          </option>
          {s.buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}

      {/* High risk: no in-place/handed-in choice, no location reveal — the
          destination is a staffed desk that runs its own ID check (DESIGN 12.5). */}
      {s && s.riskLevel === 'high' ? (
        <div className="mt-8">
          <Heading>{COPY.finder.securityHeading}</Heading>
          <Body>{COPY.finder.securityBody}</Body>
          <Field label={COPY.finder.securityLastSeen}>
            <input
              className={inputClass}
              value={securityText}
              onChange={(e) => setSecurityText(e.target.value)}
              onBlur={saveSecurityLastSeen}
            />
          </Field>
        </div>
      ) : (
        s && (
          <div className="mt-8">
            <p className="text-sm font-medium">{COPY.finder.dispositionPrompt}</p>
            <Primary onClick={() => setDisposition('in_place')}>{COPY.finder.leftIt}</Primary>
            <Secondary onClick={() => setDisposition('handed_in')}>{COPY.finder.handedIn}</Secondary>
            {/* Only when the desk is genuinely close — a desk eight minutes
                away reminds people why they did not want responsibility
                (DESIGN 19.8). */}
            {s.deskUpgradeMinutes != null && (
              <p className="mt-3 text-sm text-[var(--color-muted)]">
                {COPY.finder.deskUpgrade(s.deskUpgradeMinutes)}
              </p>
            )}
          </div>
        )
      )}

      {s && s.riskLevel !== 'high' && !s.hasHiddenPhoto && !hiddenSkipped && (
        <div className="mt-8">
          <p className="text-sm font-medium">{COPY.finder.hiddenPhotoPrompt}</p>
          <Body>{COPY.finder.hiddenPhotoWhy}</Body>
          <input
            ref={hiddenInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={onHiddenPhoto}
          />
          <Secondary onClick={() => hiddenInputRef.current?.click()}>{COPY.finder.shoot}</Secondary>
          <Quiet onClick={() => setHiddenSkipped(true)}>{COPY.finder.hiddenPhotoSkip}</Quiet>
        </div>
      )}

      {!emailSaved && (
        <>
        <p className="mt-8 text-[15px] text-[var(--color-muted)]">{COPY.finder.emailOffer}</p>
        <Field label={COPY.finder.emailLabel}>
          <input
            className={inputClass}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={saveEmail}
          />
        </Field>
        </>
      )}
    </Screen>
  );
}
