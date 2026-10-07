/**
 * Lab Orchestrator. Owns the lifecycle of lab and mock-exam environments on Proxmox:
 *   createLab → (provision: clone, configure, start, wait) → prepareLab (facts, hostname, scenario, faults, baseline
 *   snapshot) → ready/running → gradeLab (live checks, reboot, persistence checks) → passed/failed
 *   resetLab (snapshot rollback or recreate) · destroyLab (stop + purge) · reaper (expiry, interrupted jobs, orphans)
 * Every operation runs asynchronously; the API returns at once and the UI follows `state` and `stage`.
 */
import crypto from 'node:crypto';
import type { DB } from '../db.ts';
import { tx } from '../db.ts';
import type { Content } from '../content/loader.ts';
import type { LoadedConfig, TNetworkConfig } from '../config.ts';
import type { TLab, TMockExam, TTask, TTemplateProfile } from '../../shared/schema.ts';
import { PveClient, PveError, sleep } from '../proxmox/client.ts';
import { allocateIps, allocateVmids, prefixOf, validateNetwork } from './ipam.ts';
import { AgentExecutor, ChannelError, FallbackExecutor, SshExecutor, connectSsh, tcpOpen, type Executor } from './executor.ts';
import { renderComponent, resolveFactsLenient, shq, ScenarioError, type Facts } from './shell.ts';
import { grade, type GradeReport } from '../grading/grader.ts';
import { resolveExam } from '../exams.ts';

export type LabState = 'pending' | 'provisioning' | 'preparing' | 'ready' | 'running' | 'grading' | 'passed' | 'failed' | 'resetting' | 'destroying' | 'destroyed' | 'error';
export const ACTIVE_STATES: LabState[] = ['pending', 'provisioning', 'preparing', 'ready', 'running', 'grading', 'passed', 'failed', 'resetting', 'error'];
const WORKABLE: LabState[] = ['ready', 'running', 'passed', 'failed'];
/** Romanian state names for messages shown to the learner. */
export const STATE_RO: Record<LabState, string> = { pending: 'în așteptare', provisioning: 'de creare', preparing: 'de pregătire', ready: 'pregătit', running: 'în lucru', grading: 'de evaluare', passed: 'promovat', failed: 'nepromovat', resetting: 'de resetare', destroying: 'de ștergere', destroyed: 'șters', error: 'de eroare' };

export interface Logger { info(o: object, msg: string): void; warn(o: object, msg: string): void; error(o: object, msg: string): void }

/** What the engine needs from a lab or a mock exam. */
export interface Environment {
  kind: 'lab' | 'exam';
  id: string;
  title: string;
  version: number;
  mode: string;
  topology: TLab['topology'];
  requires: ('console' | 'repo' | 'internet')[];
  setup: TLab['setup'];
  faults: TLab['faults'];
  tasks: TTask[];
  passScore: number;
  reboot: boolean;
  /** Mock exams: working time in minutes. */
  minutes?: number;
  expiryMinutes?: number;
}

export function labEnvironment(l: TLab): Environment {
  return { kind: 'lab', id: l.id, title: l.title, version: l.version, mode: l.mode, topology: l.topology, requires: l.requires, setup: l.setup, faults: l.faults, tasks: l.tasks, passScore: l.grading.pass_score, reboot: l.grading.reboot, expiryMinutes: l.expiry_minutes };
}
export function examEnvironment(e: TMockExam): Environment {
  return { kind: 'exam', id: e.id, title: e.title, version: e.version, mode: 'exam', topology: e.topology, requires: e.requires, setup: e.setup, faults: e.faults, tasks: e.tasks, passScore: e.pass_score, reboot: true, minutes: e.minutes, expiryMinutes: e.minutes + 60 };
}

export interface InstanceRow {
  id: string; user_id: number; kind: 'lab' | 'exam'; ref_id: string; ref_version: number; state: LabState; stage: string | null; error: string | null;
  network: string; created_at: number; updated_at: number; ready_at: number | null; expires_at: number | null; destroyed_at: number | null;
  reset_count: number; hints_used: number; has_snapshot: number; current_attempt: number | null;
}
export interface NodeRow { instance_id: string; name: string; vmid: number | null; pve_node: string | null; ip: string | null; template: string; facts: string }

export class LabError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const SNAPSHOT = 'ifr-baseline';
const now = () => Date.now();

export class LabEngine {
  readonly pve: PveClient | null;
  private busy = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  readonly problems: string[];

  constructor(private db: DB, private content: Content, private cfg: LoadedConfig, private sshKey: { privateKey: string; publicKey: string }, private log: Logger, pve?: PveClient | null) {
    this.problems = [...cfg.labProblems];
    for (const [name, n] of Object.entries(cfg.config.lab.networks)) this.problems.push(...validateNetwork(name, n));
    const p = cfg.config.proxmox;
    this.pve = pve !== undefined ? pve : (p && cfg.secrets.pveTokenSecret && this.problems.length === 0
      ? new PveClient({ apiUrl: p.api_url, tokenId: p.token_id, tokenSecret: cfg.secrets.pveTokenSecret, verifyTls: p.verify_tls, caFile: p.ca_file })
      : null);
  }

  get configured() { return this.pve !== null && this.problems.length === 0; }
  private get px() { return this.cfg.config.proxmox!; }
  private get labCfg() { return this.cfg.config.lab; }

  // ------------------------------------------------------------------ status & capability
  async status() {
    const base = {
      configured: this.configured,
      problems: this.problems,
      consoleEnabled: !!this.px?.console.enabled && !!this.cfg.secrets.pveConsolePassword,
      repoConfigured: !!this.labCfg.repo_base_url,
      internetEnabled: this.labCfg.internet,
      maxInstances: this.labCfg.max_instances,
      templates: this.px ? Object.keys(this.px.templates) : [],
    };
    if (!this.pve) return { ...base, reachable: false, version: null as string | null, error: null as string | null };
    try {
      const v = await this.pve.version();
      return { ...base, reachable: true, version: `${v.version}${v.release ? ` (${v.release})` : ''}`, error: null };
    } catch (e) {
      return { ...base, reachable: false, version: null, error: (e as Error).message };
    }
  }

