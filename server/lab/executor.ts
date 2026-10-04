/**
 * Runs scripts as root on lab VMs. Primary channel: SSH as the platform's lab admin user + `sudo -n bash -s`.
 * Fallback channel: the QEMU guest agent through the Proxmox API, which keeps working when a learner breaks
 * networking or sshd. Scripts travel on stdin, never on a command line.
 */
import { Client, type ConnectConfig } from 'ssh2';
import net from 'node:net';
import type { PveClient } from '../proxmox/client.ts';
import type { ExecResult } from '../grading/checks.ts';

export interface RunOptions { timeoutMs?: number }
export interface Executor {
  run(script: string, opts?: RunOptions): Promise<ExecResult>;
  readonly channel: string;
}

export class ChannelError extends Error {}

export interface SshTarget { host: string; port?: number; username: string; privateKey: string }

export function sshConfig(t: SshTarget, readyTimeout = 15000): ConnectConfig {
  return { host: t.host, port: t.port ?? 22, username: t.username, privateKey: t.privateKey, readyTimeout, keepaliveInterval: 10000 };
}

/** Opens an SSH connection; resolves when authenticated. */
export function connectSsh(t: SshTarget, readyTimeout = 15000): Promise<Client> {
  return new Promise((resolve, reject) => {
    const c = new Client();
    c.once('ready', () => resolve(c));
    c.once('error', (e) => reject(new ChannelError(`SSH to ${t.username}@${t.host} failed: ${e.message}`)));
    c.connect(sshConfig(t, readyTimeout));
  });
}

export class SshExecutor implements Executor {
  readonly channel = 'ssh';
  constructor(private target: SshTarget) {}

  async run(script: string, opts: RunOptions = {}): Promise<ExecResult> {
    const conn = await connectSsh(this.target);
    try {
      return await new Promise<ExecResult>((resolve, reject) => {
        conn.exec('sudo -n /bin/bash -s', (err, stream) => {
          if (err) return reject(new ChannelError(`SSH exec failed: ${err.message}`));
          let stdout = '';
          let stderr = '';
          const timer = setTimeout(() => { stream.close(); reject(new Error(`comanda a depășit timpul limită de ${Math.round((opts.timeoutMs ?? 60000) / 1000)} s`)); }, opts.timeoutMs ?? 60000);
          stream.on('data', (d: Buffer) => { stdout += d.toString('utf8'); });
          stream.stderr.on('data', (d: Buffer) => { stderr += d.toString('utf8'); });
          stream.on('close', (code: number | null) => { clearTimeout(timer); resolve({ code: code ?? -1, stdout, stderr }); });
          stream.end(script.endsWith('\n') ? script : script + '\n');
        });
      });
    } finally {
      conn.end();
    }
  }
}

export class AgentExecutor implements Executor {
  readonly channel = 'guest-agent';
  constructor(private pve: PveClient, private pveNode: string, private vmid: number) {}
  async run(script: string, opts: RunOptions = {}): Promise<ExecResult> {
    try {
      const r = await this.pve.agentExec(this.pveNode, this.vmid, ['/bin/bash', '-s'], script, opts.timeoutMs ?? 60000);
      return { code: r.exitcode, stdout: r.stdout, stderr: r.stderr };
    } catch (e) {
      throw new ChannelError(`guest agent exec failed: ${(e as Error).message}`);
    }
  }
}

/** Tries SSH first; on a channel failure (not a script failure) falls back to the guest agent. */
export class FallbackExecutor implements Executor {
  lastChannel = 'ssh';
  get channel() { return this.lastChannel; }
  constructor(private primary: Executor, private fallback?: Executor) {}
  async run(script: string, opts?: RunOptions): Promise<ExecResult> {
    try {
      const r = await this.primary.run(script, opts);
      this.lastChannel = this.primary.channel;
      return r;
    } catch (e) {
      if (!(e instanceof ChannelError) || !this.fallback) throw e;
      const r = await this.fallback.run(script, opts);
      this.lastChannel = this.fallback.channel;
      return r;
    }
  }
}

/** Resolves true when a TCP port accepts connections. */
export function tcpOpen(host: string, port: number, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (v: boolean) => { s.destroy(); resolve(v); };
    s.setTimeout(timeoutMs, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}
