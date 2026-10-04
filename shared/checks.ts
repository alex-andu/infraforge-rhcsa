/**
 * Grading check definitions. A check describes a property of the final machine state, never the commands typed.
 * Every check type has a typed parameter schema here and an implementation in server/grading/checks/.
 *
 * String parameters may contain lab facts such as {{servera.disk1}} or {{serverb.ip}}; they are resolved per lab
 * instance before the check runs.
 */
import { z } from 'zod';

const str = z.string().min(1);
const bool = z.boolean();
const mib = z.number().int().positive();

/** Fields every check accepts. */
const base = {
  /** Stable id inside the task; defaults to type + index. */
  id: z.string().regex(/^[a-z0-9-]+$/).optional(),
  /** Node to inspect; defaults to the lab's first node. */
  node: z.string().optional(),
  /** Human-readable label shown in results ("User jdoe exists"). Generated when omitted. */
  label: z.string().optional(),
  /** Result section in the report ("Logical Volume", "Persistence", ...). Derived from the type when omitted. */
  section: z.string().optional(),
  /** Re-run after the reboot pass (default true). Set false for checks that are legitimately runtime-only. */
  persistent: bool.optional(),
  /** Relative weight inside the task (default 1). */
  weight: z.number().positive().optional(),
};

const c = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.object({ type: z.literal(type), ...base, ...shape }).strict();

