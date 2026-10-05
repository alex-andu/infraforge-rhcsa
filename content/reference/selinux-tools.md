---
id: selinux-tools
title: SELinux paths and tools
summary: The SELinux files and logs, which package provides each tool and what the tool does, the file and port types you meet in the objectives, and the booleans most often needed.
order: 60
group: system
---

SELinux on RHEL 10 runs the **targeted** policy in **enforcing** mode. Its tools are spread over several packages,
and some (`semanage`, `sealert`) are missing on a minimal install, so the first lookup is often "which package do I
need?". The procedures are in the [SELinux cheat sheet](/cheatsheets/selinux); this page is the map.

## Files and directories

| Path | What it is | Touch it with |
|---|---|---|
| `/etc/selinux/config` | Mode at boot (`SELINUX=enforcing`) and policy (`SELINUXTYPE=targeted`) | editor; verify with `sestatus` |
| `/etc/selinux/targeted/contexts/files/file_contexts` | Packaged file-context rules | read only (`semanage fcontext -l`) |
| `/etc/selinux/targeted/contexts/files/file_contexts.local` | Your file-context rules | `semanage fcontext -a/-d` only |
| `/etc/selinux/targeted/contexts/files/file_contexts.homedirs` | Generated rules for home directories | generated |
| `/var/lib/selinux/targeted/active/` | Policy store: installed modules, local port labels and booleans | `semanage`, `semodule`, `setsebool -P` |
| `/var/log/audit/audit.log` | AVC denials (`type=AVC`), written by auditd | `ausearch`, `sealert`, `audit2allow` |
| `/sys/fs/selinux/` | The running policy as the kernel sees it | read only (`getenforce`, `getsebool` read it) |
| `/.autorelabel` | Flag file: relabel the whole file system at next boot | `touch /.autorelabel` or `fixfiles -F onboot` |

## Tools by package

| Package | Tools | Installed on a minimal system |
|---|---|---|
| `libselinux-utils` | `getenforce`, `setenforce`, `getsebool`, `selinuxenabled` | yes |
| `policycoreutils` | `sestatus`, `setsebool`, `restorecon`, `fixfiles`, `semodule`, `load_policy` | yes |
| `coreutils`, `procps-ng` | `ls -Z`, `id -Z`, `chcon`, `cp --preserve=context`, `ps -eZ` | yes |
| `policycoreutils-python-utils` | `semanage`, `audit2allow`, `audit2why`, `chcat` | often not: `dnf install -y policycoreutils-python-utils` |
| `audit` | `auditd`, `ausearch`, `aureport` | yes |
| `setroubleshoot-server` | `sealert`, `setroubleshootd` (readable explanations in the journal) | no |
| `selinux-policy-doc` | Man pages per service: `httpd_selinux(8)`, `nfsd_selinux(8)`, ... | no; after installing run `mandb`, then `man -k _selinux` |
| `policycoreutils-devel` | `sepolicy` (generate man pages, look up policy) | no |

Not sure which package has a command? `dnf provides '*/semanage'`.

## What each tool does

| Tool | Does | Persistent? |
|---|---|---|
| `getenforce` / `sestatus` | Current mode / mode, policy, config-file mode | read only |
| `setenforce 0\|1` | Switch permissive/enforcing until reboot | no |
| `ls -Z`, `ls -Zd`, `ps -eZ`, `id -Z` | Show contexts of files, processes, yourself | read only |
| `chcon -t TYPE FILE` | Change a file's label now | no: `restorecon` or a relabel undoes it |
| `semanage fcontext -a -t TYPE 'PATH(/.*)?'` | Add a labeling rule | yes (rule only, files unchanged) |
| `restorecon -Rv PATH` | Apply the rules to existing files | yes (labels stored on disk) |
| `restorecon -Rnv PATH` | Show what `restorecon` would change (dry run) | read only |
| `getsebool -a`, `semanage boolean -l` | Booleans, with current/default value and description | read only |
| `setsebool -P NAME on` | Set a boolean now and at boot | yes with `-P` |
| `semanage port -a -t TYPE -p tcp PORT` | Allow a port for a confined service | yes |
| `semanage ... -l -C` | Only your local changes (fcontext, port, boolean) | read only |
| `ausearch -m AVC -ts recent` | Find denials | read only |
| `sealert -a /var/log/audit/audit.log`, `sealert -l ID` | Explain denials and suggest the fix | read only |
| `ausearch -m AVC -ts recent \| audit2why` | Say whether a boolean or a label would fix a denial | read only |
| `audit2allow -a -M NAME` | Write a custom policy module from denials (last resort) | after `semodule -i NAME.pp` |
| `semodule -l`, `semodule -i`, `semodule -r` | List, install, remove policy modules | yes |

