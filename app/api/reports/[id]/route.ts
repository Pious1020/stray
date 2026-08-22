import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { type ParsedReport } from '@/lib/ai';
import { one, query } from '@/lib/db';
import { rankCandidates, retrieveCandidates, type CandidateRow } from '@/lib/matching';
import { currentUser } from '@/lib/session';

const ANON_REPORT_COOKIE = 'stray_anon_report';

interface ReportRow {
  id: string;
  user_id: string | null;
  anon_token: string | null;
  campus_id: string;
  raw_input: string;
  photo_url: string | null;
  category: string | null;
  color: string | null;
  brand: string | null;
  marks: unknown;
  building_ids: unknown;
  last_seen_text: string | null;
  lost_after: string | Date | null;
  lost_before: string | Date | null;
  embedding: string | number[] | null;
  active: boolean;
  notify_push: boolean;
  notify_email: boolean;
  closed_reason: string | null;
  created_at: string | Date;
}

type RouteContext = { params: Promise<{ id: string }> };

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((entry): entry is string => typeof entry === 'string');
  if (typeof value !== 'string') return [];

  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : [];
  } catch {
    return [];
  }
}

function timestamp(value: string | Date | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function vector(value: string | number[] | null): number[] {
  if (Array.isArray(value)) return value.filter((entry): entry is number => typeof entry === 'number');
  if (typeof value !== 'string') return [];

  const contents = value.trim().replace(/^\[/, '').replace(/\]$/, '');
  if (!contents) return [];
  return contents.split(',').map(Number).filter((entry) => Number.isFinite(entry));
}

function ownsReport(report: ReportRow, userId: string | null, anonToken: string | undefined): boolean {
  return report.user_id
    ? report.user_id === userId
    : Boolean(anonToken && report.anon_token && anonToken === report.anon_token);
}

function parsedReport(report: ReportRow): ParsedReport {
  return {
    category: report.category,
    color: report.color,
    brand: report.brand,
    marks: stringArray(report.marks),
    buildingIds: stringArray(report.building_ids),
    lastSeenText: report.last_seen_text,
    lostAfter: timestamp(report.lost_after),
    lostBefore: timestamp(report.lost_before),
    searchText: report.raw_input,
  };
}

async function resultsFor(report: ReportRow, parsed: ParsedReport) {
  const embedding = vector(report.embedding);
  if (!report.active || embedding.length === 0) return [];

  // Resolved here rather than threaded in: a reserved item must stay hidden on
  // every retrieval path, and a caller that forgets to pass the viewer would
  // silently expose it (DESIGN 16.5).
  const viewer = await currentUser();
  const candidates = await retrieveCandidates({
    embedding,
    campusId: report.campus_id,
    buildingIds: parsed.buildingIds,
    category: parsed.category,
    since: parsed.lostAfter ? new Date(parsed.lostAfter) : null,
    viewerId: viewer?.id ?? null,
  });
  return rankCandidates(parsed, candidates);
}

function publicReport(report: ReportRow) {
  return {
    id: report.id,
    user_id: report.user_id,
    campus_id: report.campus_id,
    raw_input: report.raw_input,
    photo_url: report.photo_url,
    category: report.category,
    color: report.color,
    brand: report.brand,
    marks: report.marks,
    building_ids: report.building_ids,
    last_seen_text: report.last_seen_text,
    lost_after: timestamp(report.lost_after),
    lost_before: timestamp(report.lost_before),
    active: report.active,
    notify_push: report.notify_push,
    notify_email: report.notify_email,
    closed_reason: report.closed_reason,
    created_at: timestamp(report.created_at) ?? report.created_at,
  };
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id: reportId } = await params;
  const report = await one<ReportRow>(
    `SELECT id, user_id, anon_token, campus_id, raw_input, photo_url,
            category, color, brand, marks, building_ids, last_seen_text,
            lost_after, lost_before, embedding::text AS embedding, active,
            notify_push, notify_email, closed_reason, created_at
     FROM lost_reports WHERE id = $1`,
    [reportId],
  );
  if (!report) return NextResponse.json({ error: true }, { status: 404 });

  const user = await currentUser();
  const jar = await cookies();
  if (!ownsReport(report, user?.id ?? null, jar.get(ANON_REPORT_COOKIE)?.value)) {
    return NextResponse.json({ error: true }, { status: 404 });
  }

  try {
    const parsed = parsedReport(report);
    const results = await resultsFor(report, parsed);
    return NextResponse.json({ report: publicReport(report), results });
  } catch (error) {
    console.error('[reports] failed to rank:', error);
    return NextResponse.json({ error: true }, { status: 500 });
  }
}
