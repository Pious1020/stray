import { NextResponse } from 'next/server';
import { query } from '@/lib/db';

interface BuildingRow {
  id: string;
  name: string;
  aliases: string[];
  has_lost_and_found: boolean;
}

/** Feeds the finder's location-correction dropdown. */
export async function GET() {
  const buildings = await query<BuildingRow>(
    `SELECT id, name, aliases, has_lost_and_found
     FROM buildings WHERE campus_id = $1 ORDER BY name ASC`,
    ['default'],
  );
  return NextResponse.json({ buildings });
}