> [!WARNING]
> Read the suggestion of `sealert` and `audit2allow` critically. When the cause is a wrong label or an unset
> boolean, the right fix is `semanage fcontext` + `restorecon` or `setsebool -P`; a generated module that allows
> the access hides the real error. `setenforce 0` is never the fix: it is a diagnostic at most, and the grader
> checks that SELinux is enforcing.

## Common file types

| Type | Where you meet it |
|---|---|
| `httpd_sys_content_t` | Web content Apache may read (`/var/www/html`) |
| `httpd_sys_rw_content_t` | Web content Apache may also write (upload directories) |
| `httpd_log_t` | Apache logs (`/var/log/httpd`) |
| `httpd_config_t` | Apache configuration (`/etc/httpd`) |
| `public_content_t` | Read-only content shared by several services (web, FTP, rsync) |
| `public_content_rw_t` | Shared content services may write (needs the matching `*_anon_write` boolean) |
| `nfs_t` | Every file on an NFS mount (one label for the whole mount) |
| `autofs_t` | autofs mount points before a share is mounted |
| `home_root_t` | `/home` itself |
| `user_home_dir_t` | `/home/USER` |
| `user_home_t` | Files inside home directories |
| `ssh_home_t` | `~/.ssh` and `authorized_keys` (a wrong label breaks key login) |
| `admin_home_t` | `/root` and files created there (moved files keep it) |
| `var_log_t` | General logs in `/var/log` |
| `etc_t` | Most of `/etc` |
| `shadow_t` | `/etc/shadow`, `/etc/gshadow` |
| `tmp_t` | Files created in `/tmp` |
| `default_t` | New top-level directories with no rule (`/web`, `/data`): confined services cannot read them |
| `samba_share_t` | Directories shared with Samba |
| `swapfile_t` | A swap file |

Find the type a path *should* have: `semanage fcontext -l | grep '/var/www'`, or `restorecon -Rnv /web` (prints
every label it would change). Copy the label of a known-good path: `ls -Zd /var/www/html`.

> [!MISTAKE]
> `mv` keeps the old label (a file moved from `/root` stays `admin_home_t`); `cp` gives the label of the
> destination. After moving files into place, run `restorecon -Rv` on the destination.

## Common booleans

| Boolean | Allows |
|---|---|
| `httpd_enable_homedirs` | Apache to serve `~USER/public_html` |
| `httpd_can_network_connect` | Apache (scripts, proxy) to open outgoing network connections |
| `httpd_can_network_connect_db` | Apache to connect to database ports |
| `httpd_use_nfs` | Apache to serve content from NFS mounts |
| `httpd_anon_write` | Apache to write `public_content_rw_t` |
| `use_nfs_home_dirs` | Logins with home directories on NFS (autofs homes) |
| `samba_enable_home_dirs` | Samba to share home directories |
| `ftpd_anon_write`, `ftpd_full_access` | vsftpd uploads / full file system access |
| `nfs_export_all_ro`, `nfs_export_all_rw` | The NFS server to export any file (on by default) |

| Look-up | Command |
|---|---|
| Current value of one | `getsebool httpd_use_nfs` |
| All with a word, with description | `semanage boolean -l \| grep httpd` |
| Which you changed | `semanage boolean -l -C` |
| Set permanently | `setsebool -P httpd_use_nfs on` |

Port types (`http_port_t`, `ssh_port_t`, ...) are listed in [Ports and services](/reference/ports-services).
Lessons: [SELinux fundamentals](/learn/selinux-fundamentals), [SELinux troubleshooting](/learn/selinux-troubleshooting),
[Policy modules](/learn/selinux-policy-modules).

::lab[SEL-02]

::lab[SEL-TRB-01]
