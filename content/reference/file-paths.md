---
id: file-paths
title: Common file paths
summary: The file system hierarchy on RHEL 10 - what lives in each top-level directory and in the important subdirectories, who owns it, and what survives a reboot.
order: 20
group: system
---

RHEL follows the [[fhs|File system Hierarchy Standard]]: every top-level directory has one job, and knowing that job
tells you where to look for a file and where to put a new one. The last column of each table answers the exam's
real question: **is it still there after a reboot?** The introduction is in
[RHEL and the file system](/learn/rhel-overview).

## Top-level directories

| Directory | What lives there | Owned by | After reboot |
|---|---|---|---|
| `/etc` | System configuration (text files) | the admin (packages ship defaults) | kept |
| `/var` | Variable data: logs, spools, caches, databases, web content | services and the admin | kept |
| `/usr` | Installed software: programs, libraries, docs, unit files shipped by packages | packages | kept (do not edit) |
| `/usr/local` | Software installed by hand, outside RPM (`/usr/local/bin`, `/usr/local/lib`) | the admin | kept |
| `/opt` | Self-contained third-party applications (`/opt/APP`) | the admin | kept |
| `/home` | Home directories of regular users | the users | kept |
| `/root` | Home directory of root (not under `/home`) | root | kept |
| `/srv` | Data served by this host (sites, FTP trees) when you choose to put it there | the admin | kept |
| `/boot` | Kernels, initramfs images, GRUB files, BLS entries; often its own partition | packages, `grubby` | kept |
| `/boot/efi` | The EFI system partition (VFAT) on UEFI machines | the boot loader | kept |
| `/tmp` | Temporary files of any user (sticky bit, `1777`) | everyone | **lost** (cleared at boot; check `findmnt /tmp` for a tmpfs) |
| `/var/tmp` | Temporary files that must survive a reboot | everyone | kept (old files cleaned after 30 days) |
| `/run` | Runtime data of this boot: PID files, sockets, volatile journal | services | **lost** (tmpfs) |
| `/dev` | Device files created by the kernel and udev (`/dev/vda`, `/dev/null`) | the kernel, udev | **re-created** at boot |
| `/proc` | Virtual: processes (`/proc/PID/`) and kernel state (`/proc/cmdline`, `/proc/sys/`) | the kernel | **virtual**, nothing stored |
| `/sys` | Virtual: devices, drivers, kernel objects (`/sys/class/net/`, `/sys/fs/selinux/`) | the kernel | **virtual**, nothing stored |
| `/mnt` | Temporary manual mounts by the admin | the admin | the directory stays; the mount does not without `/etc/fstab` |
| `/media` | Removable media mounted by the desktop | the desktop session | as `/mnt` |
| `/bin`, `/sbin`, `/lib`, `/lib64` | Symbolic links to `usr/bin`, `usr/sbin`, `usr/lib`, `usr/lib64` | packages | kept |

> [!TIP]
> `ls -ld /bin /sbin` shows the links into `/usr`. `/bin/bash` and `/usr/bin/bash` are the same file, so either
> path is correct in a script's shebang.

> [!WARNING]
> Anything that must survive the reboot (a script, a backup, an archive the task asks for) never goes in `/tmp` or
> `/run`. Use the path the task names; when it names none, `/root`, `/srv` or `/var/tmp` are safe.

## Inside /etc (configuration)

