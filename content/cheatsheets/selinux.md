---
id: selinux
title: SELinux
summary: Modes, file and process contexts, persistent file-context rules, port labels, booleans and reading denials - the fixes that keep SELinux enforcing.
order: 7
modules: [selinux]
objectives: [SEC-04, SEC-05, SEC-06, SEC-07, SEC-08]
commands: [getenforce, setenforce, sestatus, ls, ps, id, semanage, restorecon, chcon, getsebool, setsebool, ausearch, sealert, audit2allow, semodule]
---

## Do it

### Modes

| Task | Command |
|---|---|
| Current mode / full status | `getenforce; sestatus` |
| Switch now (runtime only) | `setenforce 1` (Enforcing), `setenforce 0` (Permissive, for a one-off test only) |
| Mode at boot | `vim /etc/selinux/config` -> `SELINUX=enforcing`, `SELINUXTYPE=targeted` |
| Kernel arguments that override the file | `grubby --info=ALL \| grep -E 'selinux=\|enforcing='; cat /proc/cmdline` |
| Remove such an override | `grubby --update-kernel=ALL --remove-args="enforcing=0"` |

### Contexts (user:role:**type**:level - the type is what matters)

| Task | Command |
|---|---|
| Files / a directory itself | `ls -Z /var/www/html; ls -Zd /srv/web` |
| Processes | `ps -eZ \| grep httpd; ps -efZ \| grep sshd` |
| Your own context | `id -Z` |
| Ports and their types | `semanage port -l \| grep -w http_port_t` |
| Type the rules expect for a path | `matchpathcon /srv/web/index.html` (or dry run `restorecon -nv`) |

### File-context rules (persistent) and relabeling

| Task | Command |
|---|---|
| Find the type a standard path uses | `semanage fcontext -l \| grep '^/var/www'` |
| Rule for a directory and everything below | `semanage fcontext -a -t httpd_sys_content_t '/srv/web(/.*)?'` |
| Apply rules to the files | `restorecon -Rv /srv/web` |
| "Label it like that other path" | `semanage fcontext -a -e /var/www /srv/web` |
| Change / delete a rule | `semanage fcontext -m -t httpd_sys_rw_content_t '/srv/web/uploads(/.*)?'; semanage fcontext -d '/srv/web(/.*)?'` |
| Only your local rules | `semanage fcontext -l -C` |
| Quick label for a test (NOT persistent) | `chcon -t httpd_sys_content_t /srv/web/test.html` |
| Relabel the whole file system at next boot | `touch /.autorelabel` |

| Type | Typical use |
|---|---|
| `httpd_sys_content_t` | web content, read-only for httpd |
| `httpd_sys_rw_content_t` | web content httpd may write (uploads, caches) |
| `public_content_t` / `public_content_rw_t` | shared by several services (FTP, HTTP, NFS, Samba) |
| `samba_share_t` | Samba shares |
| `user_home_dir_t` / `user_home_t` / `ssh_home_t` | home directories, their content, `~/.ssh` |

### Port labels

| Task | Command |
|---|---|
| Is the port already labeled? | `semanage port -l \| grep -w 8088` |
| Let httpd bind TCP 8088 | `semanage port -a -t http_port_t -p tcp 8088` |
| Port defined under another type | `semanage port -m -t http_port_t -p tcp 8088` |
| SSH on 2222 | `semanage port -a -t ssh_port_t -p tcp 2222` |
| Remove a local port label | `semanage port -d -t http_port_t -p tcp 8088` |

### Booleans

| Task | Command |
|---|---|
| Find the right one (with descriptions) | `semanage boolean -l \| grep -i httpd` |
| Current value | `getsebool httpd_can_network_connect_db; getsebool -a \| grep nfs` |
| Set it, persistently | `setsebool -P httpd_can_network_connect_db on` |
| Booleans you changed | `semanage boolean -l -C` |
| Common ones | `httpd_enable_homedirs`, `httpd_can_network_connect`, `httpd_use_nfs`, `use_nfs_home_dirs`, `samba_enable_home_dirs` |

### Read a denial

| Task | Command |
|---|---|
| Recent AVC denials (for one program) | `ausearch -m AVC -ts recent -i; ausearch -m AVC -c httpd -ts today` |
| Explanation and suggested fix | `sealert -a /var/log/audit/audit.log` (package `setroubleshoot-server`) |
| Why it was denied (label, boolean, policy) | `ausearch -m AVC -ts recent --raw \| audit2why` |
| Service's own error | `journalctl -u httpd -b` (`Permission denied ... bind` = port label) |

