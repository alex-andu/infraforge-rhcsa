import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { checkImpl } from './checks.ts';
import { Check, CHECK_TYPES, type TCheck } from '../../shared/checks.ts';

const R = (stdout: string, code = 0) => ({ stdout, stderr: '', code });
const chk = (c: Record<string, unknown>) => Check.parse(c) as TCheck;
const evalc = (c: Record<string, unknown>, out: string) => { const p = chk(c); return checkImpl(p).evaluate(p as never, R(out)); };

/** One valid example per check type, used to syntax-check every probe with bash -n. */
const SAMPLES: Record<string, Record<string, unknown>> = {
  user_exists: { user: 'jdoe', uid: 2001, shell: '/bin/bash' }, user_absent: { user: 'old', home_removed: true }, group_exists: { group: 'dev', gid: 3000 },
  group_absent: { group: 'tmp' }, group_member: { user: 'jdoe', group: 'dev' }, password_aging: { user: 'jdoe', max_days: 90, warn_days: 7, expire_date: '2027-01-31', must_change: true },
  password_set: { user: 'jdoe' }, password_matches: { user: 'jdoe', password: "it's s3cret" }, sudo_privilege: { user: 'jdoe', command: '/usr/bin/systemctl restart httpd', nopasswd: true },
  sudoers_valid: {}, login_defs: { key: 'PASS_MAX_DAYS', value: '90' }, path_exists: { path: '/srv/a b', kind: 'dir' }, path_absent: { path: '/tmp/x' },
  owner: { path: '/srv/x', user: 'root', group: 'dev' }, mode: { path: '/srv/x', mode: '2770' }, file_contains: { path: '/etc/hosts', pattern: '^10\\.0' },
  symlink: { path: '/a', target: '/b' }, hardlink: { path: '/a', other: '/b' }, output_file: { path: '/root/out.txt', reference: "find /etc -name '*.conf' -size +1k" },
  umask: { user: 'jdoe', value: '0027' }, archive: { path: '/root/etc.tar.gz', compression: 'gzip', contains: ['etc/hosts'] }, command: { run: 'test -d /tmp', label: 'tmp exists' },
  service: { unit: 'httpd.service', active: true, enabled: true }, default_target: { target: 'multi-user.target' }, package: { name: 'httpd' }, repo: { baseurl: 'http://repo/BaseOS' },
  flatpak_remote: { name: 'flathub' }, flatpak_app: { ref: 'org.gnome.Calculator' }, cron: { user: 'root', pattern: '^\\*/5' }, timer: { unit: 'x.timer', active: true },
  tuned_profile: { profile: 'virtual-guest' }, chrony_source: { server: 'classroom.example.com' }, journal_persistent: {}, kernel_arg: { arg: 'quiet' },
  nm_connection: { name: 'static-eth1', address4: '10.0.0.5/24', dns4: ['10.0.0.1'], autoconnect: true }, ip_address: { device: 'eth1', cidr: '10.0.0.5/24' }, hostname: { name: 'servera.lab.example.com' },
  resolves: { name: 'serverb' }, route: { destination: 'default', via: '10.0.0.1' }, tcp_reachable: { host: '10.0.0.6', port: 80 }, http: { url: 'http://localhost:82/', body_regex: 'Hello' },
  firewall_running: {}, firewall_service: { service: 'http', zone: 'public' }, firewall_port: { port: 82, protocol: 'tcp' }, firewall_default_zone: { zone: 'public' },
  selinux_mode: { runtime: 'enforcing', config: 'enforcing' }, selinux_file_type: { path: '/srv/web', setype: 'httpd_sys_content_t', recursive: true }, selinux_default_type: { path: '/srv/web/index.html', setype: 'httpd_sys_content_t' },
  selinux_port: { port: 82, setype: 'http_port_t' }, selinux_boolean: { name: 'httpd_enable_homedirs', value: true }, selinux_process_type: { process: 'httpd', setype: 'httpd_t' },
  partition_table: { disk: '/dev/sdb' }, partition: { disk: '/dev/sdb', number: 1, min_mib: 500, parttype: 'lvm' }, partition_count: { disk: '/dev/sdb', count: 2 },
  filesystem: { device: '/dev/sdb1', fstype: 'xfs', fs_label: 'DATA' }, mount: { mountpoint: '/data', fstype: 'xfs', source: 'LABEL=DATA', options: ['rw'] },
  fstab: { mountpoint: '/data', by: 'uuid', fstype: 'xfs', source: '/dev/sdb1' }, fstab_valid: {}, swap: { device: '/dev/sdb2', min_mib: 500 }, pv: { device: '/dev/sdb1', vg: 'vgdata' },
  vg: { vg: 'vgdata', pvs: ['/dev/sdb1'], pe_size_mib: 8 }, lv: { vg: 'vgdata', lv: 'reports', size_mib: 1024 }, fs_size: { mountpoint: '/reports', min_mib: 900 },
  autofs_mount: { path: '/shares/work', fstype: 'nfs' }, ssh_key_login: { from_user: 'jdoe', to_host: 'serverb', to_user: 'jdoe' }, sshd_option: { option: 'PasswordAuthentication', value: 'no' },
  script: { path: '/usr/local/bin/x.sh', runs: [{ args: ['a b'], expect_exit: 0, stdout_regex: 'ok' }, { args: [], stdin: "x'y", expect_exit: 1 }] },
};

