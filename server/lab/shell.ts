/**
 * Shell safety: quoting, scenario-component parameter validation and lab fact interpolation.
 * Everything that reaches a lab VM's shell from content or configuration passes through here.
 */
import type { TComponent } from '../../shared/schema.ts';

/** POSIX single-quote quoting: safe for any byte sequence except NUL. */
export function shq(s: string | number | boolean): string {
  const v = String(s);
  if (v.includes('\0')) throw new Error('NUL byte in shell argument');
  return `'${v.replace(/'/g, `'\\''`)}'`;
}

const PARAM_RULES: Record<string, (v: string) => boolean> = {
  name: (v) => /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(v),
  path: (v) => /^\/[A-Za-z0-9._/@+:=, -]*$/.test(v) && !v.split('/').includes('..'),
  int: (v) => /^-?\d{1,12}$/.test(v),
  string: (v) => !/[\n\r\0]/.test(v) && v.length <= 1024,
  text: (v) => !v.includes('\0') && v.length <= 65536,
  ipv4: (v) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(v),
  cidr4: (v) => { const [ip, p] = v.split('/'); return PARAM_RULES.ipv4(ip) && /^\d{1,2}$/.test(p ?? '') && Number(p) <= 32; },
  port: (v) => /^\d{1,5}$/.test(v) && Number(v) >= 1 && Number(v) <= 65535,
  unit: (v) => /^[A-Za-z0-9@._:-]{1,128}$/.test(v),
  url: (v) => /^(https?|nfs):\/\/[^\s'"`]+$/.test(v),
  octal: (v) => /^[0-7]{3,4}$/.test(v),
  bool: (v) => v === 'true' || v === 'false',
  device: (v) => /^\/dev\/[A-Za-z0-9/_.-]+$/.test(v) && !v.includes('..'),
};

export class ScenarioError extends Error {}

/** Lab facts available to task text, check parameters and component parameters as {{node.key}} or {{lab.key}}. */
export type Facts = Record<string, Record<string, string>>;

const FACT_RE = /\{\{\s*([a-z][a-z0-9-]*)\.([a-z0-9_]+)\s*\}\}/g;

export function resolveFacts(s: string, facts: Facts): string {
  return s.replace(FACT_RE, (whole, scope: string, key: string) => {
    const v = facts[scope]?.[key];
    if (v === undefined) throw new ScenarioError(`unknown lab fact ${whole}`);
    return v;
  });
}

/** Resolves facts but leaves unknown ones visible (used for text shown to the learner before facts exist). */
export function resolveFactsLenient(s: string, facts: Facts): string {
  return s.replace(FACT_RE, (whole, scope: string, key: string) => facts[scope]?.[key] ?? whole);
}

/** Deeply resolves facts in every string of a JSON-like value. */
export function resolveDeep<T>(v: T, facts: Facts): T {
  if (typeof v === 'string') return resolveFacts(v, facts) as T;
  if (Array.isArray(v)) return v.map((x) => resolveDeep(x, facts)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveDeep(x, facts)])) as T;
  return v;
}

/** Renders a scenario component into a bash script with validated, quoted parameters. */
export function renderComponent(comp: TComponent, values: Record<string, string | number | boolean>, facts: Facts): { script: string; verify?: string } {
  const resolved: Record<string, string> = {};
  for (const [name, p] of Object.entries(comp.params)) {
    let raw = values[name] ?? p.default;
    if (raw === undefined) {
      if (p.required) throw new ScenarioError(`component ${comp.id}: missing parameter ${name}`);
      raw = '';
    }
    const v = resolveFacts(String(raw), facts);
    if (v !== '' && !PARAM_RULES[p.type](v)) throw new ScenarioError(`component ${comp.id}: parameter ${name}="${v}" is not a valid ${p.type}`);
    resolved[name] = v;
  }
  for (const k of Object.keys(values)) if (!comp.params[k]) throw new ScenarioError(`component ${comp.id}: unknown parameter ${k}`);
  const fill = (tpl: string) => tpl.replace(/\{\{([a-z_][a-z0-9_]*)\}\}/g, (_, n: string) => shq(resolved[n] ?? ''));
  return { script: `set -euo pipefail\n${fill(comp.script)}`, verify: comp.verify ? fill(comp.verify) : undefined };
}