| Path | Contents |
|---|---|
| `/etc/passwd`, `/etc/shadow`, `/etc/group`, `/etc/gshadow` | Accounts, password hashes, groups |
| `/etc/sudoers`, `/etc/sudoers.d/` | sudo rules |
| `/etc/skel/` | Files copied into every new home directory |
| `/etc/login.defs`, `/etc/default/useradd` | Defaults for new accounts |
| `/etc/fstab` | File systems and swap mounted at boot |
| `/etc/hostname`, `/etc/hosts`, `/etc/resolv.conf`, `/etc/nsswitch.conf` | Host name and name resolution |
| `/etc/NetworkManager/system-connections/` | Connection profiles (keyfiles, `.nmconnection`) |
| `/etc/ssh/` | `sshd_config`, `sshd_config.d/`, host keys |
| `/etc/systemd/system/` | Your unit files, drop-ins and enable symlinks |
| `/etc/yum.repos.d/`, `/etc/dnf/dnf.conf` | Repositories and dnf settings |
| `/etc/selinux/config` | SELinux mode at boot |
| `/etc/firewalld/` | Permanent firewalld configuration you changed |
| `/etc/chrony.conf` | Time sources |
| `/etc/crontab`, `/etc/cron.d/`, `/etc/cron.daily/` ... | System cron jobs |
| `/etc/auto.master`, `/etc/auto.master.d/`, `/etc/auto.*` | autofs maps |
| `/etc/exports`, `/etc/exports.d/` | NFS exports (server) |
| `/etc/default/grub` | GRUB menu settings and default kernel arguments |
| `/etc/profile`, `/etc/profile.d/`, `/etc/bashrc` | System-wide shell environment (umask, PATH) |
| `/etc/sysctl.d/` | Kernel parameters applied at boot |
| `/etc/tuned/` | tuned's active profile and custom profiles |

The file-by-file guide with how to validate each one is [Important configuration files](/reference/config-files).

## Inside /var (data that changes)

| Path | Contents |
|---|---|
| `/var/log/` | Text logs (`messages`, `secure`, `cron`, `audit/audit.log`); see [Important logs](/reference/logs) |
| `/var/log/journal/` | The persistent journal (when the directory exists) |
| `/var/lib/` | State of services and tools: `/var/lib/rpm`, `/var/lib/flatpak`, `/var/lib/nfs`, `/var/lib/selinux` |
| `/var/spool/cron/` | Users' crontabs (one file per user; edit with `crontab -e`) |
| `/var/spool/at/` | Pending `at` jobs |
| `/var/spool/mail/` | Local mailboxes (`/var/mail` is a link to it) |
| `/var/cache/dnf/` | Downloaded repository metadata and packages |
| `/var/www/html/` | Default Apache document root (`httpd_sys_content_t`) |

## Inside /usr (shipped by packages, read only for you)

| Path | Contents |
|---|---|
| `/usr/bin`, `/usr/sbin` | Commands (admin commands mostly in `sbin`) |
| `/usr/lib/systemd/system/` | Unit files shipped by packages (override them from `/etc/systemd/system/`) |
| `/usr/lib/firewalld/services/` | Predefined firewalld services (XML) |
| `/usr/share/doc/PACKAGE/` | Package documentation, examples, sample configs |
| `/usr/share/man/` | Man pages (index with `mandb`) |
| `/usr/share/licenses/` | License files |
| `/usr/local/` | Your own software and scripts (`/usr/local/bin` is in root's PATH) |

> [!TIP]
> Lost the syntax of a configuration file during the exam? `rpm -qd PACKAGE` lists its documentation and
> `ls /usr/share/doc/PACKAGE/` often has a commented example (see [package commands](/reference/package-commands)).

## Home directories

| Path | Contents | Permissions that matter |
|---|---|---|
| `~/.bashrc`, `~/.bash_profile` | The user's shell setup | owned by the user |
| `~/.ssh/` | Keys, `authorized_keys`, `known_hosts`, `config` | `700` on the directory, `600` on `authorized_keys` and private keys |
| `~/.config/systemd/user/` | The user's own systemd units | owned by the user |
| `~/.local/share/flatpak/` | Per-user Flatpak installation | owned by the user |

## Volatile versus persistent, side by side

| Lost at reboot | Survives a reboot |
|---|---|
| `/run/log/journal/` (volatile journal) | `/var/log/journal/` (persistent journal) |
| `/run/systemd/system/` (runtime units) | `/etc/systemd/system/` |
| `/tmp` | `/var/tmp` |
| A mount made with `mount` only | A mount listed in `/etc/fstab` |
| Runtime firewalld rules (in memory) | `/etc/firewalld/zones/*.xml` (`--permanent`) |
| A kernel parameter set with `sysctl -w` | `/etc/sysctl.d/*.conf` |

See also: [systemd paths and units](/reference/systemd-paths),
[Essential CLI cheat sheet](/cheatsheets/essential-cli).
