/**
 * Serves a stored photo back out. Never serves the hidden-side answer-key
 * photo to search — but that restriction lives with whoever renders search
 * results and chooses which URL to request; this route just returns bytes
 * for whatever name it's given.
 */
import { NextResponse } from 'next/server';
import { readPhoto } from '@/lib/storage';

export async function GET(_req: Request, context: { params: Promise<{ name: string }> }) {
  const { name } = await context.params;
  const photo = readPhoto(name);
  if (!photo) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return new NextResponse(new Uint8Array(photo.body), {
    headers: {
      'Content-Type': photo.type,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
