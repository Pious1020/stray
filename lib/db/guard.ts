/**
 * Scripts and the server cannot share the embedded database.
 *
 * PGlite holds its directory in one process, and a second one opening it does
 * not fail politely — it aborts inside the wasm runtime and can leave the data
 * corrupt. The conflict that actually happens is a script run while the dev
 * server is up, so that is what this checks.
 *
 * It deliberately does not try to detect "another process has the directory".
 * An earlier version did, by way of a lockfile, and it broke `next dev`, which
 * forks worker processes that legitimately share one database.
 */
export async function assertServerNotRunning(port = Number(process.env.PORT ?? 3000)): Promise<void> {
  if (process.env.DATABASE_URL) return; // real Postgres handles concurrency itself

  const reachable = await fetch(`http://localhost:${port}/`, {
    signal: AbortSignal.timeout(700),
  })
    .then(() => true)
    .catch(() => false);

  if (reachable) {
    throw new Error(
      `A server is running on port ${port}, and it holds the embedded database.\n` +
        `Stop it before running this script, or set DATABASE_URL to use a real Postgres ` +
        `and run both at once.`,
    );
  }
}
