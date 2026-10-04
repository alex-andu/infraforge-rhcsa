/**
 * Integration test of the lab lifecycle: orchestrator + real SSH executor + real scenario scripts + real grading +
 * terminal gateway over WebSocket, against a local sshd standing in for the lab VM, with a Proxmox test double.
 * Runs only when IFR_IT=1 (needs root, a local sshd on port 22 and a sudo-enabled "infraforge" user).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { openDb, type DB } from '../db.ts';
import { loadContent, CONTENT_DIR, type Content } from '../content/loader.ts';
import { LabEngine, labEnvironment } from './engine.ts';
import { labKey } from '../main.ts';
import { FakePve } from '../testing/fake-pve.ts';
import type { PveClient } from '../proxmox/client.ts';
import type { LoadedConfig } from '../config.ts';
import { buildApp } from '../app.ts';
import { createUser } from '../auth.ts';

const RUN = process.env.IFR_IT === '1';
const SHIMS: Record<string, string> = {
  systemctl: '#!/bin/bash\nif [ "$1" = is-system-running ]; then echo running; exit 0; fi\nif [ "$1" = reboot ]; then exit 0; fi\nexec /usr/bin/systemctl "$@"\n',
  hostnamectl: '#!/bin/bash\nif [ "$1" = set-hostname ]; then echo "$2" > /tmp/ifr-it-hostname; exit 0; fi\nexec /usr/bin/hostnamectl "$@"\n',
  'cloud-init': '#!/bin/bash\nexit 0\n',
  'systemd-run': '#!/bin/bash\nexit 0\n',
};

const LAB = `
id: IT-01
title: Integration test lab
version: 1
mode: assisted
level: foundation
minutes: 5
summary: test
objectives: [USERS-01]
skills: [users]
learning: [test]
topology:
  nodes:
    - { name: servera, template: rhel10-rhcsa-base, role: workstation }
setup:
  - component: it-file
    with: { path: /tmp/ifr-it/seed.txt, text: "seeded by {{servera.name}}" }
faults:
  - component: it-fault
    with: { path: /tmp/ifr-it/broken }
tasks:
  - id: file
    title: Create the report file
    description: Create /tmp/ifr-it/report.txt containing OK on {{servera.ip}}.
    hints: ["Think about echo.", "echo OK > /tmp/ifr-it/report.txt"]
    checks:
      - { type: file_contains, path: /tmp/ifr-it/report.txt, pattern: "^OK$" }
      - { type: file_contains, path: /tmp/ifr-it/seed.txt, pattern: "seeded by servera" }
      - { type: path_absent, path: /tmp/ifr-it/broken }
      - { type: user_exists, user: infraforge }
grading: { reboot: false, pass_score: 100 }
solution: echo OK
`;
const COMPONENTS = `
components:
  - id: it-file
    kind: setup
    title: write a file
    description: test
    params: { path: { type: path }, text: { type: string } }
    script: |
      mkdir -p "$(dirname {{path}})"
      printf '%s\\n' {{text}} > {{path}}
    verify: test -f {{path}}
  - id: it-fault
    kind: fault
    volatile: true
    title: create a broken marker
    description: test
    params: { path: { type: path } }
    script: touch {{path}}
    verify: test -e {{path}}
`;

async function until<T>(fn: () => T | undefined | false, ms = 60000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 200));
  }
}

describe.runIf(RUN)('lab engine lifecycle (local sshd)', () => {
  let dir: string; let db: DB; let content: Content; let engine: LabEngine; let pve: FakePve; let cfg: LoadedConfig;
  const created: string[] = [];

  beforeAll(() => {
    for (const [n, body] of Object.entries(SHIMS)) { const p = `/usr/local/sbin/${n}`; if (!fs.existsSync(p)) { fs.writeFileSync(p, body, { mode: 0o755 }); created.push(p); } }
    fs.rmSync('/tmp/ifr-it', { recursive: true, force: true });
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ifr-it-'));
    const cdir = path.join(dir, 'content');
    fs.mkdirSync(path.join(cdir, 'labs'), { recursive: true });
    fs.mkdirSync(path.join(cdir, 'components'), { recursive: true });
    for (const f of ['objectives.yaml', 'skills.yaml', 'templates.yaml']) fs.copyFileSync(path.join(CONTENT_DIR, f), path.join(cdir, f));
    fs.writeFileSync(path.join(cdir, 'curriculum.yaml'), 'course: { id: rhcsa, title: t, exam: EX200, summary: s }\nmodules:\n  - { id: M01, number: 1, title: t, summary: s, lessons: [{ id: x, title: x, planned: true }] }\n');
    fs.writeFileSync(path.join(cdir, 'labs', 'it.yaml'), LAB);
    fs.writeFileSync(path.join(cdir, 'components', 'it.yaml'), COMPONENTS);
    content = loadContent(cdir);
    expect(content.issues.filter((i) => i.level === 'error')).toEqual([]);
    const key = labKey(dir, 'lab_key');
    fs.mkdirSync('/home/infraforge/.ssh', { recursive: true, mode: 0o700 });
    fs.writeFileSync('/home/infraforge/.ssh/authorized_keys', key.publicKey + '\n', { mode: 0o600 });
    fs.chownSync('/home/infraforge/.ssh', ...ids('infraforge'));
    fs.chownSync('/home/infraforge/.ssh/authorized_keys', ...ids('infraforge'));
    cfg = {
      file: 'test', dataDir: dir, labProblems: [], secrets: { pveTokenSecret: 'x' },
      config: {
        server: { host: '127.0.0.1', port: 0, data_dir: dir, session_ttl_hours: 1, secure_cookies: false, trust_proxy: false },
        proxmox: { api_url: 'https://pve.invalid:8006', token_id: 'infraforge@pve!labs', verify_tls: true, node: 'pve', storage: 'local-lvm', pool: 'labs', vmid_min: 9100, vmid_max: 9110, clone_mode: 'linked', disk_bus: 'scsi', templates: { 'rhel10-rhcsa-base': 9000 }, console: { enabled: false } },
        lab: { admin_user: 'infraforge', ssh_key_file: 'lab_key', networks: { lab: { bridge: 'vmbr1', cidr: '127.0.0.0/24', gateway: '127.0.0.254', dns: ['127.0.0.53'], domain: 'lab.example.com', pool_start: '127.0.0.10', pool_end: '127.0.0.20', model: 'virtio' } }, internet: false, max_instances: 2, default_expiry_minutes: 60, ready_timeout_seconds: 30, reboot_timeout_seconds: 15, reset_strategy: 'snapshot', memory_reserve_mib: 1024 },
      },
    };
    db = openDb(':memory:');
    createUser(db, 'alex', 'Alex', 'correct-horse-battery', 'admin');
    pve = new FakePve([9000]);
    const quiet = { info: () => {}, warn: () => {}, error: (o: object, m: string) => console.error(m, o) };
    engine = new LabEngine(db, content, cfg, key, quiet, pve as unknown as PveClient);
  });
  afterAll(() => { for (const p of created) fs.rmSync(p, { force: true }); fs.rmSync('/tmp/ifr-it', { recursive: true, force: true }); });

  function ids(user: string): [number, number] {
    const line = fs.readFileSync('/etc/passwd', 'utf8').split('\n').find((l) => l.startsWith(`${user}:`))!;
    const f = line.split(':');
    return [Number(f[2]), Number(f[3])];
  }

  let instanceId = '';
  it('provisions, prepares and reaches ready', async () => {
    const env = labEnvironment(content.labs.get('IT-01')!);
    expect(engine.blockers(env)).toEqual([]);
    instanceId = await engine.createLab(1, env);
    const inst = await until(() => { const i = engine.instance(instanceId)!; if (i.state === 'error') throw new Error(i.error!); return i.state === 'ready' && i; });
    expect(inst.has_snapshot).toBe(1);
    // it-fault is volatile, so the Reset baseline includes memory.
    expect(pve.calls).toEqual(expect.arrayContaining(['clone 9000->9100', 'config 9100', 'start 9100', 'snapshot 9100 vmstate']));
    const node = engine.nodes(instanceId)[0];
    expect(node.ip).toBe('127.0.0.10');
    expect(fs.readFileSync('/tmp/ifr-it/seed.txt', 'utf8')).toBe('seeded by servera\n');
    expect(fs.existsSync('/tmp/ifr-it/broken')).toBe(true);
    expect(fs.readFileSync('/tmp/ifr-it-hostname', 'utf8').trim()).toBe('servera.lab.example.com');
    expect(fs.readFileSync('/etc/hosts', 'utf8')).toContain('127.0.0.10 servera.lab.example.com servera');
    // cloud-init values passed to Proxmox
    const cfgSent = pve.vmsById.get(9100)!.config;
    expect(cfgSent.ipconfig0).toBe('ip=127.0.0.10/24,gw=127.0.0.254');
    expect(String(cfgSent.sshkeys)).toMatch(/^ssh-ed25519%20/);
    expect(cfgSent.tags).toBe(`infraforge;ifr-${instanceId.slice(0, 6)}`);
  });

  it('refuses a second environment for the same user', async () => {
    const env = labEnvironment(content.labs.get('IT-01')!);
    expect(await engine.createLab(1, env)).toBe(instanceId);
  });

  it('grades the real state and records a failed attempt', async () => {
    engine.gradeLab(instanceId);
    const inst = await until(() => { const i = engine.instance(instanceId)!; return ['passed', 'failed', 'error'].includes(i.state) && i; });
    expect(inst.state).toBe('failed');
    const att = db.prepare('SELECT * FROM lab_attempts WHERE instance_id = ? AND score IS NOT NULL').get(instanceId) as { score: number; report: string };
    const report = JSON.parse(att.report);
    const checks = report.final[0].checks.map((c: { id: string; pass: boolean }) => [c.id, c.pass]);
    expect(checks).toEqual([['file-contains-1', false], ['file-contains-2', true], ['path-absent-3', false], ['user-exists-4', true]]);
    expect(att.score).toBe(50);
  });

  it('reveals hints progressively and counts them', () => {
    const h1 = engine.revealHint(instanceId, 1, 'file');
    expect(h1).toMatchObject({ level: 1, remaining: 1 });
    engine.revealHint(instanceId, 1, 'file');
    expect(() => engine.revealHint(instanceId, 1, 'file')).toThrow(/deja afișate/);
    expect(engine.instance(instanceId)!.hints_used).toBe(2);
  });

  it('passes once the learner fixes the system', async () => {
    fs.writeFileSync('/tmp/ifr-it/report.txt', 'OK\n');
    fs.rmSync('/tmp/ifr-it/broken');
    engine.gradeLab(instanceId);
    const inst = await until(() => { const i = engine.instance(instanceId)!; return ['passed', 'failed', 'error'].includes(i.state) && i; });
    expect(inst.state).toBe('passed');
    const rows = db.prepare('SELECT score, passed, hints_used FROM lab_attempts WHERE instance_id = ? AND score IS NOT NULL ORDER BY id').all(instanceId) as { score: number; passed: number; hints_used: number }[];
    expect(rows.map((r) => r.score)).toEqual([50, 100]);
    expect(rows[1].hints_used).toBe(2);
  });

  it('reports a reboot that never completes as a persistence failure', async () => {
    engine.gradeLab(instanceId, { reboot: true });
    const inst = await until(() => { const i = engine.instance(instanceId)!; return ['passed', 'failed', 'error'].includes(i.state) && i; }, 90000);
    expect(inst.state).toBe('failed');
    const att = db.prepare('SELECT report, persistence_ok, reboot_tested FROM lab_attempts WHERE instance_id = ? AND score IS NOT NULL ORDER BY id DESC').get(instanceId) as { report: string; persistence_ok: number; reboot_tested: number };
    const report = JSON.parse(att.report);
    expect(att.reboot_tested).toBe(1);
    expect(att.persistence_ok).toBe(0);
    expect(report.reboot.error).toMatch(/nu a revenit/);
  }, 120000);

  it('serves a working browser terminal over WebSocket', async () => {
    const app = await buildApp({ db, content, cfg, engine, webDir: '/nonexistent' });
    await app.listen({ host: '127.0.0.1', port: 0 });
    const port = (app.server.address() as { port: number }).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alex', password: 'correct-horse-battery' }) });
    const cookie = res.headers.get('set-cookie')!.split(';')[0];
    const out = await new Promise<string>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/terminal/${instanceId}/servera?cols=100&rows=30`, { headers: { cookie } });
      let buf = '';
      const t = setTimeout(() => { ws.close(); reject(new Error(`no output: ${buf}`)); }, 20000);
      ws.on('message', (m) => {
        const msg = JSON.parse(m.toString());
        if (msg.t === 's' && msg.d === 'connected') ws.send(JSON.stringify({ t: 'i', d: 'echo "id=$(id -un) sum=$((40+2))"\r' }));
        if (msg.t === 'o') buf += msg.d;
        if (msg.t === 'x') { clearTimeout(t); reject(new Error(msg.d)); }
        if (/id=root sum=42/.test(buf)) { clearTimeout(t); ws.close(); resolve(buf); }
      });
    });
    expect(out).toContain('id=root sum=42');
    // Unauthenticated sockets are refused.
    const denied = await new Promise<string>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/terminal/${instanceId}/servera`);
      ws.on('message', (m) => resolve(JSON.parse(m.toString()).d));
    });
    expect(denied).toMatch(/Nu ești autentificat/);
    await app.close();
  });

  it('resets from the baseline snapshot', async () => {
    engine.resetLab(instanceId);
    const inst = await until(() => { const i = engine.instance(instanceId)!; if (i.state === 'error') throw new Error(i.error!); return i.state === 'ready' && i.reset_count === 1 && i; });
    expect(inst.hints_used).toBe(0);
    expect(pve.calls).toContain('rollback 9100');
  });

  it('destroys the VMs and releases VMID and address', async () => {
    engine.destroyLab(instanceId);
    await until(() => engine.instance(instanceId)!.state === 'destroyed');
    expect(pve.vmsById.has(9100)).toBe(false);
    expect(engine.nodes(instanceId)[0].vmid).toBeNull();
    expect(await engine.orphans()).toEqual([]);
  });
});
