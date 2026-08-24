import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { currentUser, signIn, SESSION_COOKIE } from '@/lib/session';
import { one } from '@/lib/db';
import { COPY } from '@/lib/copy';
import { Screen, Heading, Body, Primary, Field, inputClass } from '@/components/ui';
import { ClaimForm } from './claim-form';

interface ItemRow {
  id: string;
  risk_level: string;
}

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export default async function ClaimPage({ params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params;

  const item = await one<ItemRow>(`SELECT id, risk_level FROM items WHERE id = $1`, [itemId]);
  if (!item) notFound();

  // High-risk items never get a challenge and never get a location reveal —
  // the destination is a staffed desk that runs its own ID check, which
  // removes the risk rather than managing it (DESIGN 12.5). item.highRiskBody
  // is the loser-facing counterpart to finder.securityBody: same policy,
  // told from the claimant's side.
  if (item.risk_level === 'high') {
    return (
      <Screen>
        <Heading>{COPY.item.highRiskHeading}</Heading>
        <Body>{COPY.item.highRiskBody}</Body>
      </Screen>
    );
  }

  const user = await currentUser();

  if (!user) {
    // Inline sign-in — no password, open registration (DESIGN 12.1). A
    // server action so the cookie can be set directly with SESSION_COOKIE.
    async function signInAction(formData: FormData) {
      'use server';
      const email = String(formData.get('email') ?? '').trim();
      if (!email) return;
      const { token } = await signIn(email);
      const jar = await cookies();
      jar.set(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: SESSION_MAX_AGE_SECONDS,
        path: '/',
      });
    }

    return (
      <Screen>
        <Heading>{COPY.auth.heading}</Heading>
        <Body>{COPY.auth.body}</Body>
        <form action={signInAction}>
          <Field label={COPY.auth.emailLabel}>
            <input name="email" type="email" required className={inputClass} />
          </Field>
          <Primary type="submit">{COPY.auth.cta}</Primary>
        </form>
      </Screen>
    );
  }

  // The check protects the claimant's property from other claimants, not
  // their honesty — a rejection under the wrong framing reads as "the
  // machine thinks you are lying about your own possessions" (DESIGN 19.4).
  return (
    <Screen>
      <Heading>{COPY.claim.heading}</Heading>
      <Body>{COPY.claim.body}</Body>
      <Body>{COPY.claim.body2}</Body>
      <ClaimForm itemId={item.id} />
    </Screen>
  );
}