  /** Capabilities beyond SSH that this server can give a lab (see Requirement). */
  capabilities(): Set<string> {
    const out = new Set<string>();
    if (this.labCfg.repo_base_url) out.add('repo');
    if (this.labCfg.internet) out.add('internet');
    if (this.px?.console.enabled && this.cfg.secrets.pveConsolePassword) out.add('console');
    return out;
  }

  /** Reasons a given environment cannot run here (missing template mapping, repo, console). Empty when runnable. */
  blockers(env: Environment): string[] {
    const out: string[] = [];
    if (!this.configured) out.push('Motorul de laborator nu este configurat (vezi Setări → Infrastructura de laborator).');
    for (const n of env.topology.nodes) if (this.px && this.px.templates[n.template] === undefined) out.push(`Niciun șablon Proxmox nu este asociat profilului "${n.template}" (proxmox.templates).`);
    if (!this.labCfg.networks[env.topology.network]) out.push(`Rețeaua de laborator "${env.topology.network}" nu este definită în lab.networks.`);
    if (env.requires.includes('repo') && !this.labCfg.repo_base_url) out.push('Acest laborator are nevoie de o oglindă locală a depozitelor de pachete (lab.repo_base_url nu este setat).');
    if (env.requires.includes('internet') && !this.labCfg.internet) out.push('Acest laborator are nevoie de acces la internet din mașinile de laborator (lab.internet nu este activat).');
    if (env.requires.includes('console') && !(this.px?.console.enabled && this.cfg.secrets.pveConsolePassword)) out.push('Acest laborator are nevoie de consola serială Proxmox (proxmox.console nu este activată).');
    return out;
  }

  // ------------------------------------------------------------------ db helpers
  instance(id: string): InstanceRow | undefined { return this.db.prepare('SELECT * FROM lab_instances WHERE id = ?').get(id) as unknown as InstanceRow | undefined; }
  nodes(id: string): NodeRow[] { return this.db.prepare('SELECT * FROM lab_nodes WHERE instance_id = ? ORDER BY rowid').all(id) as unknown as NodeRow[]; }
  environmentFor(row: Pick<InstanceRow, 'kind' | 'ref_id'>): Environment {
    if (row.kind === 'exam') { const e = resolveExam(this.content, this.db, row.ref_id); if (!e) throw new LabError(`examenul de probă ${row.ref_id} nu mai există`, 404); return examEnvironment(e); }
    const l = this.content.labs.get(row.ref_id);
    if (!l) throw new LabError(`laboratorul ${row.ref_id} nu mai există`, 404);
    return labEnvironment(l);
  }
  private setState(id: string, state: LabState, stage: string | null, error: string | null = null) {
    this.db.prepare('UPDATE lab_instances SET state = ?, stage = ?, error = ?, updated_at = ? WHERE id = ?').run(state, stage, error, now(), id);
    this.event(id, error ? 'error' : 'info', `${state}${stage ? `: ${stage}` : ''}${error ? ` — ${error}` : ''}`);
  }
  private stage(id: string, stage: string) {
    this.db.prepare('UPDATE lab_instances SET stage = ?, updated_at = ? WHERE id = ?').run(stage, now(), id);
    this.event(id, 'info', stage);
  }
  event(id: string, level: 'info' | 'warn' | 'error', message: string, data?: object) {
    this.db.prepare('INSERT INTO lab_events (instance_id, at, level, message, data) VALUES (?, ?, ?, ?, ?)').run(id, now(), level, message, data ? JSON.stringify(data) : null);
    const vmids = this.nodes(id).map((n) => n.vmid).filter(Boolean);
    this.log[level]({ instance: id, vmids, ...data }, message);
  }
  events(id: string, limit = 200) {
    return this.db.prepare('SELECT at, level, message, data FROM lab_events WHERE instance_id = ? ORDER BY id DESC LIMIT ?').all(id, limit);
  }

  /** Serialises operations per instance and runs them in the background. */
  private runJob(id: string, what: string, fn: () => Promise<void>) {
    if (this.busy.has(id)) throw new LabError('O altă operație rulează deja pe acest mediu de laborator.', 409);
    this.busy.add(id);
    void (async () => {
      try { await fn(); } catch (e) {
        const msg = (e as Error).message;
        this.log.error({ instance: id, err: msg }, `${what} failed`);
        this.setState(id, 'error', `${what} a eșuat`, msg);
      } finally { this.busy.delete(id); }
    })();
  }
  isBusy(id: string) { return this.busy.has(id); }

