/**
 * Test double of the Proxmox API surface the engine uses. It records calls and simulates VM state; the "VMs" are
 * reachable through a real local sshd so everything above the Proxmox layer (SSH, scenario scripts, grading,
 * terminal) runs for real in integration tests. Never used outside tests.
 */
import { PveError } from '../proxmox/client.ts';

export interface FakeVm { vmid: number; name: string; node: string; status: 'running' | 'stopped'; template: boolean; tags?: string; config: Record<string, string | number>; snapshots: Set<string> }

export class FakePve {
  calls: string[] = [];
  vmsById = new Map<number, FakeVm>();
  failOn = new Set<string>();
  private task = 0;

  constructor(templates: number[]) {
    for (const t of templates) this.vmsById.set(t, { vmid: t, name: `tpl-${t}`, node: 'pve', status: 'stopped', template: true, config: { net0: 'virtio=BC:24:11:00:00:01,bridge=vmbr0' }, snapshots: new Set() });
  }
  private log(s: string) { this.calls.push(s); if (this.failOn.has(s.split(' ')[0])) throw new PveError(`simulated failure: ${s}`, 500, s, 'api'); }
  private upid(what: string) { return `UPID:pve:${(++this.task).toString(16)}:${what}`; }
  private vm(vmid: number) { const v = this.vmsById.get(vmid); if (!v) throw new PveError(`VM ${vmid} does not exist`, 404, `/qemu/${vmid}`, 'not-found'); return v; }

  async version() { return { version: '9.0.3', release: '9.0' }; }
  async nodeStatus() { return { memory: { total: 64 * 2 ** 30, used: 8 * 2 ** 30, free: 56 * 2 ** 30 }, cpu: 0.1 }; }
  async vms() { return [...this.vmsById.values()].map((v) => ({ vmid: v.vmid, name: v.name, node: v.node, status: v.status, template: v.template ? 1 : 0, tags: v.tags })); }
  async vmConfig(_n: string, vmid: number) { return this.vm(vmid).config; }
  async vmStatus(_n: string, vmid: number) { return { status: this.vm(vmid).status }; }
  async clone(_n: string, tpl: number, p: { newid: number; name: string }) {
    this.log(`clone ${tpl}->${p.newid}`);
    this.vm(tpl);
    if (this.vmsById.has(p.newid)) throw new PveError(`VM ${p.newid} already exists`, 500, 'clone', 'api');
    this.vmsById.set(p.newid, { vmid: p.newid, name: p.name, node: 'pve', status: 'stopped', template: false, config: {}, snapshots: new Set() });
    return this.upid('qmclone');
  }
  async updateConfig(_n: string, vmid: number, params: Record<string, string | number | boolean>) {
    this.log(`config ${vmid}`);
    const v = this.vm(vmid);
    let mac = 0;
    for (const [k, val] of Object.entries(params)) {
      if (/^net\d$/.test(k)) v.config[k] = String(val).replace(/^(\w+),/, `$1=BC:24:11:AA:${vmid % 100}:${(++mac).toString().padStart(2, '0')},`);
      else v.config[k] = typeof val === 'boolean' ? (val ? 1 : 0) : val;
      if (k === 'tags') v.tags = String(val);
    }
    return this.upid('qmconfig');
  }
  async start(_n: string, vmid: number) { this.log(`start ${vmid}`); this.vm(vmid).status = 'running'; return this.upid('qmstart'); }
  async stop(_n: string, vmid: number) { this.log(`stop ${vmid}`); this.vm(vmid).status = 'stopped'; return this.upid('qmstop'); }
  async reset(_n: string, vmid: number) { this.log(`reset ${vmid}`); return this.upid('qmreset'); }
  async snapshot(_n: string, vmid: number, name: string, _d = "", vmstate = false) { this.log(`snapshot ${vmid}${vmstate ? " vmstate" : ""}`); this.vm(vmid).snapshots.add(name); return this.upid('qmsnapshot'); }
  async rollback(_n: string, vmid: number, name: string) {
    this.log(`rollback ${vmid}`);
    const v = this.vm(vmid);
    if (!v.snapshots.has(name)) throw new PveError(`snapshot ${name} does not exist`, 500, 'rollback', 'api');
    v.status = 'stopped';
    return this.upid('qmrollback');
  }
  async destroy(_n: string, vmid: number) { this.log(`destroy ${vmid}`); this.vm(vmid); this.vmsById.delete(vmid); return this.upid('qmdestroy'); }
  async waitTask() { /* tasks complete immediately */ }
  async request(method: string, path: string) { this.log(`${method} ${path}`); return null; }
  async agentExec(): Promise<never> { throw new PveError('guest agent not available in fake', 500, 'agent', 'api'); }
}
