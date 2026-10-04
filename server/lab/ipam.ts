/** IPv4 helpers and address/VMID allocation from configured pools. */
import type { TNetworkConfig } from '../config.ts';

export const ipToInt = (ip: string) => ip.split('.').reduce((a, o) => (a * 256) + Number(o), 0);
export const intToIp = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
export const prefixOf = (cidr: string) => Number(cidr.split('/')[1]);

export function inCidr(ip: string, cidr: string): boolean {
  const [net, p] = cidr.split('/');
  const size = 2 ** (32 - Number(p));
  const base = Math.floor(ipToInt(net) / size) * size;
  const v = ipToInt(ip);
  return v >= base && v < base + size;
}

export function validateNetwork(name: string, n: TNetworkConfig): string[] {
  const problems: string[] = [];
  for (const [k, ip] of [['gateway', n.gateway], ['pool_start', n.pool_start], ['pool_end', n.pool_end]] as const) {
    if (!inCidr(ip, n.cidr)) problems.push(`lab.networks.${name}.${k} ${ip} is outside ${n.cidr}`);
  }
  if (ipToInt(n.pool_end) < ipToInt(n.pool_start)) problems.push(`lab.networks.${name}: pool_end is before pool_start`);
  const g = ipToInt(n.gateway);
  if (g >= ipToInt(n.pool_start) && g <= ipToInt(n.pool_end)) problems.push(`lab.networks.${name}: the gateway lies inside the address pool`);
  return problems;
}

/** Picks `count` free addresses from the pool, skipping `used`. */
export function allocateIps(n: TNetworkConfig, used: Set<string>, count: number): string[] {
  const out: string[] = [];
  const reserved = new Set([n.gateway, ...n.dns]);
  for (let v = ipToInt(n.pool_start); v <= ipToInt(n.pool_end) && out.length < count; v++) {
    const ip = intToIp(v);
    if (!used.has(ip) && !reserved.has(ip)) out.push(ip);
  }
  if (out.length < count) throw new Error(`intervalul de adrese ${n.pool_start}–${n.pool_end} este epuizat (${used.size} adrese folosite)`);
  return out;
}

export function allocateVmids(min: number, max: number, used: Set<number>, count: number): number[] {
  const out: number[] = [];
  for (let v = min; v <= max && out.length < count; v++) if (!used.has(v)) out.push(v);
  if (out.length < count) throw new Error(`nu mai sunt VMID-uri libere în ${min}–${max}; șterge laboratoare vechi sau lărgește proxmox.vmid_min/vmid_max`);
  return out;
}
