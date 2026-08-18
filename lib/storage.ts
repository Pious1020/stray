/**
 * Photo storage.
 *
 * Data URLs arrive from the camera, get written to disk, and are served back
 * through /api/photo. Deliberately boring: it works on a laptop with no
 * account anywhere. Swap the two functions for Vercel Blob before this runs on
 * anything with an ephemeral filesystem.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.join(process.cwd(), '.stray-data', 'uploads');

function ensure() {
  fs.mkdirSync(DIR, { recursive: true });
}

export function savePhoto(dataUrl: string): string {
  ensure();
  const match = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl);
  if (!match) throw new Error('expected a base64 image data URL');
  const ext = match[1]!.split('/')[1]!.replace('jpeg', 'jpg');
  const name = `${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}.${ext}`;
  fs.writeFileSync(path.join(DIR, name), Buffer.from(match[2]!, 'base64'));
  return `/api/photo/${name}`;
}

export function readPhoto(name: string): { body: Buffer; type: string } | null {
  const safe = path.basename(name);
  const file = path.join(DIR, safe);
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(safe).slice(1);
  return { body: fs.readFileSync(file), type: `image/${ext === 'jpg' ? 'jpeg' : ext}` };
}

/**
 * Read a stored photo back as a data URL.
 *
 * The model layer takes image content, not a URL it would have to fetch, and
 * during local development there is no publicly reachable origin to fetch
 * from anyway. Returns null rather than throwing so a caller can degrade.
 */
export function readPhotoAsDataUrl(photoUrl: string): string | null {
  const name = photoUrl.split('/').pop();
  if (!name) return null;
  const photo = readPhoto(name);
  if (!photo) return null;
  return `data:${photo.type};base64,${photo.body.toString('base64')}`;
}