export const CheckDefs = [
  // ---- users & groups ----
  c('user_exists', { user: str, uid: z.number().int().optional(), shell: str.optional(), home: str.optional(), comment: z.string().optional(), primary_group: str.optional() }),
  c('user_absent', { user: str, home_removed: bool.optional() }),
  c('group_exists', { group: str, gid: z.number().int().optional() }),
  c('group_absent', { group: str }),
  c('group_member', { user: str, group: str, member: bool.default(true) }),
  c('password_aging', { user: str, max_days: z.number().int().optional(), min_days: z.number().int().optional(), warn_days: z.number().int().optional(), inactive_days: z.number().int().optional(), expire_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), must_change: bool.optional() }),
  c('password_set', { user: str }),
  c('password_matches', { user: str, password: str }),
  c('sudo_privilege', { user: str, command: str.optional(), all: bool.optional(), nopasswd: bool.optional(), allowed: bool.default(true) }),
  c('sudoers_valid', {}),
  c('login_defs', { key: str, value: str }),

  // ---- files & permissions ----
  c('path_exists', { path: str, kind: z.enum(['file', 'dir', 'symlink', 'any']).default('any') }),
  c('path_absent', { path: str }),
  c('owner', { path: str, user: str.optional(), group: str.optional() }),
  c('mode', { path: str, mode: z.string().regex(/^[0-7]{3,4}$/) }),
  c('file_contains', { path: str, pattern: str, negate: bool.optional(), fixed: bool.optional() }),
  c('symlink', { path: str, target: str }),
  c('hardlink', { path: str, other: str }),
  c('output_file', { path: str, reference: str, sort: bool.default(true), ignore_blank: bool.default(true) }),
  c('umask', { user: str, value: z.string().regex(/^[0-7]{3,4}$/) }),
  c('archive', { path: str, compression: z.enum(['gzip', 'bzip2', 'xz', 'none']).optional(), contains: z.array(str).optional() }),
  c('command', { run: str, as_user: str.optional(), expect_exit: z.number().int().default(0), stdout_regex: str.optional(), stdout_equals: z.string().optional() }),

  // ---- systemd, software, scheduling ----
  c('service', { unit: str, active: bool.optional(), enabled: bool.optional() }),
  c('default_target', { target: str }),
  c('package', { name: str, installed: bool.default(true) }),
  c('repo', { baseurl: str, enabled: bool.default(true), gpgcheck: bool.optional() }),
  c('flatpak_remote', { name: str, url: str.optional() }),
  c('flatpak_app', { ref: str, installed: bool.default(true) }),
  c('cron', { user: str, pattern: str }),
  c('timer', { unit: str, active: bool.optional(), enabled: bool.optional() }),
  c('tuned_profile', { profile: str }),
  c('chrony_source', { server: str }),
  c('journal_persistent', {}),
  c('kernel_arg', { arg: str, present: bool.default(true) }),

  // ---- networking ----
  c('nm_connection', {
    name: str, device: str.optional(), method4: z.enum(['manual', 'auto', 'disabled']).optional(), address4: str.optional(),
    gateway4: str.optional(), dns4: z.array(str).optional(), address6: str.optional(), method6: z.enum(['manual', 'auto', 'disabled', 'ignore']).optional(),
    autoconnect: bool.optional(),
  }),
  c('ip_address', { device: str, cidr: str }),
  c('hostname', { name: str }),
  c('resolves', { name: str, address: str.optional() }),
  c('route', { destination: str, via: str.optional() }),
  c('tcp_reachable', { host: str, port: z.number().int(), from: str.optional(), expect: bool.default(true) }),
  c('http', { url: str, from: str.optional(), status: z.number().int().default(200), body_regex: str.optional() }),

  // ---- firewalld ----
  c('firewall_running', {}),
  c('firewall_service', { service: str, zone: str.optional(), runtime: bool.default(true), permanent: bool.default(true), allowed: bool.default(true) }),
  c('firewall_port', { port: z.union([z.number().int(), str]), protocol: z.enum(['tcp', 'udp']).default('tcp'), zone: str.optional(), runtime: bool.default(true), permanent: bool.default(true), allowed: bool.default(true) }),
  c('firewall_default_zone', { zone: str }),

  // ---- SELinux ----
  c('selinux_mode', { runtime: z.enum(['enforcing', 'permissive', 'disabled']).optional(), config: z.enum(['enforcing', 'permissive', 'disabled']).optional() }),
  c('selinux_file_type', { path: str, setype: str, recursive: bool.optional() }),
  /** The type SELinux policy (including local semanage fcontext rules) assigns to a path; what restorecon would apply. */
  c('selinux_default_type', { path: str, setype: str }),
  c('selinux_port', { port: z.number().int(), protocol: z.enum(['tcp', 'udp']).default('tcp'), setype: str }),
  c('selinux_boolean', { name: str, value: bool, persistent: bool.default(true) }),
  c('selinux_process_type', { process: str, setype: str }),

  // ---- storage ----
  c('partition_table', { disk: str, table: z.enum(['gpt', 'dos']).default('gpt') }),
  c('partition', { disk: str, number: z.number().int().optional(), min_mib: mib.optional(), max_mib: mib.optional(), parttype: z.enum(['linux', 'swap', 'lvm', 'any']).default('any'), name: str.optional() }),
  c('partition_count', { disk: str, count: z.number().int().nonnegative() }),
  c('filesystem', { device: str, fstype: str, fs_label: str.optional() }),
  c('mount', { mountpoint: str, fstype: str.optional(), source: str.optional(), options: z.array(str).optional(), mounted: bool.default(true) }),
  c('fstab', { mountpoint: str, by: z.enum(['uuid', 'label', 'device', 'any']).default('any'), fstype: str.optional(), options: z.array(str).optional(), source: str.optional() }),
  c('fstab_valid', {}),
  c('swap', { device: str.optional(), min_mib: mib.optional(), active: bool.default(true), in_fstab: bool.default(true) }),
  c('pv', { device: str, vg: str.optional(), present: bool.default(true) }),
  c('vg', { vg: str, pvs: z.array(str).optional(), min_mib: mib.optional(), pe_size_mib: z.number().positive().optional(), present: bool.default(true) }),
  c('lv', { vg: str, lv: str, size_mib: mib.optional(), min_mib: mib.optional(), max_mib: mib.optional(), extents: z.number().int().optional(), tolerance_pct: z.number().min(0).max(50).default(5), present: bool.default(true) }),
  c('fs_size', { mountpoint: str, min_mib: mib }),
  c('autofs_mount', { path: str, fstype: str.optional(), source: str.optional() }),

  // ---- SSH & scripts ----
  c('ssh_key_login', { from_user: str, to_host: str, to_user: str }),
  c('sshd_option', { option: str, value: str }),
  c('script', { path: str, as_user: str.optional(), runs: z.array(z.object({ args: z.array(z.string()).default([]), stdin: z.string().optional(), expect_exit: z.number().int().optional(), stdout_regex: str.optional(), stdout_equals: z.string().optional() }).strict()).min(1) }),
] as const;

export const Check = z.discriminatedUnion('type', CheckDefs);
export type TCheck = z.infer<(typeof CheckDefs)[number]>;
export type CheckType = TCheck['type'];
export type CheckOf<T extends CheckType> = Extract<TCheck, { type: T }>;
export const CHECK_TYPES = CheckDefs.map((d) => d.shape.type.value) as CheckType[];
