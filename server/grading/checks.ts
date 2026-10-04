/**
 * Check implementations. Each check renders a read-only bash probe that runs as root on the target node and
 * evaluates the probe's output in TypeScript. Probes never modify state, with two deliberate exceptions that are
 * part of what they verify: autofs_mount triggers the automount, ssh_key_login records the host key.
 */
import type { CheckOf, CheckType, TCheck } from '../../shared/checks.ts';
import { shq } from '../lab/shell.ts';

export interface ExecResult { code: number; stdout: string; stderr: string }
export interface Outcome { pass: boolean; observed: string; expected: string }

interface Impl<T extends CheckType> {
  group: string;
  label(c: CheckOf<T>): string;
  probe(c: CheckOf<T>): string;
  evaluate(c: CheckOf<T>, r: ExecResult): Outcome;
  /** Node the probe runs on, when it is not c.node (e.g. checks with `from`). */
  runOn?(c: CheckOf<T>): string | undefined;
}

// ---------------------------------------------------------------- helpers
const lines = (s: string) => s.split('\n').map((l) => l.replace(/\r$/, '')).filter((l) => l.length > 0);
const kv = (s: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const l of lines(s)) { const i = l.indexOf('='); if (i > 0) out[l.slice(0, i)] = l.slice(i + 1); }
  return out;
};
const yes = (b: boolean | undefined) => (b ? 'yes' : 'no');
const fail = (observed: string, expected: string): Outcome => ({ pass: false, observed, expected });
const ok = (observed: string, expected: string): Outcome => ({ pass: true, observed, expected });
const normMode = (m: string) => m.replace(/^0+(?=\d{3}$)/, '').padStart(4, '0');
const stripSlash = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);
const fmtMib = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(n % 1024 === 0 ? 0 : 2)} GiB` : `${Math.round(n)} MiB`);
function parseJson<T>(s: string): T | null { try { return JSON.parse(s) as T; } catch { return null; } }
/** Lines between "### name" markers. */
function sections(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let cur = '';
  for (const l of s.split('\n')) {
    const m = l.match(/^### ([a-z0-9_-]+)$/);
    if (m) { cur = m[1]; out[cur] = ''; continue; }
    if (cur) out[cur] += l + '\n';
  }
  return out;
}
/** Resolves a device spec (path, UUID=, LABEL=, PARTUUID=) to a canonical device path on the node. */
const resolveDev = (expr: string) => `$( (findfs ${expr} 2>/dev/null || realpath -e -- ${expr} 2>/dev/null || echo ${expr}) | head -n1 )`;

type Sizeable = { size_mib?: number; min_mib?: number; max_mib?: number; tolerance_pct?: number };
function sizeOk(actual: number, c: Sizeable): { pass: boolean; expected: string } {
  const parts: string[] = [];
  let pass = true;
  if (c.size_mib !== undefined) {
    const tol = Math.max(c.size_mib * (c.tolerance_pct ?? 5) / 100, 4);
    pass &&= Math.abs(actual - c.size_mib) <= tol;
    parts.push(`${fmtMib(c.size_mib)} (±${Math.round(tol)} MiB)`);
  }
  if (c.min_mib !== undefined) { pass &&= actual >= c.min_mib * 0.98; parts.push(`≥ ${fmtMib(c.min_mib)}`); }
  if (c.max_mib !== undefined) { pass &&= actual <= c.max_mib * 1.02; parts.push(`≤ ${fmtMib(c.max_mib)}`); }
  return { pass, expected: parts.join(', ') };
}

const GPT_TYPES: Record<string, string[]> = {
  linux: ['0fc63daf-8483-4772-8e79-3d69d8477de4', '0x83', '83'],
  swap: ['0657fd6d-a4ab-43c4-84e5-0933c84b4f4f', '0x82', '82'],
  lvm: ['e6d6d379-f507-44c2-a23c-238f2a3df928', '0x8e', '8e'],
};

interface LsblkDev { name: string; path: string; size: number | string; type: string; fstype?: string | null; label?: string | null; uuid?: string | null; pttype?: string | null; parttype?: string | null; parttypename?: string | null; partlabel?: string | null; partn?: number | string | null; children?: LsblkDev[] }
const LSBLK = (dev: string) => `udevadm settle -t 5 2>/dev/null; lsblk -J -b -o NAME,PATH,SIZE,TYPE,FSTYPE,LABEL,UUID,PTTYPE,PARTTYPE,PARTTYPENAME,PARTLABEL,PARTN -- "$(realpath -e -- ${shq(dev)} 2>/dev/null || echo ${shq(dev)})"`;
function lsblkDisk(stdout: string): LsblkDev | null {
  const j = parseJson<{ blockdevices: LsblkDev[] }>(stdout);
  return j?.blockdevices?.[0] ?? null;
}
const partNumber = (p: LsblkDev) => Number(p.partn ?? p.name.match(/(\d+)$/)?.[1] ?? 0);
const mib = (bytes: number | string) => Number(bytes) / 1048576;

function fstabEntries(text: string) {
  return lines(text).filter((l) => !/^\s*#/.test(l)).map((l) => l.trim().split(/\s+/)).filter((f) => f.length >= 3)
    .map((f) => ({ spec: f[0], mountpoint: f[1], fstype: f[2], options: (f[3] ?? 'defaults').split(','), raw: f.join(' ') }));
}

const portInList = (list: string, port: number) => list.split(',').map((x) => x.trim()).some((x) => {
  const m = x.match(/^(\d+)(?:-(\d+))?$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  return port >= a && port <= b;
});

/** Unescapes nmcli terse output (backslash-escaped ":" and "\"). */
function nmcliTerse(stdout: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of lines(stdout)) {
    let i = 0;
    let key = '';
    for (; i < l.length; i++) {
      if (l[i] === '\\') { key += l[i + 1] ?? ''; i++; continue; }
      if (l[i] === ':') break;
      key += l[i];
    }
    out[key] = l.slice(i + 1).replace(/\\(.)/g, '$1');
  }
  return out;
}
const splitList = (s: string | undefined) => (s ?? '').split(/[,\s]+/).map((x) => x.trim()).filter((x) => x && x !== '--');
const normCidr = (s: string) => s.trim().toLowerCase();

// ---------------------------------------------------------------- implementations
const impls: { [K in CheckType]: Impl<K> } = {
  // ===== users & groups
  user_exists: {
    group: 'Users & Groups',
    label: (c) => `User ${c.user} exists${c.uid !== undefined ? ` with UID ${c.uid}` : ''}`,
    probe: (c) => `getent passwd ${shq(c.user)} || true; echo '###'; id -gn ${shq(c.user)} 2>/dev/null || true`,
    evaluate: (c, r) => {
      const [pw, grp] = r.stdout.split('###');
      const f = pw.trim().split(':');
      if (f.length < 7) return fail('user does not exist', `user ${c.user}`);
      const problems: string[] = [];
      const exp: string[] = [`user ${c.user}`];
      if (c.uid !== undefined) { exp.push(`UID ${c.uid}`); if (Number(f[2]) !== c.uid) problems.push(`UID ${f[2]}`); }
      if (c.shell) { exp.push(`shell ${c.shell}`); if (f[6] !== c.shell) problems.push(`shell ${f[6]}`); }
      if (c.home) { exp.push(`home ${c.home}`); if (stripSlash(f[5]) !== stripSlash(c.home)) problems.push(`home ${f[5]}`); }
      if (c.comment !== undefined) { exp.push(`comment "${c.comment}"`); if (f[4] !== c.comment) problems.push(`comment "${f[4]}"`); }
      if (c.primary_group) { exp.push(`primary group ${c.primary_group}`); if (grp.trim() !== c.primary_group) problems.push(`primary group ${grp.trim()}`); }
      const observed = `UID ${f[2]}, home ${f[5]}, shell ${f[6]}${c.primary_group ? `, primary group ${grp.trim()}` : ''}`;
      return problems.length ? fail(problems.join(', '), exp.join(', ')) : ok(observed, exp.join(', '));
    },
  },
  user_absent: {
    group: 'Users & Groups',
    label: (c) => `User ${c.user} has been removed${c.home_removed ? ' with its home directory' : ''}`,
    probe: (c) => `getent passwd ${shq(c.user)} >/dev/null && echo present=yes || echo present=no; [ -e /home/${c.user.replace(/[^a-z0-9_.-]/gi, '')} ] && echo home=yes || echo home=no`,
    evaluate: (c, r) => {
      const v = kv(r.stdout);
      if (v.present === 'yes') return fail('user still exists', 'no such user');
      if (c.home_removed && v.home === 'yes') return fail('home directory still present', 'home directory removed');
      return ok('user removed', 'no such user');
    },
  },
  group_exists: {
    group: 'Users & Groups',
    label: (c) => `Group ${c.group} exists${c.gid !== undefined ? ` with GID ${c.gid}` : ''}`,
    probe: (c) => `getent group ${shq(c.group)} || true`,
    evaluate: (c, r) => {
      const f = r.stdout.trim().split(':');
      if (f.length < 3) return fail('group does not exist', `group ${c.group}`);
      if (c.gid !== undefined && Number(f[2]) !== c.gid) return fail(`GID ${f[2]}`, `GID ${c.gid}`);
      return ok(`GID ${f[2]}`, c.gid !== undefined ? `GID ${c.gid}` : 'group exists');
    },
  },
  group_absent: {
    group: 'Users & Groups',
    label: (c) => `Group ${c.group} has been removed`,
    probe: (c) => `getent group ${shq(c.group)} >/dev/null && echo yes || echo no`,
    evaluate: (_c, r) => (r.stdout.trim() === 'no' ? ok('group removed', 'no such group') : fail('group still exists', 'no such group')),
  },
  group_member: {
    group: 'Users & Groups',
    label: (c) => `${c.user} is ${c.member ? '' : 'not '}a member of ${c.group}`,
    probe: (c) => `id -nG ${shq(c.user)} 2>&1 || echo __NOUSER__`,
    evaluate: (c, r) => {
      if (r.stdout.includes('__NOUSER__')) return fail(`user ${c.user} does not exist`, `${c.user} in ${c.group}`);
      const groups = r.stdout.trim().split(/\s+/);
      const is = groups.includes(c.group);
      return is === c.member ? ok(`groups: ${groups.join(' ')}`, c.member ? `member of ${c.group}` : `not in ${c.group}`) : fail(`groups: ${groups.join(' ')}`, c.member ? `member of ${c.group}` : `not in ${c.group}`);
    },
  },
  password_aging: {
    group: 'Users & Groups',
    label: (c) => `Password aging for ${c.user}`,
    probe: (c) => `getent shadow ${shq(c.user)} || true`,
    evaluate: (c, r) => {
      const f = r.stdout.trim().split(':');
      if (f.length < 8) return fail('user does not exist', `aging policy for ${c.user}`);
      const num = (x: string) => (x === '' ? undefined : Number(x));
      const lastchg = num(f[2]); const min = num(f[3]); const max = num(f[4]); const warn = num(f[5]); const inactive = num(f[6]); const expire = num(f[7]);
      const expireDate = expire !== undefined ? new Date(expire * 86400000).toISOString().slice(0, 10) : 'never';
      const want: string[] = []; const bad: string[] = [];
      const cmp = (name: string, want_: number | undefined, have: number | undefined) => {
        if (want_ === undefined) return;
        want.push(`${name} ${want_}`);
        if (have !== want_) bad.push(`${name} ${have ?? 'unset'}`);
      };
      cmp('max', c.max_days, max); cmp('min', c.min_days, min); cmp('warn', c.warn_days, warn); cmp('inactive', c.inactive_days, inactive);
      if (c.expire_date) { want.push(`expires ${c.expire_date}`); if (expireDate !== c.expire_date) bad.push(`expires ${expireDate}`); }
      if (c.must_change !== undefined) { want.push(c.must_change ? 'must change at next login' : 'no forced change'); if ((lastchg === 0) !== c.must_change) bad.push(lastchg === 0 ? 'forced change set' : 'no forced change'); }
      const observed = `min ${min ?? '-'}, max ${max ?? '-'}, warn ${warn ?? '-'}, inactive ${inactive ?? '-'}, expires ${expireDate}${lastchg === 0 ? ', must change at next login' : ''}`;
      return bad.length ? fail(observed, want.join(', ')) : ok(observed, want.join(', '));
    },
  },
  password_set: {
    group: 'Users & Groups',
    label: (c) => `${c.user} has a usable password`,
    probe: (c) => `getent shadow ${shq(c.user)} | cut -d: -f2 | sed -E 's/^(\\$[^$]+\\$).*/\\1…/'`,
    evaluate: (_c, r) => {
      const h = r.stdout.trim();
      if (!h) return fail('no password (empty or user missing)', 'password set');
      if (h.startsWith('!') || h.startsWith('*')) return fail('account locked / no password', 'password set');
      return ok(`hash ${h}`, 'password set');
    },
  },
  password_matches: {
    group: 'Users & Groups',
    label: (c) => `${c.user} has the requested password`,
    probe: (c) => [
      `h=$(getent shadow ${shq(c.user)} | cut -d: -f2)`,
      `[ -z "$h" ] && { echo result=nouser; exit 0; }`,
      `r=$(PW=${shq(c.password)} H="$h" python3 -W ignore -c 'import os,crypt;print("match" if crypt.crypt(os.environ["PW"],os.environ["H"])==os.environ["H"] else "nomatch")' 2>/dev/null)`,
      `if [ -z "$r" ]; then case "$h" in '$6$'*|'$5$'*|'$1$'*) alg=$(echo "$h" | cut -d'$' -f2); salt=$(echo "$h" | cut -d'$' -f3); c=$(printf '%s' ${shq(c.password)} | openssl passwd -"$alg" -salt "$salt" -stdin); [ "$c" = "$h" ] && r=match || r=nomatch;; *) r=unsupported;; esac; fi`,
      `echo result=$r`,
    ].join('\n'),
    evaluate: (_c, r) => {
      const v = kv(r.stdout).result;
      if (v === 'match') return ok('password matches', 'requested password');
      if (v === 'nouser') return fail('user does not exist', 'requested password');
      if (v === 'unsupported') return fail('could not verify this hash type on the node', 'requested password');
      return fail('password differs', 'requested password');
    },
  },
  sudo_privilege: {
    group: 'Privileged Access',
    label: (c) => (c.allowed ? `${c.user} may run ${c.all ? 'any command' : c.command ?? 'commands'} with sudo${c.nopasswd ? ' without a password' : ''}` : `${c.user} may not run ${c.command ?? 'commands'} with sudo`),
    probe: (c) => `sudo -l -U ${shq(c.user)} 2>&1; echo '### test'; ${c.command ? `sudo -l -U ${shq(c.user)} ${c.command.split(/\s+/).map(shq).join(' ')} >/dev/null 2>&1 && echo allowed=yes || echo allowed=no` : 'echo allowed=na'}`,
    evaluate: (c, r) => {
      const [list, test] = r.stdout.split('### test');
      const notAllowed = /is not allowed to run sudo/.test(list) || !/may run the following commands/.test(list);
      const rules = notAllowed ? [] : lines(list.split(/may run the following commands[^\n]*\n/)[1] ?? '').map((l) => l.trim());
      const summary = notAllowed ? 'no sudo rules' : rules.join(' | ');
      const anyAll = rules.some((l) => /\)\s*(?:[A-Z_]+:\s*)*ALL\s*$/.test(l));
      const allowedCmd = c.command ? kv(test ?? '').allowed === 'yes' : !notAllowed;
      if (!c.allowed) return allowedCmd ? fail(summary, 'not allowed') : ok(summary, 'not allowed');
      if (!allowedCmd) return fail(summary, c.command ? `allowed to run ${c.command}` : 'sudo rules present');
      if (c.all && !anyAll) return fail(summary, 'ALL commands');
      if (c.nopasswd !== undefined) {
        const relevant = c.all ? rules.filter((l) => /ALL\s*$/.test(l)) : c.command ? rules.filter((l) => l.includes(c.command!.split(/\s+/)[0]) || /ALL\s*$/.test(l)) : rules;
        const np = relevant.some((l) => /NOPASSWD:/.test(l));
        if (np !== c.nopasswd) return fail(summary, c.nopasswd ? 'NOPASSWD' : 'password required');
      }
      return ok(summary, 'allowed');
    },
  },
  sudoers_valid: {
    group: 'Privileged Access',
    label: () => 'sudoers configuration parses cleanly (visudo -c)',
    probe: () => 'visudo -c 2>&1; echo rc=$?',
    evaluate: (_c, r) => (kv(r.stdout).rc === '0' ? ok('parsed OK', 'valid') : fail(lines(r.stdout).filter((l) => !l.startsWith('rc=')).slice(-3).join(' '), 'valid')),
  },
  login_defs: {
    group: 'Users & Groups',
    label: (c) => `/etc/login.defs sets ${c.key} ${c.value}`,
    probe: (c) => `awk -v k=${shq(c.key)} '$1==k {v=$2} END {print v}' /etc/login.defs`,
    evaluate: (c, r) => (r.stdout.trim() === c.value ? ok(r.stdout.trim(), c.value) : fail(r.stdout.trim() || 'not set', c.value)),
  },

  // ===== files
  path_exists: {
    group: 'Files',
    label: (c) => `${c.path} exists${c.kind !== 'any' ? ` (${c.kind === 'dir' ? 'directory' : c.kind})` : ''}`,
    probe: (c) => { const p = shq(c.path); return `if [ -L ${p} ]; then echo symlink; elif [ -d ${p} ]; then echo dir; elif [ -f ${p} ]; then echo file; elif [ -e ${p} ]; then echo other; else echo missing; fi`; },
    evaluate: (c, r) => {
      const k = r.stdout.trim();
      if (k === 'missing') return fail('does not exist', c.kind === 'any' ? 'exists' : c.kind);
      if (c.kind !== 'any' && k !== c.kind) return fail(k, c.kind);
      return ok(k, c.kind === 'any' ? 'exists' : c.kind);
    },
  },
  path_absent: {
    group: 'Files',
    label: (c) => `${c.path} does not exist`,
    probe: (c) => `[ -e ${shq(c.path)} ] || [ -L ${shq(c.path)} ] && echo present || echo absent`,
    evaluate: (_c, r) => (r.stdout.trim() === 'absent' ? ok('absent', 'absent') : fail('still present', 'absent')),
  },
  owner: {
    group: 'Permissions',
    label: (c) => `${c.path} owned by ${[c.user, c.group].filter(Boolean).join(':')}`,
    probe: (c) => `stat -c '%U %G' -- ${shq(c.path)} 2>/dev/null || echo __MISSING__`,
    evaluate: (c, r) => {
      if (r.stdout.includes('__MISSING__')) return fail('path does not exist', `${c.user ?? '*'}:${c.group ?? '*'}`);
      const [u, g] = r.stdout.trim().split(' ');
      const exp = `${c.user ?? '*'}:${c.group ?? '*'}`;
      return (!c.user || c.user === u) && (!c.group || c.group === g) ? ok(`${u}:${g}`, exp) : fail(`${u}:${g}`, exp);
    },
  },
  mode: {
    group: 'Permissions',
    label: (c) => `${c.path} has mode ${c.mode}`,
    probe: (c) => `stat -c '%a %A' -- ${shq(c.path)} 2>/dev/null || echo __MISSING__`,
    evaluate: (c, r) => {
      if (r.stdout.includes('__MISSING__')) return fail('path does not exist', c.mode);
      const [oct, sym] = r.stdout.trim().split(' ');
      return normMode(oct) === normMode(c.mode) ? ok(`${oct} (${sym})`, c.mode) : fail(`${oct} (${sym})`, c.mode);
    },
  },
  file_contains: {
    group: 'Files',
    label: (c) => `${c.path} ${c.negate ? 'does not contain' : 'contains'} ${c.fixed ? `"${c.pattern}"` : `/${c.pattern}/`}`,
    probe: (c) => `[ -f ${shq(c.path)} ] || { echo missing; exit 0; }; grep -${c.fixed ? 'F' : 'E'}q -- ${shq(c.pattern)} ${shq(c.path)} && echo match || echo nomatch`,
    evaluate: (c, r) => {
      const v = r.stdout.trim();
      if (v === 'missing') return fail('file does not exist', c.negate ? 'no match' : 'match');
      const matched = v === 'match';
      return matched !== !!c.negate ? ok(matched ? 'match found' : 'no match', c.negate ? 'no match' : 'match') : fail(matched ? 'match found' : 'no match', c.negate ? 'no match' : 'match');
    },
  },
  symlink: {
    group: 'Files',
    label: (c) => `${c.path} is a symbolic link to ${c.target}`,
    probe: (c) => `[ -L ${shq(c.path)} ] && readlink -- ${shq(c.path)} || echo __NOTLINK__`,
    evaluate: (c, r) => {
      const t = r.stdout.trim();
      if (t === '__NOTLINK__') return fail('not a symbolic link', `→ ${c.target}`);
      return t === c.target ? ok(`→ ${t}`, `→ ${c.target}`) : fail(`→ ${t}`, `→ ${c.target}`);
    },
  },
  hardlink: {
    group: 'Files',
    label: (c) => `${c.path} is a hard link to ${c.other}`,
    probe: (c) => `stat -c '%d:%i %h' -- ${shq(c.path)} ${shq(c.other)} 2>/dev/null || echo __MISSING__`,
    evaluate: (c, r) => {
      if (r.stdout.includes('__MISSING__')) return fail('one of the paths does not exist', `same inode as ${c.other}`);
      const [a, b] = lines(r.stdout).map((l) => l.split(' ')[0]);
      return a === b ? ok(`same inode (${a})`, 'same inode') : fail('different inodes', 'same inode');
    },
  },
  output_file: {
    group: 'Command Output',
    label: (c) => `${c.path} contains the correct result`,
    probe: (c) => `echo '### reference'; ( ${c.reference} ) 2>/dev/null; echo '### learner'; if [ -f ${shq(c.path)} ]; then cat -- ${shq(c.path)}; else echo __MISSING__; fi`,
    evaluate: (c, r) => {
      const s = sections(r.stdout);
      if ((s.learner ?? '').trim() === '__MISSING__') return fail('file does not exist', `${c.path} with the expected lines`);
      const prep = (t: string) => {
        let ls = t.split('\n').map((l) => l.trimEnd());
        if (c.ignore_blank) ls = ls.filter((l) => l.trim() !== '');
        return c.sort ? [...ls].sort() : ls;
      };
      const want = prep(s.reference ?? '');
      const have = prep(s.learner ?? '');
      const same = want.length === have.length && want.every((l, i) => l === have[i]);
      if (same) return ok(`${have.length} lines, all correct`, `${want.length} lines`);
      const missing = want.filter((l) => !have.includes(l)).length;
      const extra = have.filter((l) => !want.includes(l)).length;
      return fail(`${have.length} lines (${missing} missing, ${extra} unexpected${!missing && !extra ? ', order differs' : ''})`, `${want.length} lines`);
    },
  },
  umask: {
    group: 'Permissions',
    label: (c) => `${c.user}'s login shell uses umask ${c.value}`,
    probe: (c) => `runuser -l ${shq(c.user)} -c umask 2>/dev/null | tail -n1 || echo __ERR__`,
    evaluate: (c, r) => {
      const v = r.stdout.trim();
      return normMode(v) === normMode(c.value) ? ok(v, c.value) : fail(v || 'unknown', c.value);
    },
  },
  archive: {
    group: 'Files',
    label: (c) => `${c.path} is a valid ${c.compression && c.compression !== 'none' ? `${c.compression}-compressed ` : ''}tar archive`,
    probe: (c) => `[ -f ${shq(c.path)} ] || { echo '### type'; echo missing; exit 0; }; echo '### type'; file -b -- ${shq(c.path)}; echo '### list'; tar -tf ${shq(c.path)} 2>&1; echo "### rc"; echo $?`,
    evaluate: (c, r) => {
      const s = sections(r.stdout);
      const type = (s.type ?? '').trim();
      if (type === 'missing') return fail('file does not exist', 'tar archive');
      const comp = /gzip/i.test(type) ? 'gzip' : /bzip2/i.test(type) ? 'bzip2' : /XZ/i.test(type) ? 'xz' : /tar archive/i.test(type) ? 'none' : 'unknown';
      if ((s.rc ?? '').trim() !== '0') return fail(`not a readable tar archive (${type})`, 'tar archive');
      if (c.compression && comp !== c.compression) return fail(`${comp} (${type})`, c.compression);
      const entries = lines(s.list ?? '').map((e) => e.replace(/^\.?\//, '').replace(/\/$/, ''));
      const missing = (c.contains ?? []).filter((want) => !entries.some((e) => e === want.replace(/^\.?\//, '').replace(/\/$/, '') || e.endsWith('/' + want.replace(/^\.?\//, '').replace(/\/$/, ''))));
      if (missing.length) return fail(`missing: ${missing.join(', ')}`, `contains ${c.contains!.join(', ')}`);
      return ok(`${comp}, ${entries.length} entries`, c.compression ?? 'tar archive');
    },
  },
  command: {
    group: 'System',
    label: (c) => `\`${c.run}\` ${c.stdout_regex || c.stdout_equals !== undefined ? 'returns the expected output' : `exits ${c.expect_exit}`}`,
    probe: (c) => (c.as_user ? `runuser -l ${shq(c.as_user)} -c ${shq(c.run)} 2>&1; echo "### rc"; echo $?` : `( ${c.run} ) 2>&1; echo "### rc"; echo $?`),
    evaluate: (c, r) => {
      const [out, rc] = r.stdout.split('### rc');
      const code = Number((rc ?? '').trim());
      const shown = out.trim().split('\n').slice(0, 4).join(' ⏎ ').slice(0, 200);
      if (code !== c.expect_exit) return fail(`exit ${code}${shown ? `: ${shown}` : ''}`, `exit ${c.expect_exit}`);
      if (c.stdout_equals !== undefined && out.trim() !== c.stdout_equals.trim()) return fail(shown || '(no output)', c.stdout_equals);
      if (c.stdout_regex && !new RegExp(c.stdout_regex, 'm').test(out)) return fail(shown || '(no output)', `output matching /${c.stdout_regex}/`);
      return ok(shown || `exit ${code}`, 'as expected');
    },
  },

  // ===== services, software, scheduling
  service: {
    group: 'Services',
    label: (c) => `${c.unit} is ${[c.active === undefined ? null : c.active ? 'running' : 'stopped', c.enabled === undefined ? null : c.enabled ? 'enabled at boot' : 'disabled at boot'].filter(Boolean).join(' and ')}`,
    probe: (c) => `echo active=$(systemctl is-active ${shq(c.unit)} 2>/dev/null); echo enabled=$(systemctl is-enabled ${shq(c.unit)} 2>/dev/null)`,
    evaluate: (c, r) => {
      const v = kv(r.stdout);
      const active = v.active === 'active';
      const enabled = v.enabled === 'enabled' || v.enabled === 'alias';
      const observed = `${v.active || 'unknown'}, ${v.enabled || 'not-found'}`;
      const exp = [c.active === undefined ? '' : c.active ? 'active' : 'inactive', c.enabled === undefined ? '' : c.enabled ? 'enabled' : 'disabled'].filter(Boolean).join(', ');
      if (c.active !== undefined && active !== c.active) return fail(observed, exp);
      if (c.enabled !== undefined && enabled !== c.enabled) return fail(observed, exp);
      return ok(observed, exp);
    },
  },
  default_target: {
    group: 'Boot',
    label: (c) => `Default boot target is ${c.target}`,
    probe: () => 'systemctl get-default',
    evaluate: (c, r) => (r.stdout.trim() === c.target ? ok(r.stdout.trim(), c.target) : fail(r.stdout.trim(), c.target)),
  },
  package: {
    group: 'Software',
    label: (c) => `Package ${c.name} is ${c.installed ? 'installed' : 'not installed'}`,
    probe: (c) => `rpm -q ${shq(c.name)} 2>&1; echo rc=$?`,
    evaluate: (c, r) => {
      const inst = kv(r.stdout).rc === '0';
      const observed = inst ? lines(r.stdout)[0] : 'not installed';
      return inst === c.installed ? ok(observed, c.installed ? 'installed' : 'not installed') : fail(observed, c.installed ? 'installed' : 'not installed');
    },
  },
  repo: {
    group: 'Software',
    label: (c) => `A repository for ${c.baseurl} is configured${c.enabled ? ' and enabled' : ''}`,
    probe: () => `for f in /etc/yum.repos.d/*.repo; do [ -f "$f" ] && { echo "### file"; echo "$f"; cat "$f"; echo; }; done; true`,
    evaluate: (c, r) => {
      const repos: { id: string; baseurl: string[]; enabled: boolean; gpgcheck?: boolean }[] = [];
      let cur: (typeof repos)[number] | null = null;
      for (const raw of r.stdout.split('\n')) {
        const l = raw.trim();
        const sec = l.match(/^\[(.+)\]$/);
        if (sec) { cur = { id: sec[1], baseurl: [], enabled: true }; repos.push(cur); continue; }
        if (!cur) continue;
        const m = l.match(/^([a-z_]+)\s*=\s*(.*)$/i);
        if (!m) { if (l && !l.startsWith('#') && cur.baseurl.length && /^\S+:\/\//.test(l)) cur.baseurl.push(l); continue; }
        const k = m[1].toLowerCase();
        if (k === 'baseurl') cur.baseurl.push(...m[2].split(/[\s,]+/).filter(Boolean));
        if (k === 'enabled') cur.enabled = !/^(0|false|no)$/i.test(m[2].trim());
        if (k === 'gpgcheck') cur.gpgcheck = !/^(0|false|no)$/i.test(m[2].trim());
      }
      const norm = (u: string) => u.replace(/\/+$/, '');
      const hit = repos.find((x) => x.baseurl.some((u) => norm(u) === norm(c.baseurl)));
      if (!hit) return fail(repos.length ? `repositories: ${repos.map((x) => x.id).join(', ')}` : 'no repository files', c.baseurl);
      if (hit.enabled !== c.enabled) return fail(`[${hit.id}] enabled=${hit.enabled ? 1 : 0}`, `enabled=${c.enabled ? 1 : 0}`);
      if (c.gpgcheck !== undefined && (hit.gpgcheck ?? true) !== c.gpgcheck) return fail(`[${hit.id}] gpgcheck=${hit.gpgcheck === false ? 0 : 1}`, `gpgcheck=${c.gpgcheck ? 1 : 0}`);
      return ok(`[${hit.id}] ${c.baseurl}`, c.baseurl);
    },
  },
  flatpak_remote: {
    group: 'Software',
    label: (c) => `Flatpak remote ${c.name} is configured`,
    probe: () => 'flatpak remotes --system --columns=name,url 2>&1 || true',
    evaluate: (c, r) => {
      const rows = lines(r.stdout).map((l) => l.split(/\s+/));
      const hit = rows.find((x) => x[0] === c.name);
      if (!hit) return fail(rows.length ? rows.map((x) => x[0]).join(', ') : 'no remotes', c.name);
      if (c.url && hit[1]?.replace(/\/+$/, '') !== c.url.replace(/\/+$/, '')) return fail(`${hit[0]} ${hit[1]}`, `${c.name} ${c.url}`);
      return ok(hit.join(' '), c.name);
    },
  },
  flatpak_app: {
    group: 'Software',
    label: (c) => `Flatpak application ${c.ref} is ${c.installed ? 'installed' : 'not installed'}`,
    probe: () => 'flatpak list --app --columns=application 2>/dev/null || true',
    evaluate: (c, r) => {
      const has = lines(r.stdout).map((l) => l.trim()).includes(c.ref);
      return has === c.installed ? ok(has ? 'installed' : 'not installed', c.installed ? 'installed' : 'not installed') : fail(has ? 'installed' : 'not installed', c.installed ? 'installed' : 'not installed');
    },
  },
  cron: {
    group: 'Scheduling',
    label: (c) => `${c.user}'s crontab has the requested job`,
    probe: (c) => `crontab -l -u ${shq(c.user)} 2>&1 || true`,
    evaluate: (c, r) => {
      const jobs = lines(r.stdout).filter((l) => !/^\s*#/.test(l) && !/^no crontab/i.test(l));
      const re = new RegExp(c.pattern);
      const hit = jobs.find((j) => re.test(j));
      return hit ? ok(hit, `/${c.pattern}/`) : fail(jobs.length ? jobs.join(' | ') : 'no crontab', `/${c.pattern}/`);
    },
  },
  timer: {
    group: 'Scheduling',
    label: (c) => `Timer ${c.unit} is ${[c.active ? 'active' : null, c.enabled ? 'enabled' : null].filter(Boolean).join(' and ') || 'configured'}`,
    probe: (c) => `echo active=$(systemctl is-active ${shq(c.unit)} 2>/dev/null); echo enabled=$(systemctl is-enabled ${shq(c.unit)} 2>/dev/null)`,
    evaluate: (c, r) => {
      const v = kv(r.stdout);
      const observed = `${v.active}, ${v.enabled}`;
      if (c.active !== undefined && (v.active === 'active') !== c.active) return fail(observed, c.active ? 'active' : 'inactive');
      if (c.enabled !== undefined && (v.enabled === 'enabled') !== c.enabled) return fail(observed, c.enabled ? 'enabled' : 'disabled');
      return ok(observed, 'as requested');
    },
  },
  tuned_profile: {
    group: 'System',
    label: (c) => `Active tuning profile is ${c.profile}`,
    probe: () => 'echo active=$(tuned-adm active 2>/dev/null | sed -n "s/^Current active profile: //p"); echo saved=$(cat /etc/tuned/active_profile 2>/dev/null)',
    evaluate: (c, r) => {
      const v = kv(r.stdout);
      if (v.active !== c.profile) return fail(`active: ${v.active || 'none'}`, c.profile);
      if (v.saved && v.saved !== c.profile) return fail(`active ${v.active}, saved ${v.saved}`, c.profile);
      return ok(v.active, c.profile);
    },
  },
  chrony_source: {
    group: 'System',
    label: (c) => `chronyd uses ${c.server} as a time source`,
    probe: () => `grep -hE '^\\s*(server|pool)\\s' /etc/chrony.conf /etc/chrony.d/*.conf 2>/dev/null; echo "### svc"; systemctl is-enabled chronyd 2>/dev/null`,
    evaluate: (c, r) => {
      const [conf, svc] = r.stdout.split('### svc');
      const sources = lines(conf).map((l) => l.trim().split(/\s+/)[1]);
      if (!sources.includes(c.server)) return fail(sources.length ? sources.join(', ') : 'no sources', c.server);
      if ((svc ?? '').trim() !== 'enabled') return fail(`source configured but chronyd is ${(svc ?? '').trim() || 'not enabled'}`, 'chronyd enabled');
      return ok(`source ${c.server}, chronyd enabled`, c.server);
    },
  },
  journal_persistent: {
    group: 'Logging',
    label: () => 'The systemd journal is stored persistently',
    probe: () => `echo storage=$(grep -hE '^\\s*Storage=' /etc/systemd/journald.conf /etc/systemd/journald.conf.d/*.conf /usr/lib/systemd/journald.conf.d/*.conf 2>/dev/null | tail -n1 | cut -d= -f2); ls /var/log/journal/$(cat /etc/machine-id)/system.journal >/dev/null 2>&1 && echo files=yes || echo files=no`,
    evaluate: (_c, r) => {
      const v = kv(r.stdout);
      const storage = (v.storage || 'auto (default)').trim();
      if (/^(volatile|none)$/.test(storage)) return fail(`Storage=${storage}`, 'persistent storage');
      if (v.files !== 'yes') return fail(`Storage=${storage}, no journal files under /var/log/journal`, 'journal files in /var/log/journal');
      return ok(`Storage=${storage}, journal in /var/log/journal`, 'persistent');
    },
  },
  kernel_arg: {
    group: 'Boot',
    label: (c) => `Default kernel ${c.present ? 'boots with' : 'does not boot with'} "${c.arg}"`,
    probe: () => 'grubby --info=DEFAULT 2>/dev/null | sed -n "s/^args=//p" | tr -d \'"\'',
    evaluate: (c, r) => {
      const args = r.stdout.trim().split(/\s+/);
      const has = args.includes(c.arg);
      return has === c.present ? ok(r.stdout.trim(), c.present ? `contains ${c.arg}` : `without ${c.arg}`) : fail(r.stdout.trim() || 'unknown', c.present ? `contains ${c.arg}` : `without ${c.arg}`);
    },
  },

  // ===== networking
  nm_connection: {
    group: 'Network',
    label: (c) => `NetworkManager profile "${c.name}" is configured as requested`,
    probe: (c) => `nmcli -t -f connection.id,connection.interface-name,connection.autoconnect,ipv4.method,ipv4.addresses,ipv4.gateway,ipv4.dns,ipv6.method,ipv6.addresses connection show ${shq(c.name)} 2>&1 || echo __NOCONN__`,
    evaluate: (c, r) => {
      if (r.stdout.includes('__NOCONN__')) return fail(`no profile named "${c.name}"`, `profile ${c.name}`);
      const v = nmcliTerse(r.stdout);
      const bad: string[] = []; const want: string[] = [];
      const cmp = (label: string, wantV: string | undefined, have: string | undefined) => {
        if (wantV === undefined) return;
        want.push(`${label} ${wantV}`);
        if ((have ?? '') !== wantV) bad.push(`${label} ${have || 'unset'}`);
      };
      cmp('device', c.device, v['connection.interface-name']);
      cmp('ipv4.method', c.method4, v['ipv4.method']);
      if (c.address4) { want.push(`address ${c.address4}`); if (!splitList(v['ipv4.addresses']).map(normCidr).includes(normCidr(c.address4))) bad.push(`addresses ${v['ipv4.addresses'] || 'none'}`); }
      cmp('gateway', c.gateway4, v['ipv4.gateway']);
      if (c.dns4) { want.push(`dns ${c.dns4.join(',')}`); const have = splitList(v['ipv4.dns']); if (!c.dns4.every((d) => have.includes(d))) bad.push(`dns ${have.join(',') || 'none'}`); }
      cmp('ipv6.method', c.method6, v['ipv6.method']);
      if (c.address6) { want.push(`address ${c.address6}`); if (!splitList(v['ipv6.addresses']).map(normCidr).includes(normCidr(c.address6))) bad.push(`ipv6 addresses ${v['ipv6.addresses'] || 'none'}`); }
      if (c.autoconnect !== undefined) { want.push(`autoconnect ${yes(c.autoconnect)}`); if ((v['connection.autoconnect'] === 'yes') !== c.autoconnect) bad.push(`autoconnect ${v['connection.autoconnect']}`); }
      const observed = `${v['ipv4.method']} ${v['ipv4.addresses'] || ''} gw ${v['ipv4.gateway'] || '-'} dns ${v['ipv4.dns'] || '-'}${v['ipv6.addresses'] ? ` v6 ${v['ipv6.addresses']}` : ''}, autoconnect ${v['connection.autoconnect']}`;
      return bad.length ? fail(bad.join('; '), want.join(', ')) : ok(observed, want.join(', '));
    },
  },
  ip_address: {
    group: 'Network',
    label: (c) => `${c.device} has address ${c.cidr}`,
    probe: (c) => `ip -j addr show dev ${shq(c.device)} 2>/dev/null || echo '[]'`,
    evaluate: (c, r) => {
      const j = parseJson<{ addr_info?: { local: string; prefixlen: number }[] }[]>(r.stdout) ?? [];
      const addrs = (j[0]?.addr_info ?? []).map((a) => `${a.local}/${a.prefixlen}`.toLowerCase());
      return addrs.includes(normCidr(c.cidr)) ? ok(addrs.join(', '), c.cidr) : fail(addrs.join(', ') || 'no addresses / no such device', c.cidr);
    },
  },
  hostname: {
    group: 'Network',
    label: (c) => `Static hostname is ${c.name}`,
    probe: () => 'echo static=$(hostnamectl hostname --static 2>/dev/null || cat /etc/hostname); echo file=$(cat /etc/hostname 2>/dev/null)',
    evaluate: (c, r) => {
      const v = kv(r.stdout);
      const h = (v.static || v.file || '').trim().toLowerCase();
      return h === c.name.toLowerCase() ? ok(h, c.name) : fail(h || 'unset', c.name);
    },
  },
  resolves: {
    group: 'Name Resolution',
    label: (c) => `${c.name} resolves${c.address ? ` to ${c.address}` : ''}`,
    probe: (c) => `getent ahostsv4 ${shq(c.name)} | awk '{print $1}' | sort -u; getent hosts ${shq(c.name)} | awk '{print $1}'`,
    evaluate: (c, r) => {
      const addrs = [...new Set(lines(r.stdout).map((l) => l.trim()))];
      if (!addrs.length) return fail('does not resolve', c.address ?? 'resolvable');
      if (c.address && !addrs.includes(c.address)) return fail(addrs.join(', '), c.address);
      return ok(addrs.join(', '), c.address ?? 'resolvable');
    },
  },
  route: {
    group: 'Network',
    label: (c) => `Route to ${c.destination}${c.via ? ` via ${c.via}` : ''}`,
    probe: (c) => `ip -j route show ${c.destination === 'default' ? 'default' : shq(c.destination)} 2>/dev/null || echo '[]'`,
    evaluate: (c, r) => {
      const j = parseJson<{ dst: string; gateway?: string; dev?: string }[]>(r.stdout) ?? [];
      if (!j.length) return fail('no such route', c.via ? `via ${c.via}` : 'present');
      const gws = j.map((x) => x.gateway ?? `dev ${x.dev}`);
      if (c.via && !j.some((x) => x.gateway === c.via)) return fail(`via ${gws.join(', ')}`, `via ${c.via}`);
      return ok(`via ${gws.join(', ')}`, c.via ? `via ${c.via}` : 'present');
    },
  },
  tcp_reachable: {
    group: 'Network',
    label: (c) => `${c.host}:${c.port} is ${c.expect ? 'reachable' : 'blocked'}${c.from ? ` from ${c.from}` : ''}`,
    runOn: (c) => c.from,
    probe: (c) => `timeout 6 bash -c ${shq(`exec 3<>/dev/tcp/${c.host}/${c.port}`)} 2>/dev/null && echo open || echo closed`,
    evaluate: (c, r) => {
      const open = r.stdout.trim() === 'open';
      return open === c.expect ? ok(open ? 'connection accepted' : 'connection refused / filtered', c.expect ? 'reachable' : 'blocked') : fail(open ? 'connection accepted' : 'connection refused / filtered', c.expect ? 'reachable' : 'blocked');
    },
  },
  http: {
    group: 'Service Reachability',
    label: (c) => `${c.url} answers ${c.status}${c.from ? ` from ${c.from}` : ''}`,
    runOn: (c) => c.from,
    probe: (c) => `curl -s -m 10 -o /tmp/.ifr-http-body -w '%{http_code}' ${shq(c.url)}; echo; echo '### body'; head -c 2000 /tmp/.ifr-http-body 2>/dev/null; rm -f /tmp/.ifr-http-body`,
    evaluate: (c, r) => {
      const [code, body] = r.stdout.split('### body');
      const status = Number(code.trim());
      if (!status) return fail('no HTTP answer (connection failed)', `HTTP ${c.status}`);
      if (status !== c.status) return fail(`HTTP ${status}`, `HTTP ${c.status}`);
      if (c.body_regex && !new RegExp(c.body_regex).test(body ?? '')) return fail(`HTTP ${status}, body did not match`, `body /${c.body_regex}/`);
      return ok(`HTTP ${status}`, `HTTP ${c.status}`);
    },
  },

  // ===== firewalld
  firewall_running: {
    group: 'Firewall',
    label: () => 'firewalld is running and enabled',
    probe: () => 'echo state=$(firewall-cmd --state 2>&1); echo enabled=$(systemctl is-enabled firewalld 2>/dev/null)',
    evaluate: (_c, r) => {
      const v = kv(r.stdout);
      return v.state === 'running' && v.enabled === 'enabled' ? ok('running, enabled', 'running, enabled') : fail(`${v.state}, ${v.enabled}`, 'running, enabled');
    },
  },
  firewall_service: {
    group: 'Firewall',
    label: (c) => `Service ${c.service} is ${c.allowed ? 'allowed' : 'not allowed'}${c.zone ? ` in zone ${c.zone}` : ''} (${[c.runtime && 'runtime', c.permanent && 'permanent'].filter(Boolean).join(' + ')})`,
    probe: (c) => { const z = c.zone ? ` --zone=${shq(c.zone)}` : ''; return `firewall-cmd${z} --query-service=${shq(c.service)} >/dev/null 2>&1 && echo runtime=yes || echo runtime=no; firewall-cmd --permanent${z} --query-service=${shq(c.service)} >/dev/null 2>&1 && echo permanent=yes || echo permanent=no`; },
    evaluate: (c, r) => fwEval(c, kv(r.stdout)),
  },
  firewall_port: {
    group: 'Firewall',
    label: (c) => `Port ${c.port}/${c.protocol} is ${c.allowed ? 'open' : 'closed'}${c.zone ? ` in zone ${c.zone}` : ''} (${[c.runtime && 'runtime', c.permanent && 'permanent'].filter(Boolean).join(' + ')})`,
    probe: (c) => { const z = c.zone ? ` --zone=${shq(c.zone)}` : ''; const p = shq(`${c.port}/${c.protocol}`); return `firewall-cmd${z} --query-port=${p} >/dev/null 2>&1 && echo runtime=yes || echo runtime=no; firewall-cmd --permanent${z} --query-port=${p} >/dev/null 2>&1 && echo permanent=yes || echo permanent=no`; },
    evaluate: (c, r) => fwEval(c, kv(r.stdout)),
  },
  firewall_default_zone: {
    group: 'Firewall',
    label: (c) => `Default firewall zone is ${c.zone}`,
    probe: () => 'firewall-cmd --get-default-zone 2>&1',
    evaluate: (c, r) => (r.stdout.trim() === c.zone ? ok(c.zone, c.zone) : fail(r.stdout.trim(), c.zone)),
  },

  // ===== SELinux
  selinux_mode: {
    group: 'SELinux',
    label: (c) => `SELinux is ${[c.runtime && `${c.runtime} now`, c.config && `${c.config} at boot`].filter(Boolean).join(' and ')}`,
    probe: () => `echo runtime=$(getenforce 2>/dev/null | tr A-Z a-z); echo config=$(sed -n 's/^SELINUX=//p' /etc/selinux/config | tr -d ' "' | tr A-Z a-z)`,
    evaluate: (c, r) => {
      const v = kv(r.stdout);
      const observed = `running ${v.runtime || 'unknown'}, config ${v.config || 'unset'}`;
      if (c.runtime && v.runtime !== c.runtime) return fail(observed, `running ${c.runtime}`);
      if (c.config && v.config !== c.config) return fail(observed, `config ${c.config}`);
      return ok(observed, [c.runtime && `running ${c.runtime}`, c.config && `config ${c.config}`].filter(Boolean).join(', '));
    },
  },
  selinux_file_type: {
    group: 'SELinux',
    label: (c) => `${c.path}${c.recursive ? ' (recursively)' : ''} has SELinux type ${c.setype}`,
    probe: (c) => (c.recursive
      ? `[ -e ${shq(c.path)} ] || { echo __MISSING__; exit 0; }; find ${shq(c.path)} -exec stat -c '%C|%n' {} + 2>/dev/null`
      : `stat -c '%C|%n' -- ${shq(c.path)} 2>/dev/null || echo __MISSING__`),
    evaluate: (c, r) => {
      if (r.stdout.includes('__MISSING__')) return fail('path does not exist', c.setype);
      const rows = lines(r.stdout).map((l) => { const [ctx, ...name] = l.split('|'); return { type: ctx.split(':')[2] ?? '?', name: name.join('|') }; });
      const wrong = rows.filter((x) => x.type !== c.setype);
      if (!wrong.length) return ok(c.recursive ? `${rows.length} paths, all ${c.setype}` : rows[0]?.type ?? '?', c.setype);
      return fail(c.recursive ? `${wrong.length}/${rows.length} wrong, e.g. ${wrong[0].name}: ${wrong[0].type}` : wrong[0].type, c.setype);
    },
  },
  selinux_default_type: {
    group: 'SELinux',
    label: (c) => `SELinux policy labels ${c.path} as ${c.setype} (persistent rule)`,
    probe: (c) => `matchpathcon -n ${shq(c.path)} 2>&1 || selabel_lookup -b file -k ${shq(c.path)} 2>&1`,
    evaluate: (c, r) => {
      const ctx = lines(r.stdout).map((l) => l.replace(/^Default context:\s*/, '').trim()).find((l) => l.split(':').length >= 3) ?? '';
      const type = ctx.split(':')[2];
      return type === c.setype ? ok(ctx, c.setype) : fail(ctx || r.stdout.trim(), c.setype);
    },
  },
  selinux_port: {
    group: 'SELinux',
    label: (c) => `Port ${c.port}/${c.protocol} is labeled ${c.setype}`,
    probe: (c) => `semanage port -l 2>/dev/null | awk -v t=${shq(c.setype)} -v p=${shq(c.protocol)} '$1==t && $2==p {$1="";$2=""; print}'`,
    evaluate: (c, r) => {
      const list = r.stdout.trim();
      return portInList(list, c.port) ? ok(`${c.setype}: ${list}`, `${c.port}/${c.protocol}`) : fail(`${c.setype}: ${list || 'no ports'}`, `${c.port}/${c.protocol}`);
    },
  },
  selinux_boolean: {
    group: 'SELinux',
    label: (c) => `Boolean ${c.name} is ${c.value ? 'on' : 'off'}${c.persistent ? ' persistently' : ''}`,
    probe: (c) => `getsebool ${shq(c.name)} 2>&1; echo '### persistent'; semanage boolean -l 2>/dev/null | awk -v b=${shq(c.name)} '$1==b {print}'`,
    evaluate: (c, r) => {
      const [now, pers] = r.stdout.split('### persistent');
      const cur = /-->\s*on/.test(now) ? true : /-->\s*off/.test(now) ? false : undefined;
      if (cur === undefined) return fail(now.trim() || 'unknown boolean', c.value ? 'on' : 'off');
      const m = (pers ?? '').match(/\(\s*(on|off)\s*,\s*(on|off)\s*\)/);
      const def = m ? m[2] === 'on' : undefined;
      const observed = `current ${cur ? 'on' : 'off'}${def !== undefined ? `, persistent ${def ? 'on' : 'off'}` : ''}`;
      if (cur !== c.value) return fail(observed, c.value ? 'on' : 'off');
      if (c.persistent && def !== undefined && def !== c.value) return fail(`${observed} (runtime only: lost at reboot)`, `${c.value ? 'on' : 'off'} persistently (setsebool -P)`);
      return ok(observed, `${c.value ? 'on' : 'off'}`);
    },
  },
  selinux_process_type: {
    group: 'SELinux',
    label: (c) => `Process ${c.process} runs in domain ${c.setype}`,
    probe: (c) => `ps -eo label=,comm= | awk -v p=${shq(c.process)} '$2==p {print $1}' | sort -u`,
    evaluate: (c, r) => {
      const types = lines(r.stdout).map((l) => l.split(':')[2]);
      if (!types.length) return fail('process not running', c.setype);
      return types.every((t) => t === c.setype) ? ok(types.join(', '), c.setype) : fail(types.join(', '), c.setype);
    },
  },

  // ===== storage
  partition_table: {
    group: 'Partitions',
    label: (c) => `${c.disk} has a ${c.table.toUpperCase()} partition table`,
    probe: (c) => LSBLK(c.disk),
    evaluate: (c, r) => {
      const d = lsblkDisk(r.stdout);
      if (!d) return fail('disk not found', c.table);
      return d.pttype === c.table ? ok(c.table.toUpperCase(), c.table.toUpperCase()) : fail(d.pttype ? d.pttype.toUpperCase() : 'no partition table', c.table.toUpperCase());
    },
  },
  partition: {
    group: 'Partitions',
    label: (c) => `${c.disk} has ${c.number ? `partition ${c.number}` : 'a partition'}${c.parttype !== 'any' ? ` of type ${c.parttype}` : ''}${c.min_mib || c.max_mib ? ` sized ${[c.min_mib && `≥ ${fmtMib(c.min_mib)}`, c.max_mib && `≤ ${fmtMib(c.max_mib)}`].filter(Boolean).join(' and ')}` : ''}`,
    probe: (c) => LSBLK(c.disk),
    evaluate: (c, r) => {
      const d = lsblkDisk(r.stdout);
      if (!d) return fail('disk not found', 'partition');
      const parts = (d.children ?? []).filter((p) => p.type === 'part');
      const describe = (p: LsblkDev) => `${p.path} ${fmtMib(mib(p.size))} ${p.parttypename ?? p.parttype ?? ''}`.trim();
      const matches = parts.filter((p) => {
        if (c.number && partNumber(p) !== c.number) return false;
        if (c.parttype !== 'any' && !GPT_TYPES[c.parttype].includes((p.parttype ?? '').toLowerCase())) return false;
        if (c.name && p.partlabel !== c.name) return false;
        return sizeOk(mib(p.size), c).pass;
      });
      const expected = [c.number ? `#${c.number}` : '', c.parttype !== 'any' ? c.parttype : '', sizeOk(0, c).expected, c.name ? `name ${c.name}` : ''].filter(Boolean).join(', ') || 'a partition';
      return matches.length ? ok(describe(matches[0]), expected) : fail(parts.length ? parts.map(describe).join('; ') : 'no partitions', expected);
    },
  },
  partition_count: {
    group: 'Partitions',
    label: (c) => `${c.disk} has exactly ${c.count} partition(s)`,
    probe: (c) => LSBLK(c.disk),
    evaluate: (c, r) => {
      const d = lsblkDisk(r.stdout);
      const n = (d?.children ?? []).filter((p) => p.type === 'part').length;
      return n === c.count ? ok(String(n), String(c.count)) : fail(String(n), String(c.count));
    },
  },
  filesystem: {
    group: 'File Systems',
    label: (c) => `${c.device} holds a ${c.fstype} file system${c.fs_label ? ` labeled ${c.fs_label}` : ''}`,
    probe: (c) => `blkid -o export -- "${resolveDev(shq(c.device))}" 2>/dev/null || echo __NOFS__`,
    evaluate: (c, r) => {
      if (r.stdout.includes('__NOFS__')) return fail('no file system signature (or no such device)', c.fstype);
      const v = kv(r.stdout);
      if (v.TYPE !== c.fstype) return fail(v.TYPE ?? 'unknown', c.fstype);
      if (c.fs_label && v.LABEL !== c.fs_label) return fail(`${v.TYPE}, label ${v.LABEL ?? 'none'}`, `${c.fstype}, label ${c.fs_label}`);
      return ok(`${v.TYPE}${v.LABEL ? `, label ${v.LABEL}` : ''}, UUID ${v.UUID}`, c.fstype);
    },
  },
  mount: {
    group: 'Mounts',
    label: (c) => (c.mounted ? `${c.mountpoint} is mounted${c.fstype ? ` (${c.fstype})` : ''}${c.source ? ` from ${c.source}` : ''}` : `${c.mountpoint} is not mounted`),
    probe: (c) => `findmnt -J -o TARGET,SOURCE,FSTYPE,OPTIONS --mountpoint ${shq(c.mountpoint)} 2>/dev/null || echo '{"filesystems":[]}'; echo '### src'; s=$(findmnt -n -o SOURCE --mountpoint ${shq(c.mountpoint)} 2>/dev/null | head -n1); echo have=$(realpath -e -- "$s" 2>/dev/null || echo "$s"); ${c.source ? `echo want=${resolveDev(shq(c.source))}` : 'true'}`,
    evaluate: (c, r) => {
      const [json, src] = r.stdout.split('### src');
      const fs = parseJson<{ filesystems: { target: string; source: string; fstype: string; options: string }[] }>(json)?.filesystems ?? [];
      const m = fs[fs.length - 1];
      if (!c.mounted) return m ? fail(`mounted from ${m.source}`, 'not mounted') : ok('not mounted', 'not mounted');
      if (!m) return fail('not mounted', `mounted at ${c.mountpoint}`);
      const observed = `${m.source} (${m.fstype}) ${m.options}`;
      if (c.fstype && m.fstype !== c.fstype) return fail(observed, c.fstype);
      if (c.source) {
        const v = kv(src ?? '');
        const norm = (s: string) => s.replace(/\/+$/, '');
        if (norm(v.have ?? '') !== norm(v.want ?? '') && norm(m.source) !== norm(c.source)) return fail(`source ${m.source}`, `source ${c.source}`);
      }
      const opts = m.options.split(',');
      const missing = (c.options ?? []).filter((o) => !opts.includes(o));
      if (missing.length) return fail(observed, `options include ${missing.join(',')}`);
      return ok(observed, `mounted at ${c.mountpoint}`);
    },
  },
  fstab: {
    group: 'Persistence',
    label: (c) => `/etc/fstab mounts ${c.mountpoint}${c.by !== 'any' ? ` by ${c.by.toUpperCase()}` : ''}`,
    probe: (c) => `cat /etc/fstab; echo '### resolved'; awk -v mp=${shq(c.mountpoint)} '$1 !~ /^#/ && ($2==mp || $2==mp"/") {print $1}' /etc/fstab | while read -r spec; do echo "$spec => ${resolveDev('"$spec"')}"; done; ${c.source ? `echo '### want'; echo ${resolveDev(shq(c.source))}` : 'true'}`,
    evaluate: (c, r) => {
      const s = r.stdout.split('### resolved');
      const entries = fstabEntries(s[0]).filter((e) => stripSlash(e.mountpoint) === stripSlash(c.mountpoint));
      if (!entries.length) return fail(`no entry for ${c.mountpoint}`, `fstab entry for ${c.mountpoint}`);
      if (entries.length > 1) return fail(`${entries.length} entries for ${c.mountpoint}`, 'exactly one entry');
      const e = entries[0];
      const [res, want] = (s[1] ?? '').split('### want');
      const resolved = lines(res).map((l) => l.split(' => ')[1]?.trim())[0] ?? '';
      const by = /^UUID=|^\/dev\/disk\/by-uuid\//.test(e.spec) ? 'uuid' : /^LABEL=|^\/dev\/disk\/by-label\//.test(e.spec) ? 'label' : 'device';
      if (c.by !== 'any' && by !== c.by) return fail(`${e.raw} (by ${by})`, `mounted by ${c.by.toUpperCase()}`);
      if (!resolved.startsWith('/dev/') && e.fstype !== 'nfs' && e.fstype !== 'nfs4' && !e.spec.includes(':')) return fail(`${e.raw} (spec does not resolve to a device)`, 'spec matches an existing device');
      if (c.fstype && e.fstype !== c.fstype) return fail(e.raw, `type ${c.fstype}`);
      if (c.source && want && resolved !== want.trim() && e.spec !== c.source) return fail(`${e.spec} → ${resolved}`, `${c.source} → ${want.trim()}`);
      const missing = (c.options ?? []).filter((o) => !e.options.includes(o));
      if (missing.length) return fail(e.raw, `options include ${missing.join(',')}`);
      return ok(e.raw, `entry for ${c.mountpoint}`);
    },
  },
  fstab_valid: {
    group: 'Persistence',
    label: () => '/etc/fstab is valid (findmnt --verify)',
    probe: () => 'findmnt --verify 2>&1; echo rc=$?',
    evaluate: (_c, r) => {
      const out = lines(r.stdout);
      const rc = kv(r.stdout).rc;
      const summary = out.find((l) => /parse errors?/.test(l)) ?? '';
      const errs = summary.match(/(\d+) errors?/);
      const nErr = errs ? Number(errs[1]) : rc === '0' ? 0 : 1;
      if (nErr === 0 && !/[1-9]\d* parse errors?/.test(summary)) return ok(summary || 'no errors', 'no errors');
      return fail(out.filter((l) => /\[E\]|error/i.test(l)).slice(0, 3).join(' · ') || summary, 'no errors');
    },
  },
  swap: {
    group: 'Swap',
    label: (c) => `${c.device ? `${c.device} is` : 'Additional swap'} ${c.active ? 'active' : 'inactive'}${c.min_mib ? ` (≥ ${fmtMib(c.min_mib)})` : ''}${c.in_fstab ? ' and configured in /etc/fstab' : ''}`,
    probe: (c) => `swapon --show=NAME,SIZE --bytes --noheadings --raw 2>/dev/null | while read -r n s; do echo "$(realpath -e -- "$n" 2>/dev/null || echo "$n") $s"; done; echo '### fstab'; awk '$1 !~ /^#/ && $3=="swap" {print $1}' /etc/fstab | while read -r spec; do echo ${resolveDev('"$spec"')}; done; echo '### want'; ${c.device ? `echo ${resolveDev(shq(c.device))}` : 'true'}`,
    evaluate: (c, r) => {
      const [act, rest] = r.stdout.split('### fstab');
      const [fst, want] = (rest ?? '').split('### want');
      const active = lines(act).map((l) => { const [n, s] = l.split(' '); return { dev: n, mib: mib(s) }; });
      const inFstab = lines(fst).map((l) => l.trim());
      const target = c.device ? (want ?? '').trim() : undefined;
      const candidates = target ? active.filter((a) => a.dev === target) : active.filter((a) => !c.min_mib || a.mib >= c.min_mib * 0.98);
      const observed = active.length ? active.map((a) => `${a.dev} ${fmtMib(a.mib)}`).join(', ') : 'no active swap';
      if (c.active && !candidates.length) return fail(observed, target ? `${target} active` : `swap ≥ ${fmtMib(c.min_mib ?? 0)}`);
      if (!c.active && target && active.some((a) => a.dev === target)) return fail(observed, `${target} inactive`);
      if (c.in_fstab) {
        const devs = target ? [target] : candidates.map((x) => x.dev);
        if (!devs.some((d) => inFstab.includes(d))) return fail(`${observed}; fstab swap: ${inFstab.join(', ') || 'none'}`, 'swap entry in /etc/fstab');
      }
      return ok(observed, 'swap configured');
    },
  },
  pv: {
    group: 'LVM',
    label: (c) => `${c.device} is ${c.present ? `a physical volume${c.vg ? ` in ${c.vg}` : ''}` : 'not a physical volume'}`,
    probe: (c) => `pvs --reportformat json -o pv_name,vg_name 2>/dev/null; echo '### want'; echo ${resolveDev(shq(c.device))}`,
    evaluate: (c, r) => {
      const [json, want] = r.stdout.split('### want');
      const pvs = parseJson<{ report: { pv: { pv_name: string; vg_name: string }[] }[] }>(json)?.report?.[0]?.pv ?? [];
      const target = (want ?? '').trim();
      const hit = pvs.find((p) => p.pv_name === target || p.pv_name === c.device);
      if (!c.present) return hit ? fail(`PV in ${hit.vg_name || 'no VG'}`, 'not a PV') : ok('not a PV', 'not a PV');
      if (!hit) return fail(pvs.length ? `PVs: ${pvs.map((p) => p.pv_name).join(', ')}` : 'no PVs', `PV ${c.device}`);
      if (c.vg && hit.vg_name !== c.vg) return fail(`PV in ${hit.vg_name || 'no VG'}`, `PV in ${c.vg}`);
      return ok(`PV${hit.vg_name ? ` in ${hit.vg_name}` : ''}`, c.vg ? `PV in ${c.vg}` : 'PV');
    },
  },
  vg: {
    group: 'LVM',
    label: (c) => `Volume group ${c.vg} ${c.present ? 'exists' : 'is removed'}`,
    probe: (c) => `vgs --reportformat json --units m --nosuffix -o vg_name,vg_size,vg_extent_size ${shq(c.vg)} 2>/dev/null || echo '{}'; echo '### pvs'; pvs --noheadings -o pv_name,vg_name 2>/dev/null | awk -v v=${shq(c.vg)} '$2==v {print $1}'${c.pvs?.length ? `; echo '### want'; ${c.pvs.map((p) => `echo ${resolveDev(shq(p))}`).join('; ')}` : ''}`,
    evaluate: (c, r) => {
      const [json, rest] = r.stdout.split('### pvs');
      const [pvsT, wantT] = (rest ?? '').split('### want');
      const vg = parseJson<{ report?: { vg: { vg_name: string; vg_size: string; vg_extent_size: string }[] }[] }>(json)?.report?.[0]?.vg?.[0];
      if (!c.present) return vg ? fail('still exists', 'removed') : ok('removed', 'removed');
      if (!vg) return fail('does not exist', `VG ${c.vg}`);
      const size = Number(vg.vg_size); const pe = Number(vg.vg_extent_size);
      const pvs = lines(pvsT).map((l) => l.trim());
      const observed = `${fmtMib(size)}, PE ${pe} MiB, PVs ${pvs.join(' ')}`;
      if (c.min_mib && size < c.min_mib * 0.98) return fail(observed, `≥ ${fmtMib(c.min_mib)}`);
      if (c.pe_size_mib && Math.abs(pe - c.pe_size_mib) > 0.01) return fail(observed, `PE size ${c.pe_size_mib} MiB`);
      if (c.pvs?.length) { const want = lines(wantT ?? '').map((l) => l.trim()); const missing = want.filter((w) => !pvs.includes(w)); if (missing.length) return fail(observed, `PVs include ${missing.join(', ')}`); }
      return ok(observed, `VG ${c.vg}`);
    },
  },
  lv: {
    group: 'LVM',
    label: (c) => `Logical volume ${c.vg}/${c.lv} ${c.present ? `exists${c.size_mib ? ` (${fmtMib(c.size_mib)})` : c.min_mib ? ` (≥ ${fmtMib(c.min_mib)})` : ''}${c.extents ? ` with ${c.extents} extents` : ''}` : 'is removed'}`,
    probe: (c) => `lvs --reportformat json --units m --nosuffix -o lv_name,vg_name,lv_size,vg_extent_size ${shq(`${c.vg}/${c.lv}`)} 2>/dev/null || echo '{}'`,
    evaluate: (c, r) => {
      const lv = parseJson<{ report?: { lv: { lv_name: string; lv_size: string; vg_extent_size: string }[] }[] }>(r.stdout)?.report?.[0]?.lv?.[0];
      if (!c.present) return lv ? fail('still exists', 'removed') : ok('removed', 'removed');
      if (!lv) return fail('does not exist', `LV ${c.vg}/${c.lv}`);
      const size = Number(lv.lv_size);
      const ext = Math.round(size / Number(lv.vg_extent_size));
      const observed = `${fmtMib(size)} (${ext} extents)`;
      if (c.extents !== undefined) return ext === c.extents ? ok(observed, `${c.extents} extents`) : fail(observed, `${c.extents} extents`);
      const s = sizeOk(size, c);
      return s.pass ? ok(observed, s.expected || 'exists') : fail(observed, s.expected);
    },
  },
  fs_size: {
    group: 'File Systems',
    label: (c) => `File system on ${c.mountpoint} is at least ${fmtMib(c.min_mib)}`,
    probe: (c) => `findmnt -n -b -o SIZE,TARGET --mountpoint ${shq(c.mountpoint)} 2>/dev/null || echo __NOTMOUNTED__`,
    evaluate: (c, r) => {
      if (r.stdout.includes('__NOTMOUNTED__') || !r.stdout.trim()) return fail('not mounted', `≥ ${fmtMib(c.min_mib)}`);
      const size = mib(r.stdout.trim().split(/\s+/)[0]);
      return size >= c.min_mib * 0.95 ? ok(fmtMib(size), `≥ ${fmtMib(c.min_mib)}`) : fail(`${fmtMib(size)} (file system not grown?)`, `≥ ${fmtMib(c.min_mib)}`);
    },
  },
  autofs_mount: {
    group: 'autofs',
    label: (c) => `Accessing ${c.path} mounts it automatically${c.source ? ` from ${c.source}` : ''}`,
    probe: (c) => `echo active=$(systemctl is-active autofs 2>/dev/null); echo enabled=$(systemctl is-enabled autofs 2>/dev/null); timeout 20 ls -- ${shq(c.path)} >/dev/null 2>&1; echo listed=$?; findmnt -n -o TARGET,SOURCE,FSTYPE --mountpoint ${shq(c.path)} 2>/dev/null | head -n1 | sed 's/^/mnt=/'`,
    evaluate: (c, r) => {
      const v = kv(r.stdout);
      if (v.active !== 'active' || v.enabled !== 'enabled') return fail(`autofs ${v.active || 'inactive'}, ${v.enabled || 'disabled'}`, 'autofs active and enabled');
      if (!v.mnt) return fail(`nothing mounted at ${c.path} after access`, `automount of ${c.path}`);
      const [, source, fstype] = v.mnt.trim().split(/\s+/);
      if (c.fstype && !fstype?.startsWith(c.fstype)) return fail(`${source} (${fstype})`, c.fstype);
      if (c.source && source !== c.source) return fail(source, c.source);
      return ok(`${source} (${fstype})`, `automount of ${c.path}`);
    },
  },

  // ===== SSH & scripts
  ssh_key_login: {
    group: 'SSH',
    label: (c) => `${c.from_user} can log in to ${c.to_user}@${c.to_host} with a key (no password)`,
    probe: (c) => `runuser -u ${shq(c.from_user)} -- ssh -o BatchMode=yes -o PasswordAuthentication=no -o StrictHostKeyChecking=accept-new -o ConnectTimeout=6 ${shq(`${c.to_user}@${c.to_host}`)} 'echo __LOGIN_OK__' 2>&1 | tail -n 3`,
    evaluate: (_c, r) => (r.stdout.includes('__LOGIN_OK__') ? ok('key login succeeded', 'key login') : fail(r.stdout.trim().split('\n').pop() || 'login failed', 'key login')),
  },
  sshd_option: {
    group: 'SSH',
    label: (c) => `sshd effective setting ${c.option} is ${c.value}`,
    probe: (c) => `sshd -T 2>/dev/null | awk -v k=${shq(c.option.toLowerCase())} '$1==k {$1=""; sub(/^ /,""); print}'`,
    evaluate: (c, r) => (r.stdout.trim().toLowerCase() === c.value.toLowerCase() ? ok(r.stdout.trim(), c.value) : fail(r.stdout.trim() || 'unset', c.value)),
  },
  script: {
    group: 'Scripts',
    label: (c) => `${c.path} runs correctly (${c.runs.length} test${c.runs.length > 1 ? 's' : ''})`,
    probe: (c) => {
      const run = (args: string[], stdin?: string) => {
        const cmd = [c.path, ...args].map(shq).join(' ');
        const full = c.as_user ? `runuser -u ${shq(c.as_user)} -- ${cmd}` : cmd;
        return `${stdin !== undefined ? `printf '%s' ${shq(stdin)} | ` : ''}timeout 20 ${full} 2>/dev/null </dev/null`;
      };
      return [`[ -f ${shq(c.path)} ] || { echo '### missing'; exit 0; }`, `[ -x ${shq(c.path)} ] && echo exec=yes || echo exec=no`,
        ...c.runs.map((x, i) => `echo '### run${i}'; ${x.stdin !== undefined ? run(x.args, x.stdin).replace(' </dev/null', '') : run(x.args)}; echo "__RC__=$?"`)].join('\n');
    },
    evaluate: (c, r) => {
      const s = sections(r.stdout);
      if ('missing' in s) return fail('script does not exist', c.path);
      if (!/exec=yes/.test(r.stdout.split('### run0')[0])) return fail('not executable', 'executable script');
      for (let i = 0; i < c.runs.length; i++) {
        const want = c.runs[i];
        const body = s[`run${i}`] ?? '';
        const rc = Number(body.match(/__RC__=(\d+)/)?.[1] ?? -1);
        const out = body.replace(/__RC__=\d+\s*$/, '').trim();
        const desc = `run ${i + 1} (${want.args.join(' ') || 'no args'})`;
        if (want.expect_exit !== undefined && rc !== want.expect_exit) return fail(`${desc}: exit ${rc}`, `exit ${want.expect_exit}`);
        if (want.stdout_equals !== undefined && out !== want.stdout_equals.trim()) return fail(`${desc}: "${out.slice(0, 120)}"`, `"${want.stdout_equals.trim()}"`);
        if (want.stdout_regex && !new RegExp(want.stdout_regex, 'm').test(out)) return fail(`${desc}: "${out.slice(0, 120)}"`, `/${want.stdout_regex}/`);
      }
      return ok(`all ${c.runs.length} runs as expected`, 'correct behaviour');
    },
  },
};

function fwEval(c: { runtime: boolean; permanent: boolean; allowed: boolean }, v: Record<string, string>): Outcome {
  const observed = `runtime ${v.runtime}, permanent ${v.permanent}`;
  const want = c.allowed ? 'yes' : 'no';
  const expected = [c.runtime && `runtime ${want}`, c.permanent && `permanent ${want}`].filter(Boolean).join(', ');
  if (c.runtime && v.runtime !== want) return fail(observed, expected);
  if (c.permanent && v.permanent !== want) return fail(`${observed}${c.allowed && v.runtime === 'yes' ? ' (runtime only: lost on reload/reboot)' : ''}`, expected);
  return ok(observed, expected);
}

export function checkImpl(c: TCheck): Impl<CheckType> {
  return impls[c.type] as unknown as Impl<CheckType>;
}
export const CHECK_GROUP = (c: TCheck) => c.section ?? checkImpl(c).group;
export const CHECK_LABEL = (c: TCheck) => c.label ?? checkImpl(c).label(c as never);
export const IMPLEMENTED_CHECKS = Object.keys(impls);
