import Link from 'next/link';
import type { ReactNode } from 'react';

export function Screen({ children, tight }: { children: ReactNode; tight?: boolean }) {
  return (
    <main className={`mx-auto w-full max-w-md px-5 ${tight ? 'py-8' : 'py-14'}`}>{children}</main>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <h1 className="text-2xl font-semibold tracking-tight text-balance">{children}</h1>;
}

export function Body({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-[15px] leading-relaxed text-[var(--color-muted)]">{children}</p>;
}

export function Primary({
  children,
  href,
  onClick,
  type = 'button',
  disabled,
}: {
  children: ReactNode;
  href?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
}) {
  const cls =
    'mt-6 flex w-full items-center justify-center rounded-2xl bg-[var(--color-ink)] px-6 py-4 text-base font-medium text-[var(--color-paper)] transition active:scale-[0.99] disabled:opacity-40';
  if (href) {
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  );
}

export function Secondary({
  children,
  href,
  onClick,
}: {
  children: ReactNode;
  href?: string;
  onClick?: () => void;
}) {
  const cls =
    'mt-3 flex w-full items-center justify-center rounded-2xl border border-[var(--color-line)] px-6 py-4 text-base transition active:scale-[0.99]';
  if (href) {
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

export function Quiet({ children, onClick, href }: { children: ReactNode; onClick?: () => void; href?: string }) {
  const cls = 'mt-4 block w-full text-center text-sm text-[var(--color-muted)] underline underline-offset-4';
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'good' }) {
  const tones = {
    neutral: 'bg-[var(--color-line)] text-[var(--color-muted)]',
    warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    good: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="mt-5 block">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

/**
 * The primary button's classes, exported for the places that need a real
 * `<button name value>` inside a plain form and so cannot use `<Primary>`.
 * Shared rather than copied: the last copy drifted out of sync with the theme
 * tokens and went invisible in dark mode.
 */
export const primaryClass =
  'flex w-full items-center justify-center rounded-2xl bg-[var(--color-ink)] px-6 py-4 text-base font-medium text-[var(--color-paper)] transition active:scale-[0.99]';

export const secondaryClass =
  'flex w-full items-center justify-center rounded-2xl border border-[var(--color-line)] px-6 py-4 text-base transition active:scale-[0.99]';

export const inputClass =
  'mt-2 w-full rounded-xl border border-[var(--color-line)] bg-transparent px-4 py-3 text-base outline-none focus:border-[var(--color-ink)]';