```bash
# Last resort, only when no label, port or boolean fits: a local policy module
ausearch -m AVC -c myapp -ts recent --raw | audit2allow -M myapp-local
cat myapp-local.te           # read what you are about to allow
semodule -i myapp-local.pp; semodule -l | grep myapp-local
```

## Verify

| Check | Command | Look for |
|---|---|---|
| Mode now and at boot | `getenforce; grep ^SELINUX= /etc/selinux/config` | `Enforcing` and `SELINUX=enforcing` |
| Labels match the rules | `restorecon -Rnv /srv/web` | no output = nothing would change |
| Label on the files | `ls -Zd /srv/web /srv/web/index.html` | `httpd_sys_content_t` |
| Rule is stored | `semanage fcontext -l -C` | your `/srv/web(/.*)?` line |
| Port label | `semanage port -l \| grep -w http_port_t` | `8088` in the list |
| Boolean now and persistent | `getsebool httpd_enable_homedirs; semanage boolean -l -C` | `--> on`, and the boolean listed as customised |
| No new denials | `ausearch -m AVC -ts recent` | `<no matches>` |
| Service really works | `curl http://localhost:8088/` (and from another host) | the expected page |

## Make it persistent

| Runtime only | Persistent |
|---|---|
| `setenforce 1` / `setenforce 0` | `SELINUX=enforcing` in `/etc/selinux/config` |
| `chcon -t TYPE` (lost on `restorecon` or relabel) | `semanage fcontext -a` + `restorecon -Rv` |
| `setsebool BOOL on` | `setsebool -P BOOL on` |
| - | `semanage port -a` (persistent immediately) |
| - | `semodule -i` (persistent) |

- `semanage fcontext` only writes the rule; files keep their label until `restorecon` (or a relabel) applies it.
- `cp` gives a new file the label of the destination directory; `mv` keeps the old label. After `mv`, run `restorecon`.

## Traps

- `chcon` "fixes" it until the next `restorecon` or autorelabel. Use `semanage fcontext` + `restorecon`.
- `semanage fcontext -a` without `restorecon`: the rule exists, the files are still wrong.
- Rule without `(/.*)?`: only the directory itself matches, not its content.
- `setsebool` without `-P`: works until the reboot.
- Content moved with `mv` from `/home` or `/tmp` keeps `user_home_t` / `user_tmp_t`: `restorecon -Rv`.
- Service fails to start on a new port with `Permission denied`: add the port label, `-m` if `-a` says "already defined".
- A kernel argument `enforcing=0` or `selinux=0` silently overrides `/etc/selinux/config`. Check `/proc/cmdline`.
- `setenforce 0` "to see if it is SELinux" and forgetting `setenforce 1`: the grader checks Enforcing. Set it back at once.
- Permissive or disabled SELinux is never the fix: it removes the protection and the task requires enforcing. Fix the label, port or boolean.
- `audit2allow` module when a label or boolean was the real answer: it hides the cause. Try those first.

## Where to look

- Man pages: `selinux(8)`, `semanage-fcontext(8)`, `semanage-port(8)`, `semanage-boolean(8)`, `restorecon(8)`, `setsebool(8)`,
  `ausearch(8)`, `audit2allow(1)`, `booleans(8)`; service-specific pages after `dnf install -y selinux-policy-doc`: `man -k _selinux`, e.g. `httpd_selinux(8)`.
- Files: `/etc/selinux/config`, `/var/log/audit/audit.log`, `/etc/selinux/targeted/contexts/files/file_contexts.local`.
- Glossary: [[selinux]], [[enforcing-mode]], [[permissive-mode]], [[security-context]], [[selinux-type]], [[fcontext-rule]], [[relabel]], [[port-label]], [[selinux-boolean]], [[avc]], [[audit-log]].
- Commands: [[cmd:getenforce]], [[cmd:setenforce]], [[cmd:semanage]], [[cmd:restorecon]], [[cmd:chcon]], [[cmd:setsebool]], [[cmd:ausearch]], [[cmd:sealert]], [[cmd:audit2allow]].
- Lessons: [SELinux fundamentals](/learn/selinux-fundamentals), [SELinux troubleshooting](/learn/selinux-troubleshooting), [Policy modules](/learn/selinux-policy-modules).

::lab[SEL-01]

::lab[SEL-03]

::lab[SEL-TRB-01]
