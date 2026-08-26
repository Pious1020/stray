import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), '.stray-data');
if (fs.existsSync(dir)) {
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('cleared local database');
}
