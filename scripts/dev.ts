// Starts everything for development: MongoDB in Docker, then Kran, Talang and the web app, all restarting on changes.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';

if (!process.env.MONGO_URL) {
  // The Docker version of the app uses the same ports.
  spawnSync('docker', ['compose', 'stop', 'talang', 'kran'], { stdio: 'ignore' });
  const db = spawnSync('docker', ['compose', 'up', '-d', '--wait', 'mongo'], { stdio: 'inherit' });
  if (db.status !== 0) {
    console.error('\nMongoDB didn’t start. Open Docker Desktop, wait until it says it is running, and try again.');
    process.exit(1);
  }
}
const node = (args: string[], port?: string): ChildProcess =>
  spawn(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...(port && { PORT: port }) } });

const running = [
  node(['--watch', '--watch-preserve-output', 'kran/main.ts'], '3202'),
  node(['--watch', '--watch-preserve-output', 'server/main.ts'], '3201'),
  node(['node_modules/vite/bin/vite.js', 'web']),
];
const stop = () => { for (const p of running) p.kill(); };
for (const p of running) p.once('exit', () => { stop(); process.exit(); });
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