describe('check probes', () => {
  it('has a sample for every check type', () => {
    expect(CHECK_TYPES.filter((t) => !SAMPLES[t])).toEqual([]);
  });
  for (const t of CHECK_TYPES) {
    it(`${t}: probe is valid bash`, () => {
      const c = chk({ type: t, ...SAMPLES[t] });
      const script = checkImpl(c).probe(c as never);
      expect(() => execFileSync('bash', ['-n'], { input: script })).not.toThrow();
      expect(checkImpl(c).label(c as never).length).toBeGreaterThan(5);
    });
  }
});

describe('check evaluation', () => {
  it('user_exists', () => {
    expect(evalc({ type: 'user_exists', user: 'jdoe', uid: 2001, shell: '/bin/bash' }, 'jdoe:x:2001:2001::/home/jdoe:/bin/bash\n###\njdoe\n').pass).toBe(true);
    const r = evalc({ type: 'user_exists', user: 'jdoe', uid: 2001 }, 'jdoe:x:1001:1001::/home/jdoe:/bin/bash\n###\njdoe\n');
    expect(r.pass).toBe(false);
    expect(r.observed).toContain('UID 1001');
    expect(evalc({ type: 'user_exists', user: 'jdoe' }, '###\n').pass).toBe(false);
  });
  it('group_member', () => {
    expect(evalc({ type: 'group_member', user: 'jdoe', group: 'developers' }, 'jdoe developers wheel\n').pass).toBe(true);
    expect(evalc({ type: 'group_member', user: 'jdoe', group: 'developers' }, 'jdoe\n').pass).toBe(false);
    expect(evalc({ type: 'group_member', user: 'jdoe', group: 'wheel', member: false }, 'jdoe developers\n').pass).toBe(true);
  });
  it('password_aging reads /etc/shadow fields', () => {
    // expire 20484 days = 2026-01-31
    const line = 'jdoe:$6$x$y:0:1:90:7:5:20484:';
    expect(evalc({ type: 'password_aging', user: 'jdoe', max_days: 90, min_days: 1, warn_days: 7, inactive_days: 5, expire_date: '2026-01-31', must_change: true }, line).pass).toBe(true);
    const r = evalc({ type: 'password_aging', user: 'jdoe', max_days: 60 }, line);
    expect(r.pass).toBe(false);
    expect(r.observed).toContain('max 90');
  });
  it('sudo_privilege parses sudo -l', () => {
    const out = `Matching Defaults entries for jdoe on servera:\n    !visiblepw, always_set_home\n\nUser jdoe may run the following commands on servera:\n    (ALL) NOPASSWD: /usr/bin/systemctl\n### test\nallowed=yes\n`;
    expect(evalc({ type: 'sudo_privilege', user: 'jdoe', command: '/usr/bin/systemctl restart httpd', nopasswd: true }, out).pass).toBe(true);
    expect(evalc({ type: 'sudo_privilege', user: 'jdoe', all: true }, out.replace('allowed=yes', 'allowed=na')).pass).toBe(false);
    const all = `User ops may run the following commands on servera:\n    (ALL : ALL) ALL\n### test\nallowed=na\n`;
    expect(evalc({ type: 'sudo_privilege', user: 'ops', all: true, nopasswd: false }, all).pass).toBe(true);
    expect(evalc({ type: 'sudo_privilege', user: 'x', allowed: false }, 'User x is not allowed to run sudo on servera.\n### test\nallowed=na\n').pass).toBe(true);
  });
  it('mode normalises leading zeros', () => {
    expect(evalc({ type: 'mode', path: '/x', mode: '0755' }, '755 drwxr-xr-x\n').pass).toBe(true);
    expect(evalc({ type: 'mode', path: '/x', mode: '2770' }, '2770 drwxrws---\n').pass).toBe(true);
    expect(evalc({ type: 'mode', path: '/x', mode: '770' }, '2770 drwxrws---\n').pass).toBe(false);
  });
  it('output_file compares sorted lines', () => {
    const c = { type: 'output_file', path: '/root/f.txt', reference: 'x' };
    expect(evalc(c, '### reference\n/b\n/a\n### learner\n/a\n/b\n\n').pass).toBe(true);
    const r = evalc(c, '### reference\n/b\n/a\n### learner\n/a\n/c\n');
    expect(r.pass).toBe(false);
    expect(r.observed).toContain('1 missing, 1 unexpected');
    expect(evalc(c, '### reference\n/a\n### learner\n__MISSING__\n').pass).toBe(false);
  });
  it('service', () => {
    expect(evalc({ type: 'service', unit: 'httpd', active: true, enabled: true }, 'active=active\nenabled=enabled\n').pass).toBe(true);
    const r = evalc({ type: 'service', unit: 'httpd', active: true, enabled: true }, 'active=active\nenabled=disabled\n');
    expect(r.pass).toBe(false);
  });
  it('repo parses .repo files', () => {
    const out = '### file\n/etc/yum.repos.d/local.repo\n[baseos]\nname=BaseOS\nbaseurl=http://repo.lab/rhel10/BaseOS/\nenabled=1\ngpgcheck=0\n';
    expect(evalc({ type: 'repo', baseurl: 'http://repo.lab/rhel10/BaseOS' }, out).pass).toBe(true);
    expect(evalc({ type: 'repo', baseurl: 'http://repo.lab/rhel10/BaseOS', gpgcheck: true }, out).pass).toBe(false);
    expect(evalc({ type: 'repo', baseurl: 'http://repo.lab/rhel10/AppStream' }, out).pass).toBe(false);
  });
  it('nm_connection handles nmcli terse escaping', () => {
    const out = [
      'connection.id:static-eth1', 'connection.interface-name:eth1', 'connection.autoconnect:yes', 'ipv4.method:manual',
      'ipv4.addresses:10.0.0.5/24', 'ipv4.gateway:10.0.0.1', 'ipv4.dns:10.0.0.1,10.0.0.2', 'ipv6.method:manual', 'ipv6.addresses:fd00\\:1\\:\\:5/64',
    ].join('\n');
    expect(evalc({ type: 'nm_connection', name: 'static-eth1', device: 'eth1', method4: 'manual', address4: '10.0.0.5/24', gateway4: '10.0.0.1', dns4: ['10.0.0.1'], address6: 'fd00:1::5/64', autoconnect: true }, out).pass).toBe(true);
    expect(evalc({ type: 'nm_connection', name: 'static-eth1', address4: '10.0.0.6/24' }, out).pass).toBe(false);
    expect(evalc({ type: 'nm_connection', name: 'nope' }, 'Error: nope - no such connection profile.\n__NOCONN__').pass).toBe(false);
  });
  it('firewall runtime vs permanent', () => {
    expect(evalc({ type: 'firewall_service', service: 'http' }, 'runtime=yes\npermanent=yes\n').pass).toBe(true);
    const r = evalc({ type: 'firewall_service', service: 'http' }, 'runtime=yes\npermanent=no\n');
    expect(r.pass).toBe(false);
    expect(r.observed).toContain('runtime only');
    expect(evalc({ type: 'firewall_port', port: 82, allowed: false }, 'runtime=no\npermanent=no\n').pass).toBe(true);
  });
  it('selinux checks', () => {
    expect(evalc({ type: 'selinux_mode', runtime: 'enforcing', config: 'enforcing' }, 'runtime=enforcing\nconfig=enforcing\n').pass).toBe(true);
    expect(evalc({ type: 'selinux_mode', config: 'enforcing' }, 'runtime=enforcing\nconfig=permissive\n').pass).toBe(false);
    expect(evalc({ type: 'selinux_file_type', path: '/srv/web', setype: 'httpd_sys_content_t', recursive: true }, 'system_u:object_r:httpd_sys_content_t:s0|/srv/web\nunconfined_u:object_r:var_t:s0|/srv/web/index.html\n').pass).toBe(false);
    expect(evalc({ type: 'selinux_default_type', path: '/srv/web/x', setype: 'httpd_sys_content_t' }, 'system_u:object_r:httpd_sys_content_t:s0\n').pass).toBe(true);
    expect(evalc({ type: 'selinux_port', port: 82, setype: 'http_port_t' }, ' 82, 80, 81, 443, 488, 8008, 8009, 8443, 9000\n').pass).toBe(true);
    expect(evalc({ type: 'selinux_port', port: 8500, setype: 'http_port_t' }, ' 80, 81, 443, 488, 8008, 8009, 8443, 9000\n').pass).toBe(false);
    expect(evalc({ type: 'selinux_port', port: 5000, setype: 'unreserved_port_t' }, ' 1024-32767, 61001-65535\n').pass).toBe(true);
    const bool = 'httpd_enable_homedirs --> on\n### persistent\nhttpd_enable_homedirs          (on   ,  off)  Allow httpd to read home directories\n';
    const r = evalc({ type: 'selinux_boolean', name: 'httpd_enable_homedirs', value: true }, bool);
    expect(r.pass).toBe(false);
    expect(r.observed).toContain('runtime only');
    expect(evalc({ type: 'selinux_boolean', name: 'httpd_enable_homedirs', value: true }, bool.replace('(on   ,  off)', '(on   ,   on)')).pass).toBe(true);
  });
  it('partition parses lsblk JSON', () => {
    const lsblk = JSON.stringify({ blockdevices: [{ name: 'sdb', path: '/dev/sdb', size: 5368709120, type: 'disk', pttype: 'gpt', children: [
      { name: 'sdb1', path: '/dev/sdb1', size: 1073741824, type: 'part', parttype: 'e6d6d379-f507-44c2-a23c-238f2a3df928', parttypename: 'Linux LVM', partn: 1 },
      { name: 'sdb2', path: '/dev/sdb2', size: 536870912, type: 'part', parttype: '0657fd6d-a4ab-43c4-84e5-0933c84b4f4f', parttypename: 'Linux swap', partn: 2 },
    ] }] });
    expect(evalc({ type: 'partition_table', disk: '/dev/sdb' }, lsblk).pass).toBe(true);
    expect(evalc({ type: 'partition', disk: '/dev/sdb', number: 1, parttype: 'lvm', min_mib: 1000, max_mib: 1100 }, lsblk).pass).toBe(true);
    expect(evalc({ type: 'partition', disk: '/dev/sdb', number: 2, parttype: 'lvm' }, lsblk).pass).toBe(false);
    expect(evalc({ type: 'partition', disk: '/dev/sdb', parttype: 'swap', min_mib: 500 }, lsblk).pass).toBe(true);
    expect(evalc({ type: 'partition_count', disk: '/dev/sdb', count: 2 }, lsblk).pass).toBe(true);
  });
  it('lv sizes allow extent rounding', () => {
    const j = (size: string) => JSON.stringify({ report: [{ lv: [{ lv_name: 'reports', vg_name: 'vgdata', lv_size: size, vg_extent_size: '4.00' }] }] });
    expect(evalc({ type: 'lv', vg: 'vgdata', lv: 'reports', size_mib: 1024 }, j('1024.00')).pass).toBe(true);
    expect(evalc({ type: 'lv', vg: 'vgdata', lv: 'reports', size_mib: 1024 }, j('1028.00')).pass).toBe(true);
    expect(evalc({ type: 'lv', vg: 'vgdata', lv: 'reports', size_mib: 1024 }, j('512.00')).pass).toBe(false);
    expect(evalc({ type: 'lv', vg: 'vgdata', lv: 'reports', min_mib: 2048 }, j('2048.00')).pass).toBe(true);
    expect(evalc({ type: 'lv', vg: 'vgdata', lv: 'reports', extents: 256 }, j('1024.00')).pass).toBe(true);
    expect(evalc({ type: 'lv', vg: 'vgdata', lv: 'nope' }, '{}').pass).toBe(false);
  });
  it('fstab requires UUID when asked and a resolvable spec', () => {
    const fst = (spec: string, resolved: string) => `# /etc/fstab\nUUID=abc / xfs defaults 0 0\n${spec} /reports xfs defaults 0 0\n### resolved\n${spec} => ${resolved}\n`;
    expect(evalc({ type: 'fstab', mountpoint: '/reports', by: 'uuid', fstype: 'xfs' }, fst('UUID=1234-ab', '/dev/mapper/vgdata-reports')).pass).toBe(true);
    expect(evalc({ type: 'fstab', mountpoint: '/reports', by: 'uuid' }, fst('/dev/vgdata/reports', '/dev/dm-2')).pass).toBe(false);
    const broken = evalc({ type: 'fstab', mountpoint: '/reports' }, fst('UUID=deadbeef', 'UUID=deadbeef'));
    expect(broken.pass).toBe(false);
    expect(broken.observed).toContain('does not resolve');
    expect(evalc({ type: 'fstab', mountpoint: '/data' }, fst('UUID=1', '/dev/sdb1')).pass).toBe(false);
  });
  it('fstab_valid reads findmnt --verify', () => {
    expect(evalc({ type: 'fstab_valid' }, 'Success, no errors or warnings detected\nrc=0\n').pass).toBe(true);
    expect(evalc({ type: 'fstab_valid' }, '/data\n   [E] unreachable source: UUID=dead\n0 parse errors, 1 error, 0 warnings\nrc=1\n').pass).toBe(false);
  });
  it('swap', () => {
    const out = '/dev/dm-1 2147483648\n/dev/sdb2 536870912\n### fstab\n/dev/dm-1\n/dev/sdb2\n### want\n/dev/sdb2\n';
    expect(evalc({ type: 'swap', device: '/dev/sdb2' }, out).pass).toBe(true);
    expect(evalc({ type: 'swap', device: '/dev/sdb2' }, out.replace('/dev/sdb2\n### want', '### want')).pass).toBe(false);
  });
  it('script runs', () => {
    const c = { type: 'script', path: '/x.sh', runs: [{ args: ['a'], expect_exit: 0, stdout_equals: 'A' }, { args: [], expect_exit: 1 }] };
    expect(evalc(c, 'exec=yes\n### run0\nA\n__RC__=0\n### run1\nusage\n__RC__=1\n').pass).toBe(true);
    expect(evalc(c, 'exec=no\n### run0\nA\n__RC__=0\n').pass).toBe(false);
    expect(evalc(c, 'exec=yes\n### run0\nB\n__RC__=0\n### run1\n__RC__=1\n').pass).toBe(false);
  });
  it('archive', () => {
    expect(evalc({ type: 'archive', path: '/a.tgz', compression: 'gzip', contains: ['etc/hosts'] }, '### type\ngzip compressed data, from Unix\n### list\netc/\netc/hosts\n### rc\n0\n').pass).toBe(true);
    expect(evalc({ type: 'archive', path: '/a.tgz', compression: 'bzip2' }, '### type\ngzip compressed data\n### list\netc/\n### rc\n0\n').pass).toBe(false);
  });
});
