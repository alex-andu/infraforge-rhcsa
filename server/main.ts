/** InfraForge RHCSA server entry point. */
import fs from 'node:fs';
import path from 'node:path';
import ssh2 from 'ssh2';
import { loadConfig } from './config.ts';
import { loadContent } from './content/loader.ts';
import { openDb } from './db.ts';
import { LabEngine } from './lab/engine.ts';
import { buildApp } from './app.ts';
import { pino } from 'pino';

const { utils } = ssh2;

/** Loads the platform's lab SSH key, generating an ed25519 pair on first start. The private key never leaves the server. */
export function labKey(dataDir: string, file: string): { privateKey: string; publicKey: string } {
  const p = path.isAbsolute(file) ? file : path.join(dataDir, file);
  if (!fs.existsSync(p)) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const kp = utils.generateKeyPairSync('ed25519', { comment: 'infraforge-rhcsa-lab' });
    fs.writeFileSync(p, kp.private, { mode: 0o600 });
    fs.writeFileSync(`${p}.pub`, kp.public + '\n', { mode: 0o644 });
  }
  const privateKey = fs.readFileSync(p, 'utf8');
  const parsed = utils.parseKey(privateKey);
  if (parsed instanceof Error) throw new Error(`cannot read lab SSH key ${p}: ${parsed.message}`);
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  const publicKey = fs.existsSync(`${p}.pub`) ? fs.readFileSync(`${p}.pub`, 'utf8').trim() : `${key.type} ${key.getPublicSSH().toString('base64')} infraforge-rhcsa-lab`;
  return { privateKey, publicKey };
}

async function main() {
  const cfg = loadConfig();
  const content = loadContent();
  const errors = content.issues.filter((i) => i.level === 'error');
  if (errors.length) {
    for (const e of errors.slice(0, 40)) console.error(`content error: ${e.file}: ${e.message}`);
    throw new Error(`${errors.length} content errors; run npm run content:check`);
  }
  const db = openDb(cfg.dataDir);
  const key = labKey(cfg.dataDir, cfg.config.lab.ssh_key_file);
  const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
  const engine = new LabEngine(db, content, cfg, key, log);
  const real = await buildApp({ db, content, cfg, engine, logger: log });
  engine.start();
  if (engine.problems.length) for (const p of engine.problems) real.log.warn(`lab engine not configured: ${p}`);
  else real.log.info('lab engine configured');
  real.log.info(`content: ${content.lessons.size} lessons, ${content.labs.size} labs, ${content.examTasks.size} exam tasks, ${content.exams.size + content.generators.size} mock exams, ${content.commands.size} commands`);
  await real.listen({ host: cfg.config.server.host, port: cfg.config.server.port });
  const shutdown = async () => { engine.stop(); await real.close(); db.close(); process.exit(0); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('server/main.ts')) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