  // ------------------------------------------------------------------ create / provision / prepare
  async createLab(userId: number, env: Environment): Promise<string> {
    const blockers = this.blockers(env);
    if (blockers.length) throw new LabError(blockers.join(' '), 409);
    const existing = this.db.prepare(`SELECT id, ref_id, kind FROM lab_instances WHERE user_id = ? AND state NOT IN ('destroyed') AND state NOT IN ('destroying')`).all(userId) as { id: string; ref_id: string; kind: string }[];
    const same = existing.find((x) => x.ref_id === env.id && x.kind === env.kind);
    if (same) return same.id;
    if (existing.length) throw new LabError(`Ai deja un mediu activ (${existing.map((x) => x.ref_id).join(', ')}). Șterge-l înainte să pornești altul, ca să nu se adune VM-uri de laborator.`, 409);
    const active = (this.db.prepare(`SELECT COUNT(*) AS n FROM lab_instances WHERE state NOT IN ('destroyed')`).get() as { n: number }).n;
    if (active >= this.labCfg.max_instances) throw new LabError(`Capacitate atinsă: ${active} medii de laborator sunt active (lab.max_instances = ${this.labCfg.max_instances}).`, 409);

    // Memory guard against the target node.
    const need = env.topology.nodes.reduce((s, n) => s + (n.memory_mib ?? this.template(n.template).memory_mib), 0);
    try {
      const st = await this.pve!.nodeStatus(this.px.node);
      // MemFree leaves out reclaimable page cache; use what the node can actually hand out (PVE 9 reports
      // `available`; older versions report `used` as total minus available).
      const freeMib = (st.memory.available ?? st.memory.total - st.memory.used) / 1048576;
      if (freeMib - need < this.labCfg.memory_reserve_mib) throw new LabError(`Memorie insuficientă pe ${this.px.node}: ${Math.round(freeMib)} MiB liberi, laboratorul are nevoie de ${need} MiB plus o rezervă de ${this.labCfg.memory_reserve_mib} MiB.`, 409);
    } catch (e) {
      if (e instanceof LabError) throw e;
      throw new LabError(`Capacitatea nu poate fi verificată în Proxmox: ${(e as Error).message}`, 502);
    }

    const id = crypto.randomBytes(6).toString('hex');
    const t = now();
    tx(this.db, () => {
      this.db.prepare(`INSERT INTO lab_instances (id, user_id, kind, ref_id, ref_version, state, stage, network, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', 'În așteptare', ?, ?, ?)`)
        .run(id, userId, env.kind, env.id, env.version, env.topology.network, t, t);
      for (const n of env.topology.nodes) this.db.prepare('INSERT INTO lab_nodes (instance_id, name, template) VALUES (?, ?, ?)').run(id, n.name, n.template);
    });
    this.event(id, 'info', `creat pentru ${env.kind === 'exam' ? 'examenul' : 'laboratorul'} ${env.id} v${env.version}`);
    this.runJob(id, 'Crearea mediului', async () => { await this.provision(id, env); await this.prepare(id, env); await this.markReady(id, env, true); });
    return id;
  }

  private template(id: string): TTemplateProfile {
    const t = this.content.templates.get(id);
    if (!t) throw new LabError(`profil de șablon necunoscut: ${id}`);
    return t;
  }
  private network(name: string): TNetworkConfig {
    const n = this.labCfg.networks[name];
    if (!n) throw new LabError(`rețeaua de laborator ${name} nu este configurată`);
    return n;
  }

