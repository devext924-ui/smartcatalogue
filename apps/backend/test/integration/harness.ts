import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

export interface EmbeddedDb {
  port: number;
  adminUrl: string;
  stop: () => Promise<void>;
}

/** Ask the OS for a currently-free TCP port. */
async function getFreePort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        const { port } = address;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error('Could not acquire a free port.')));
      }
    });
  });
}

/**
 * Boots a throwaway PostgreSQL cluster using embedded-postgres — a real
 * Postgres binary, no Docker/daemon required — on an ephemeral port with a
 * temp data dir that is deleted on stop. This lets the RLS tests run anywhere
 * (local machine or CI) with zero infrastructure.
 */
export async function startEmbeddedDb(): Promise<EmbeddedDb> {
  const port = await getFreePort();
  const databaseDir = mkdtempSync(path.join(os.tmpdir(), 'smartcat-pg-'));

  const pg = new EmbeddedPostgres({
    databaseDir,
    port,
    user: 'postgres',
    password: 'postgres',
    persistent: false,
    onLog: () => undefined,
    onError: () => undefined,
  });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase('smartcatalogue');

  return {
    port,
    adminUrl: `postgres://postgres:postgres@localhost:${port}/smartcatalogue`,
    stop: async () => {
      await pg.stop();
      rmSync(databaseDir, { recursive: true, force: true });
    },
  };
}
