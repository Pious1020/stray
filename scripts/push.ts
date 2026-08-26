import { migrate } from '../lib/db';
import { assertServerNotRunning } from '../lib/db/guard';

assertServerNotRunning()
  .then(() => migrate())
  .then(() => {
    console.log('schema applied');
    process.exit(0);
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