  private async provision(id: string, env: Environment) {
    const pve = this.pve!;
    const net = this.network(env.topology.network);
    this.setState(id, 'provisioning', 'Se creează mediul…');

    // Allocate VMIDs and addresses atomically against the database and what Proxmox already holds.
    const vms = await pve.vms();
    const spareCount = (n: Environment['topology']['nodes'][number]) => (n.nics ?? this.template(n.template).nics) - 1;
    const alloc = tx(this.db, () => {
      const usedIds = new Set<number>(vms.map((v) => v.vmid));
      for (const r of this.db.prepare('SELECT vmid FROM lab_nodes WHERE vmid IS NOT NULL').all() as { vmid: number }[]) usedIds.add(r.vmid);
      const usedIps = new Set<string>();
      for (const r of this.db.prepare(`SELECT n.ip, n.facts FROM lab_nodes n JOIN lab_instances i ON i.id = n.instance_id WHERE i.state != 'destroyed'`).all() as { ip: string | null; facts: string }[]) {
        if (r.ip) usedIps.add(r.ip);
        for (const s of (JSON.parse(r.facts).spare_ips as string[] | undefined) ?? []) usedIps.add(s);
      }
      const count = env.topology.nodes.length;
      const ids = allocateVmids(this.px.vmid_min, this.px.vmid_max, usedIds, count);
      const spares = env.topology.nodes.reduce((s, n) => s + spareCount(n), 0);
      const ips = allocateIps(net, usedIps, count + spares);
      let k = count;
      env.topology.nodes.forEach((n, i) => {
        const spareIps = ips.slice(k, k + spareCount(n));
        k += spareCount(n);
        this.db.prepare('UPDATE lab_nodes SET vmid = ?, ip = ?, pve_node = ?, facts = ? WHERE instance_id = ? AND name = ?').run(ids[i], ips[i], this.px.node, JSON.stringify({ spare_ips: spareIps }), id, n.name);
      });
      return this.nodes(id);
    });
    this.event(id, 'info', 'resurse alocate', { nodes: alloc.map((n) => ({ name: n.name, vmid: n.vmid, ip: n.ip })) });

    const short = id.slice(0, 6);
    for (const node of env.topology.nodes) {
      const row = alloc.find((r) => r.name === node.name)!;
      const tpl = this.template(node.template);
      const templateVmid = this.px.templates[node.template];
      this.stage(id, `Se clonează ${node.template} → ${node.name} (VM ${row.vmid})…`);
      const upid = await pve.clone(this.px.node, templateVmid, {
        newid: row.vmid!, name: `ifr-${short}-${node.name}`, full: this.px.clone_mode === 'full', pool: this.px.pool, storage: this.px.storage,
        description: `InfraForge RHCSA lab environment ${id} (${env.kind} ${env.id}). Managed automatically; destroy from InfraForge.`,
      });
      await pve.waitTask(this.px.node, upid, 15 * 60000, `Clonarea șablonului ${templateVmid} în VM ${row.vmid}`);

      this.stage(id, `Se configurează ${node.name}: hardware, discuri, rețea…`);
      const nics = node.nics ?? tpl.nics;
      const disks = node.disks ?? tpl.disks;
      const nicSpec = `${net.model},bridge=${net.bridge}${net.vlan ? `,tag=${net.vlan}` : ''}`;
      const params: Record<string, string | number | boolean> = {
        cores: node.cpu ?? tpl.cpu,
        memory: node.memory_mib ?? tpl.memory_mib,
        agent: 'enabled=1',
        onboot: false,
        tags: `infraforge;ifr-${short}`,
        ciuser: this.labCfg.admin_user,
        // Proxmox expects the sshkeys value URL-encoded inside the form field.
        sshkeys: encodeURIComponent(this.sshKey.publicKey.trim() + '\n').replace(/'/g, '%27'),
        ipconfig0: `ip=${row.ip}/${prefixOf(net.cidr)},gw=${net.gateway}`,
        nameserver: net.dns.join(' '),
        searchdomain: net.domain,
        // Clones are not registered with Red Hat: an automatic package upgrade on first boot can only fail or stall.
        ciupgrade: 0,
        net0: nicSpec,
      };
      for (let i = 1; i < nics; i++) params[`net${i}`] = nicSpec;
      const bus = this.px.disk_bus;
      disks.forEach((d, i) => { params[`${bus}${i + 1}`] = `${this.px.storage}:${d.size_gib},serial=ifrd${i + 1}`; });
      if (this.px.console.enabled) params.serial0 = 'socket';
      const cu = await pve.updateConfig(this.px.node, row.vmid!, params);
      await pve.waitTask(this.px.node, cu, 10 * 60000, `Configurarea VM ${row.vmid}`);
    }

    this.stage(id, 'Se pornește RHEL 10…');
    for (const row of this.nodes(id)) {
      const up = await pve.start(row.pve_node!, row.vmid!);
      await pve.waitTask(row.pve_node!, up, 5 * 60000, `Pornirea VM ${row.vmid}`);
    }
    this.stage(id, 'Se așteaptă SSH…');
    await Promise.all(this.nodes(id).map((n) => this.waitReady(n, this.labCfg.ready_timeout_seconds * 1000, true)));
  }

  /** Waits until a node answers on SSH and has finished booting (cloud-init done on first boot). */
  private async waitReady(n: NodeRow, timeoutMs: number, firstBoot: boolean, notBootId?: string): Promise<string> {
    const deadline = now() + timeoutMs;
    let last = '';
    while (now() < deadline) {
      if (await tcpOpen(n.ip!, 22, 3000)) {
        try {
          const r = await this.sshExec(n).run(`${firstBoot ? 'command -v cloud-init >/dev/null && timeout 300 cloud-init status --wait >/dev/null 2>&1; ' : ''}timeout 120 systemctl is-system-running --wait >/dev/null 2>&1; echo state=$(systemctl is-system-running); cat /proc/sys/kernel/random/boot_id`, { timeoutMs: 400000 });
          const bootId = r.stdout.trim().split('\n').pop()!.trim();
          const st = r.stdout.match(/state=(\S+)/)?.[1] ?? '';
          if (notBootId && bootId === notBootId) { last = 'still the previous boot'; await sleep(3000); continue; }
          if (st === 'running' || st === 'degraded') return bootId;
          last = `system state ${st}`;
          if (st === 'maintenance' || st === 'stopping') throw new LabError(`${n.name} este în modul ${st}`);
        } catch (e) {
          if (e instanceof LabError) throw e;
          last = (e as Error).message;
        }
      } else last = 'port 22 closed';
      await sleep(3000);
    }
    throw new LabError(`${n.name} (${n.ip}) nu a fost gata în ${Math.round(timeoutMs / 1000)} s (${last}).`);
  }

  private sshExec(n: NodeRow) { return new SshExecutor({ host: n.ip!, username: this.labCfg.admin_user, privateKey: this.sshKey.privateKey }); }
  executor(n: NodeRow): Executor {
    return new FallbackExecutor(this.sshExec(n), this.pve && n.vmid ? new AgentExecutor(this.pve, n.pve_node!, n.vmid) : undefined);
  }

  /** Facts for {{node.key}} / {{lab.key}} interpolation. */
  facts(id: string): Facts {
    const inst = this.instance(id)!;
    const net = this.labCfg.networks[inst.network];
    const f: Facts = {
      lab: {
        domain: net?.domain ?? 'lab.example.com', gateway: net?.gateway ?? '', dns: net?.dns[0] ?? '', prefix: net ? String(prefixOf(net.cidr)) : '',
        repo_url: this.labCfg.repo_base_url ?? '', baseos_url: this.labCfg.repo_base_url ? `${this.labCfg.repo_base_url.replace(/\/+$/, '')}/BaseOS` : '',
        appstream_url: this.labCfg.repo_base_url ? `${this.labCfg.repo_base_url.replace(/\/+$/, '')}/AppStream` : '',
      },
    };
    for (const n of this.nodes(id)) {
      const extra = JSON.parse(n.facts) as Record<string, unknown>;
      const scope: Record<string, string> = { name: n.name, hostname: `${n.name}.${f.lab.domain}`, fqdn: `${n.name}.${f.lab.domain}`, ip: n.ip ?? '' };
      for (const [k, v] of Object.entries(extra)) if (typeof v === 'string') scope[k] = v;
      ((extra.spare_ips as string[] | undefined) ?? []).forEach((ip, i) => { scope[`spare_ip${i + 2}`] = ip; });
      f[n.name] = scope;
    }
    return f;
  }

  private async prepare(id: string, env: Environment) {
    this.setState(id, 'preparing', 'Se pregătește scenariul…');
    const rows = this.nodes(id);
    const domain = this.labCfg.networks[env.topology.network].domain;
    const hosts = rows.map((r) => `${r.ip} ${r.name}.${domain} ${r.name}`).join('\n');
    for (const row of rows) {
      const ex = this.executor(row);
      // Discover devices: data disks by the serial we set, NICs by MAC from the Proxmox config.
      const cfg = await this.pve!.vmConfig(row.pve_node!, row.vmid!);
      const macs: string[] = [];
      for (let i = 0; i < 4; i++) { const v = cfg[`net${i}`]; if (typeof v === 'string') macs.push((v.match(/=([0-9A-Fa-f:]{17})/)?.[1] ?? '').toLowerCase()); }
      const r = await ex.run(`lsblk -dn -o NAME,SERIAL,TYPE | awk '$3=="disk"'; echo '###'; ip -j link`, { timeoutMs: 30000 });
      const [disksTxt, linksTxt] = r.stdout.split('###');
      const facts = JSON.parse(row.facts) as Record<string, unknown>;
      const rootDisk = (await ex.run(`lsblk -no PKNAME "$(findmnt -no SOURCE /)" 2>/dev/null | tail -n1; pvs --noheadings -o pv_name 2>/dev/null | xargs -r -n1 lsblk -no PKNAME | tail -n1`, { timeoutMs: 20000 })).stdout.trim().split('\n').filter(Boolean);
      const diskRows = disksTxt.trim().split('\n').filter(Boolean).map((l) => l.trim().split(/\s+/));
      const bySerial = diskRows.filter((d) => /^ifrd\d+$/.test(d[1] ?? ''));
      if (bySerial.length) for (const d of bySerial) facts[`disk${d[1].slice(4)}`] = `/dev/${d[0]}`;
      else diskRows.filter((d) => !rootDisk.includes(d[0])).sort((a, b) => a[0].localeCompare(b[0])).forEach((d, i) => { facts[`disk${i + 1}`] = `/dev/${d[0]}`; });
      let links: { ifname: string; address?: string }[] = [];
      try { links = JSON.parse(linksTxt?.trim() || '[]'); } catch { this.event(id, 'warn', `${row.name}: interfețele de rețea nu au putut fi citite (ip -j link)`); }
      macs.forEach((m, i) => { const l = links.find((x) => x.address?.toLowerCase() === m); if (l) facts[`nic${i + 1}`] = l.ifname; });
      this.db.prepare('UPDATE lab_nodes SET facts = ? WHERE instance_id = ? AND name = ?').run(JSON.stringify(facts), id, row.name);

      this.stage(id, `Se pregătește ${row.name}: hostname, rezolvarea numelor…`);
      // cloud-init has done its job; disabling it keeps later boots (and the learner's /etc/hosts edits) untouched.
      await this.mustRun(ex, [
        `hostnamectl set-hostname ${shq(`${row.name}.${domain}`)}`,
        `sed -i '/# infraforge-lab-hosts/,/# end infraforge-lab-hosts/d' /etc/hosts`,
        `printf '%s\\n' '# infraforge-lab-hosts' ${shq(hosts)} '# end infraforge-lab-hosts' >> /etc/hosts`,
        'if [ -d /etc/cloud ]; then touch /etc/cloud/cloud-init.disabled; fi',
      ].join('\n'), `base preparation on ${row.name}`);
    }
    const facts = this.facts(id);
    const first = rows[0].name;
    for (const [kind, list] of [['setup', env.setup], ['fault', env.faults]] as const) {
      for (const use of list) {
        const comp = this.content.components.get(use.component);
        if (!comp) throw new ScenarioError(`componenta ${use.component} nu a fost găsită`);
        const node = rows.find((r) => r.name === (use.node ?? first))!;
        this.stage(id, kind === 'fault' ? `Se injectează defectul pe ${node.name}: ${comp.title}…` : `Se configurează ${node.name}: ${comp.title}…`);
        const { script, verify } = renderComponent(comp, use.with, facts);
        const ex = this.executor(node);
        await this.mustRun(ex, script, `${comp.id} on ${node.name}`);
        if (verify) {
          const v = await ex.run(verify, { timeoutMs: 60000 });
          if (v.code !== 0) throw new ScenarioError(`${kind === 'fault' ? 'defectul' : 'configurarea'} ${comp.id} nu a avut efect pe ${node.name} (verificarea a ieșit cu ${v.code}${v.stderr ? `: ${v.stderr.trim().slice(0, 200)}` : ''})`);
        }
      }
    }
    for (const row of rows) await this.executor(row).run('sync', { timeoutMs: 30000 });
    if (this.labCfg.reset_strategy === 'snapshot') {
      this.stage(id, 'Se salvează snapshotul de referință pentru Resetare…');
      const withMemory = this.volatileScenario(env);
      try {
        for (const row of rows) {
          const up = await this.pve!.snapshot(row.pve_node!, row.vmid!, SNAPSHOT, 'InfraForge baseline after scenario preparation', withMemory);
          await this.pve!.waitTask(row.pve_node!, up, 5 * 60000, `Snapshotul VM ${row.vmid}`);
        }
        this.db.prepare('UPDATE lab_instances SET has_snapshot = 1 WHERE id = ?').run(id);
      } catch (e) {
        this.event(id, 'warn', `snapshotul de referință a eșuat, Resetarea va recrea VM-urile: ${(e as Error).message}`);
        this.db.prepare('UPDATE lab_instances SET has_snapshot = 0 WHERE id = ?').run(id);
      }
    }
  }

  /** True when a setup or fault component's effect lives in memory or breaks the next boot (see Component.volatile). */
  private volatileScenario(env: Environment) {
    return [...env.setup, ...env.faults].some((u) => this.content.components.get(u.component)?.volatile);
  }

  private async mustRun(ex: Executor, script: string, what: string) {
    const r = await ex.run(script, { timeoutMs: 600000 });
    if (r.code !== 0) throw new ScenarioError(`${what} a eșuat (cod ${r.code}): ${(r.stderr || r.stdout).trim().split('\n').slice(-4).join(' | ').slice(0, 500)}`);
  }

  private async markReady(id: string, env: Environment, fresh: boolean) {
    const t = now();
    const expiryMin = env.expiryMinutes ?? this.labCfg.default_expiry_minutes;
    const inst = this.instance(id)!;
    this.db.prepare('UPDATE lab_instances SET ready_at = COALESCE(ready_at, ?), expires_at = ? WHERE id = ?').run(t, fresh || !inst.expires_at ? t + expiryMin * 60000 : inst.expires_at, id);
    if (fresh || !inst.current_attempt) this.openAttempt(id, env);
    this.setState(id, 'ready', 'Laborator pregătit');
  }

  private openAttempt(id: string, env: Environment) {
    const inst = this.instance(id)!;
    const r = this.db.prepare('INSERT INTO lab_attempts (instance_id, user_id, kind, ref_id, mode, started_at, hints_used, resets) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, inst.user_id, inst.kind, inst.ref_id, env.mode, now(), 0, 0);
    this.db.prepare('UPDATE lab_instances SET current_attempt = ? WHERE id = ?').run(Number(r.lastInsertRowid), id);
  }

  /** The terminal gateway calls this when the learner opens a shell. */
  markRunning(id: string) {
    const i = this.instance(id);
    if (i?.state === 'ready') this.setState(id, 'running', 'Cursantul lucrează');
  }

  // ------------------------------------------------------------------ grading
  gradeLab(id: string, opts: { reboot?: boolean } = {}): void {
    const inst = this.instance(id);
    if (!inst) throw new LabError('Mediul de laborator nu există', 404);
    if (!WORKABLE.includes(inst.state)) throw new LabError(`Mediul este în starea „${STATE_RO[inst.state]}”; poate fi verificat după ce este gata.`, 409);
    const env = this.environmentFor(inst);
    const reboot = opts.reboot ?? env.reboot;
    this.runJob(id, 'Evaluarea', async () => {
      this.setState(id, 'grading', 'Se inspectează sistemul…');
      const rows = this.nodes(id);
      const executors = new Map(rows.map((r) => [r.name, this.executor(r)]));
      const report = await grade(
        { tasks: env.tasks, facts: this.facts(id), defaultNode: rows[0].name, executors, passScore: env.passScore },
        { progress: (s) => this.stage(id, s), reboot: reboot ? () => this.rebootAll(id) : undefined },
        { reboot },
      );
      this.recordAttempt(id, env, report);
      if (env.kind === 'exam') {
        this.setState(id, report.passed ? 'passed' : 'failed', 'Examen evaluat. Se șterge mediul de examen…');
        await this.doDestroy(id, 'exam submitted and graded');
        return;
      }
      this.setState(id, report.passed ? 'passed' : 'failed', report.passed ? 'Toate verificările au trecut' : 'Unele verificări au eșuat');
    });
  }

  private recordAttempt(id: string, env: Environment, report: GradeReport) {
    const inst = this.instance(id)!;
    const t = now();
    let attemptId = inst.current_attempt;
    if (!attemptId) { this.openAttempt(id, env); attemptId = this.instance(id)!.current_attempt!; }
    const att = this.db.prepare('SELECT started_at FROM lab_attempts WHERE id = ?').get(attemptId) as { started_at: number };
    tx(this.db, () => {
      this.db.prepare(`UPDATE lab_attempts SET finished_at = ?, duration_s = ?, hints_used = ?, resets = ?, score = ?, passed = ?, reboot_tested = ?, persistence_ok = ?, report = ? WHERE id = ?`)
        .run(t, Math.round((t - att.started_at) / 1000), inst.hints_used, inst.reset_count, report.score, report.passed ? 1 : 0, report.reboot.performed ? 1 : 0,
          report.persistence.tested ? (report.persistence.ok ? 1 : 0) : null, JSON.stringify(report), attemptId);
      const ins = this.db.prepare('INSERT OR REPLACE INTO lab_checks (attempt_id, task_id, check_id, phase, passed, observed) VALUES (?, ?, ?, ?, ?, ?)');
      for (const tk of report.live.tasks) for (const c of tk.checks) ins.run(attemptId, tk.id, c.id, 'live', c.pass ? 1 : 0, c.observed.slice(0, 500));
      for (const tk of report.reboot.phase?.tasks ?? []) for (const c of tk.checks) ins.run(attemptId, tk.id, c.id, 'reboot', c.pass ? 1 : 0, c.observed.slice(0, 500));
    });
    // A new attempt starts immediately so further work and re-checks are tracked separately.
    if (env.kind === 'lab') this.openAttempt(id, env);
    this.event(id, 'info', `evaluat: ${report.score}% (${report.passed ? 'promovat' : 'nepromovat'})${report.reboot.performed ? `, persistență ${report.persistence.ok ? 'ok' : 'EȘUATĂ'}` : ''}`);
  }

  private async rebootAll(id: string) {
    const rows = this.nodes(id);
    const before = new Map<string, string>();
    for (const r of rows) before.set(r.name, (await this.executor(r).run('cat /proc/sys/kernel/random/boot_id', { timeoutMs: 20000 })).stdout.trim());
    this.stage(id, 'Se repornește…');
    for (const r of rows) {
      try { await this.sshExec(r).run('systemd-run --on-active=2 --timer-property=AccuracySec=100ms /usr/bin/systemctl reboot >/dev/null 2>&1 || (sleep 2; systemctl reboot) &', { timeoutMs: 15000 }); } catch (e) {
        if (!(e instanceof ChannelError)) throw e;
        // SSH unusable (learner broke networking or sshd): reboot through Proxmox (ACPI) instead.
        this.event(id, 'warn', `${r.name}: SSH indisponibil pentru repornire, se folosește repornirea din Proxmox`);
        await this.pve!.request('POST', `/nodes/${r.pve_node}/qemu/${r.vmid}/status/reboot`, { timeout: 120 });
      }
    }
    await sleep(8000);
    this.stage(id, 'Se așteaptă sistemul…');
    try {
      await Promise.all(rows.map((r) => this.waitReady(r, this.labCfg.reboot_timeout_seconds * 1000, false, before.get(r.name))));
    } catch (e) {
      throw new LabError(`${(e as Error).message} Sistemul nu a revenit după repornire. Cauze tipice: o intrare invalidă în /etc/fstab (pornirea se oprește în emergency mode), un profil de rețea stricat pe interfața de management sau sshd dezactivat.`);
    }
  }

  /**
   * Hard reset of one node through Proxmox, for the learner working on the serial console: it is the only way to reach
   * the boot menu on a system they cannot log in to (root password reset, emergency mode). Only nodes with a terminal,
   * only while the console is configured, and only while the environment is workable.
   */
  async powerReset(id: string, nodeName: string) {
    const inst = this.instance(id);
    if (!inst) throw new LabError('Mediul de laborator nu există', 404);
    if (inst.kind === 'exam') throw new LabError('Repornirea forțată nu este disponibilă în modul examen.', 403);
    if (!WORKABLE.includes(inst.state) || this.isBusy(id)) throw new LabError(`Mediul este în starea „${STATE_RO[inst.state]}”; nodul poate fi repornit după ce este gata.`, 409);
    if (!this.consoleConfig()) throw new LabError('Consola serială nu este configurată.', 409);
    const def = this.environmentFor(inst).topology.nodes.find((n) => n.name === nodeName);
    const row = this.nodes(id).find((n) => n.name === nodeName);
    if (!def || !row || !def.terminal || row.vmid == null) throw new LabError('Nodul nu există.', 404);
    await this.pve!.request('POST', `/nodes/${row.pve_node}/qemu/${row.vmid}/status/reset`, { timeout: 60 });
    this.event(id, 'info', `${nodeName}: repornire forțată din consolă`);
    this.markRunning(id);
  }

  // ------------------------------------------------------------------ hints & task marks
  revealHint(id: string, userId: number, taskId: string): { level: number; text: string; remaining: number } {
    const inst = this.instance(id);
    if (!inst || inst.user_id !== userId) throw new LabError('Mediul de laborator nu există', 404);
    if (inst.kind === 'exam') throw new LabError('Indiciile nu sunt disponibile în modul examen.', 403);
    const env = this.environmentFor(inst);
    const task = env.tasks.find((t) => t.id === taskId);
    if (!task) throw new LabError('Sarcina nu există', 404);
    const shown = (this.db.prepare('SELECT COUNT(*) AS n FROM hints_revealed WHERE instance_id = ? AND task_id = ?').get(id, taskId) as { n: number }).n;
    if (shown >= task.hints.length) throw new LabError('Toate indiciile pentru această sarcină sunt deja afișate.', 409);
    tx(this.db, () => {
      this.db.prepare('INSERT INTO hints_revealed (instance_id, task_id, level, created_at) VALUES (?, ?, ?, ?)').run(id, taskId, shown + 1, now());
      this.db.prepare('UPDATE lab_instances SET hints_used = hints_used + 1 WHERE id = ?').run(id);
    });
    return { level: shown + 1, text: resolveFactsLenient(task.hints[shown], this.facts(id)), remaining: task.hints.length - shown - 1 };
  }
  hintsShown(id: string): Record<string, string[]> {
    const inst = this.instance(id)!;
    const env = this.environmentFor(inst);
    const facts = this.facts(id);
    const out: Record<string, string[]> = {};
    for (const r of this.db.prepare('SELECT task_id, level FROM hints_revealed WHERE instance_id = ? ORDER BY level').all(id) as { task_id: string; level: number }[]) {
      const t = env.tasks.find((x) => x.id === r.task_id);
      if (t?.hints[r.level - 1]) (out[r.task_id] ??= []).push(resolveFactsLenient(t.hints[r.level - 1], facts));
    }
    return out;
  }

  // ------------------------------------------------------------------ reset & destroy
  resetLab(id: string): void {
    const inst = this.instance(id);
    if (!inst) throw new LabError('Mediul de laborator nu există', 404);
    if (inst.kind === 'exam') throw new LabError('Examenele de probă nu pot fi resetate.', 403);
    if (!['ready', 'running', 'passed', 'failed', 'error'].includes(inst.state)) throw new LabError(`Mediul nu poate fi resetat cât timp este în starea „${STATE_RO[inst.state]}”.`, 409);
    const env = this.environmentFor(inst);
    this.runJob(id, 'Resetarea', async () => {
      this.setState(id, 'resetting', 'Se restaurează scenariul inițial…');
      this.db.prepare('UPDATE lab_instances SET reset_count = reset_count + 1 WHERE id = ?').run(id);
      const rows = this.nodes(id);
      let done = false;
      if (inst.has_snapshot && rows.every((r) => r.vmid)) {
        try {
          for (const r of rows) {
            this.stage(id, `Se readuce ${r.name} la snapshotul de referință…`);
            const up = await this.pve!.rollback(r.pve_node!, r.vmid!, SNAPSHOT);
            await this.pve!.waitTask(r.pve_node!, up, 10 * 60000, `Revenirea VM ${r.vmid} la snapshot`);
            const st = await this.pve!.vmStatus(r.pve_node!, r.vmid!);
            if (st.status !== 'running') { const s = await this.pve!.start(r.pve_node!, r.vmid!); await this.pve!.waitTask(r.pve_node!, s, 5 * 60000, `Pornirea VM ${r.vmid}`); }
          }
          this.stage(id, 'Se așteaptă SSH…');
          await Promise.all(this.nodes(id).map((n) => this.waitReady(n, this.labCfg.ready_timeout_seconds * 1000, false)));
          // A memory snapshot resumes with the clock of the moment it was taken; take the time from the virtual RTC.
          if (this.volatileScenario(env)) for (const n of this.nodes(id)) await this.executor(n).run('hwclock --hctosys 2>/dev/null; chronyc -a makestep >/dev/null 2>&1; true', { timeoutMs: 20000 });
          done = true;
        } catch (e) {
          this.event(id, 'warn', `revenirea la snapshot a eșuat, se recreează mediul: ${(e as Error).message}`);
        }
      }
      if (!done) {
        await this.destroyVms(id);
        await this.provision(id, env);
        await this.prepare(id, env);
      }
      this.db.prepare('UPDATE lab_instances SET hints_used = 0 WHERE id = ?').run(id);
      this.db.prepare('DELETE FROM hints_revealed WHERE instance_id = ?').run(id);
      // The current attempt continues; reset count is recorded on it at grading time.
      await this.markReady(id, env, false);
    });
  }

  destroyLab(id: string, reason = 'șters de cursant'): void {
    const inst = this.instance(id);
    if (!inst) throw new LabError('Mediul de laborator nu există', 404);
    if (inst.state === 'destroyed') return;
    this.runJob(id, 'Ștergerea', () => this.doDestroy(id, reason));
  }

  private async doDestroy(id: string, reason: string) {
    this.setState(id, 'destroying', `Se șterg VM-urile (${reason})…`);
    await this.destroyVms(id);
    // Close an open, ungraded attempt so history shows it was abandoned; drop never-used empty attempts.
    const cur = this.instance(id)!.current_attempt;
    if (cur) this.db.prepare('UPDATE lab_attempts SET finished_at = COALESCE(finished_at, ?) WHERE id = ? AND score IS NULL').run(now(), cur);
    this.db.prepare('UPDATE lab_instances SET destroyed_at = ?, current_attempt = NULL WHERE id = ?').run(now(), id);
    this.setState(id, 'destroyed', `Șters (${reason})`);
  }

  private async destroyVms(id: string) {
    const pve = this.pve;
    for (const r of this.nodes(id)) {
      if (!r.vmid) continue;
      if (pve) {
        try {
          const st = await pve.vmStatus(r.pve_node!, r.vmid);
          if (st.status === 'running') { const s = await pve.stop(r.pve_node!, r.vmid); await pve.waitTask(r.pve_node!, s, 120000, `Oprirea VM ${r.vmid}`); }
          const d = await pve.destroy(r.pve_node!, r.vmid);
          await pve.waitTask(r.pve_node!, d, 10 * 60000, `Ștergerea VM ${r.vmid}`);
        } catch (e) {
          if (!(e instanceof PveError && (e.kind === 'not-found' || /does not exist/i.test(e.message)))) throw e;
        }
      }
      this.event(id, 'info', `VM ${r.vmid} (${r.name}) șters`);
      // Release the VMID and addresses for reuse.
      this.db.prepare(`UPDATE lab_nodes SET vmid = NULL, ip = NULL, facts = '{}' WHERE instance_id = ? AND name = ?`).run(id, r.name);
    }
  }

  // ------------------------------------------------------------------ reaper & orphans
  start() {
    // Anything mid-operation when the server stopped is interrupted: mark it so the learner can reset or destroy.
    const stuck = this.db.prepare(`SELECT id, state FROM lab_instances WHERE state IN ('pending','provisioning','preparing','grading','resetting','destroying')`).all() as { id: string; state: string }[];
    for (const s of stuck) this.setState(s.id, 'error', 'Întrerupt de o repornire a serverului', `Operația în curs (starea „${STATE_RO[s.state as LabState] ?? s.state}”) a fost întreruptă. Resetează sau șterge acest mediu.`);
    this.timer = setInterval(() => { void this.reap(); }, 60000);
    this.timer.unref();
  }
  stop() { if (this.timer) clearInterval(this.timer); }

  async reap() {
    const t = now();
    const rows = this.db.prepare(`SELECT * FROM lab_instances WHERE state NOT IN ('destroyed','destroying') AND expires_at IS NOT NULL`).all() as unknown as InstanceRow[];
    for (const r of rows) {
      if (this.busy.has(r.id)) continue;
      try {
        if (r.kind === 'exam' && r.ready_at && WORKABLE.includes(r.state)) {
          const env = this.environmentFor(r);
          const deadline = r.ready_at + (env.minutes ?? 0) * 60000;
          const graded = this.db.prepare('SELECT 1 FROM lab_attempts WHERE instance_id = ? AND score IS NOT NULL').get(r.id);
          if (!graded && t > deadline) { this.event(r.id, 'info', 'timpul examenului a expirat: se predă automat'); this.gradeLab(r.id); continue; }
        }
        if (r.expires_at! < t) this.destroyLab(r.id, 'expirat');
      } catch (e) { this.log.warn({ instance: r.id, err: (e as Error).message }, 'reaper action failed'); }
    }
  }

  /** VMs tagged by InfraForge on Proxmox that no active environment owns. */
  async orphans(): Promise<{ vmid: number; name: string; node: string; status: string }[]> {
    if (!this.pve) return [];
    const vms = await this.pve.vms();
    const owned = new Set((this.db.prepare('SELECT vmid FROM lab_nodes WHERE vmid IS NOT NULL').all() as { vmid: number }[]).map((r) => r.vmid));
    return vms.filter((v) => !v.template && (v.tags ?? '').split(/[;,\s]/).includes('infraforge') && !owned.has(v.vmid) && v.vmid >= this.px.vmid_min && v.vmid <= this.px.vmid_max)
      .map((v) => ({ vmid: v.vmid, name: v.name ?? '', node: v.node, status: v.status }));
  }
  async destroyOrphan(vmid: number) {
    const o = (await this.orphans()).find((x) => x.vmid === vmid);
    if (!o) throw new LabError('Acel VM nu este un orfan InfraForge (aparține unui mediu, nu are eticheta sau este în afara intervalului de VMID).', 409);
    const pve = this.pve!;
    if (o.status === 'running') await pve.waitTask(o.node, await pve.stop(o.node, vmid), 120000, `Oprirea VM ${vmid}`);
    await pve.waitTask(o.node, await pve.destroy(o.node, vmid), 10 * 60000, `Ștergerea VM ${vmid}`);
    this.log.info({ vmid }, 'orphan VM destroyed');
  }

  /** Serial console settings, or null when the console is not configured. */
  consoleConfig() {
    const p = this.cfg.config.proxmox;
    if (!p?.console.enabled || !p.console.user || !this.cfg.secrets.pveConsolePassword) return null;
    return { apiUrl: p.api_url, user: p.console.user, password: this.cfg.secrets.pveConsolePassword, verifyTls: p.verify_tls, caFile: p.ca_file };
  }

  /** Builds an SSH connection for the terminal gateway (credentials stay on the server). */
  terminalConnection(n: NodeRow) {
    return connectSsh({ host: n.ip!, username: this.labCfg.admin_user, privateKey: this.sshKey.privateKey });
  }
}
