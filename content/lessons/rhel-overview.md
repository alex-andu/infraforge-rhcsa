---
id: rhel-overview
title: RHEL 10 and the Linux file system hierarchy
module: fundamentals
minutes: 35
level: foundation
summary: Where RHEL sits in the enterprise Linux ecosystem, how a RHEL 10 system is laid out on disk, and how to navigate it confidently with absolute and relative paths.
objectives: [TOOLS-01, TOOLS-08]
skills: [shell-basics, files]
commands: [ls, cd, pwd, tree, stat, df]
labs: [TOOL-01, FUND-01]
terms: [rhel, fhs, absolute-path, relative-path, kernel, distribution, subscription, appstream-repo, baseos-repo]
related: [shell-basics, files-and-links, documentation]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "Filesystem Hierarchy Standard 3.0", url: "https://refspecs.linuxfoundation.org/FHS_3.0/fhs/index.html" }
  - { title: "hier(7) manual page", url: "https://man7.org/linux/man-pages/man7/hier.7.html" }
---

## Introduction

Before you configure anything you need to know what kind of system you are on and where things live. An experienced
administrator handed an unfamiliar RHEL machine does not search blindly: they know that configuration is under
`/etc`, that variable data and logs are under `/var`, that a mounted file system can hide a directory, and that the
files in `/usr` belong to packages and will be overwritten by the next update.

This lesson gives you that map. It explains what Red Hat Enterprise Linux is and how its releases and content are
organised, then walks through the directory tree as RHEL 10 actually uses it, and finishes with the navigation habits
- absolute paths, `ls -l`, `stat`, `df` - that you will use in every later lesson.

## Objectives

After this lesson you can:

- Explain what RHEL is, how it relates to Fedora and CentOS Stream, and why the exam targets one specific major release.
- Describe the purpose of the main directories (`/etc`, `/var`, `/usr`, `/home`, `/root`, `/tmp`, `/boot`, `/dev`, `/proc`, `/run`, `/srv`, `/opt`, `/mnt`) and decide where a given file belongs.
- Navigate with absolute and relative paths and inspect files and directories precisely (EX200: *Access a shell prompt and issue commands with correct syntax*; *Create, delete, copy, and move files and directories*).
- Tell which file system a path lives on and why that matters.

## Theory

### What RHEL is

[[rhel|Red Hat Enterprise Linux]] is a commercial Linux [[distribution]]: the Linux [[kernel]] plus thousands of
packages (systemd, Bash, the GNU tools, OpenSSH, NetworkManager, SELinux policy …) built, tested and supported together
for about ten years per major release. The upstream flow is Fedora (fast-moving, community) → CentOS Stream (the
continuously developed next minor release of RHEL) → RHEL. Rebuilds such as AlmaLinux and Rocky Linux recompile RHEL
sources; they behave almost identically, but the exam is taken on RHEL itself.

A major release (RHEL 10) fixes the big components: the kernel series, the default file system (XFS), the init system
(systemd), the network stack (NetworkManager, with keyfile profiles), and the security frameworks (SELinux targeted
policy, firewalld). Minor releases (10.1, 10.2 …) add hardware support and features without breaking compatibility.
That is why skills transfer within a major release, and why commands you learned for older releases sometimes no longer
exist - for example, RHEL 10 no longer ships the legacy `ifcfg` network scripts.

### Subscriptions and content

A RHEL system receives software from Red Hat's Content Delivery Network after it is registered with a
[[subscription]] (`rhc connect` or `subscription-manager register`). The packages are split into two repositories:

- [[baseos-repo|BaseOS]]: the core operating system, with the usual long life cycle.
- [[appstream-repo|AppStream]]: applications, languages and tools, some of them in several versions (application
  streams) with their own life cycles.

Labs and the exam use local repositories instead of the CDN, which is why you must be able to configure repository
access yourself (see [Repositories and packages with DNF](/learn/dnf-repositories)).

### The file system hierarchy

Linux has a single directory tree that starts at `/`. Other disks, partitions, network shares and virtual file systems
are attached (mounted) somewhere inside that tree; there are no drive letters. RHEL follows the
[[fhs|Filesystem Hierarchy Standard]], and knowing it tells you where to look and where to write:

| Directory | Contents | Rule of thumb |
|---|---|---|
| `/etc` | host-specific configuration, text files | administrators edit here |
| `/var` | variable data: logs (`/var/log`), spool, caches, databases, web content (`/var/www`) | grows over time; often its own file system |
| `/usr` | installed software: `/usr/bin`, `/usr/sbin`, `/usr/lib`, `/usr/share` (docs, man pages) | owned by packages; do not edit |
| `/usr/lib/systemd/system` | unit files shipped by packages | override in `/etc/systemd/system` |
| `/home` | users' home directories | user data |
| `/root` | root's home directory (not under /home) | |
| `/tmp`, `/var/tmp` | temporary files; `/tmp` is cleared at boot, `/var/tmp` survives reboots | sticky bit, world-writable |
| `/boot` | kernels, initramfs images, boot loader configuration | separate small file system |
| `/dev` | device files (`/dev/sda`, `/dev/nvme0n1`, `/dev/null`) | created by udev |
| `/proc`, `/sys` | virtual views of kernel and process state | no files on disk |
| `/run` | runtime data since this boot (PID files, sockets) | tmpfs, cleared at boot |
| `/srv` | data served by this system (web, FTP, shares) | common target for lab data |
| `/opt` | add-on software installed outside packages | |
| `/mnt`, `/media` | temporary mount points | |

On RHEL, `/bin`, `/sbin`, `/lib` and `/lib64` are symbolic links into `/usr` (the "usr merge"), so `/bin/bash` and
`/usr/bin/bash` are the same file.

Two consequences for administration follow directly. First, **configuration you write belongs in `/etc`** - a file
you change in `/usr/lib` will be silently replaced by the next package update. Second, **data that must survive a
reboot does not belong in `/tmp` or `/run`**.

### Mount points can hide directories

When a file system is mounted on a directory, the directory's previous contents become invisible until the file system
is unmounted. If you copy data into `/data` while the intended file system is *not* mounted, the data lands on the root
file system; after the next mount it seems to have vanished. `df PATH` or `findmnt -T PATH` tells you which file system
a path is really on - check it before copying data into a mount point.

### Navigating

`pwd` prints the current directory, `cd DIR` changes it, `cd` alone goes home, `cd -` goes back to the previous
directory. An [[absolute-path]] begins with `/`; a [[relative-path]] is interpreted from the current directory, with
`.` (here) and `..` (parent). `ls -l` shows the details of entries, `ls -ld DIR` the directory itself, `ls -a` hidden
entries (those starting with a dot), and `stat` every attribute of one file.

Every entry in an `ls -l` listing starts with a type character: `-` regular file, `d` directory, `l` symbolic link,
`b` block device, `c` character device, `s` socket, `p` named pipe. Reading that first character is the fastest way to
understand what you are looking at in `/dev` or `/run`.

## Visualize

```layers
title: One tree, several file systems
layers:
  - { title: "/ (root file system, XFS on an LV)", text: "/etc · /usr · /var · /home · /root · /srv · /opt" }
  - { title: "/boot (own small partition)", text: "kernels, initramfs, GRUB configuration" }
  - { title: "/dev /proc /sys /run", text: "virtual file systems, created at boot" }
  - { title: "/srv/data, /mnt/nfs …", text: "extra disks and network shares mounted into the same tree" }
```

```flow
title: Where should this file go?
steps:
  - { title: "Configuration?", text: "/etc (never /usr)" }
  - { title: "Logs, spool, state?", text: "/var" }
  - { title: "Served data?", text: "/srv or /var/www" }
  - { title: "Scratch?", text: "/tmp (lost at boot) or /var/tmp" }
  - { title: "Local admin tools?", text: "/usr/local/bin or /opt" }
```

## Commands

| Task | Command |
|---|---|
| Where am I | [[cmd:pwd]] `pwd` |
| Go somewhere | [[cmd:cd]] `cd /etc/ssh`, `cd ..`, `cd -`, `cd` |
| List with details | [[cmd:ls]] `ls -l`, `ls -la`, `ls -ld /srv`, `ls -lh` |
| Tree view | [[cmd:tree]] `tree -L 2 /etc/ssh` (package `tree`) |
| Every attribute of a file | [[cmd:stat]] `stat /etc/passwd` |
| Which file system holds a path | [[cmd:df]] `df -h /var/log`, `findmnt -T /var/log` |
| Release information | `cat /etc/redhat-release`, `cat /etc/os-release`, `uname -r` |

```console
$ cat /etc/redhat-release
Red Hat Enterprise Linux release 10.0 (Coughlan)
$ uname -r
6.12.0-55.9.1.el10_0.x86_64
$ ls -ld /bin /etc /tmp
lrwxrwxrwx.   1 root root    7 Jun 24 10:02 /bin -> usr/bin
drwxr-xr-x. 108 root root 8192 Oct  4 09:58 /etc
drwxrwxrwt.  14 root root  280 Oct  4 10:12 /tmp
$ df -h /var/log /boot
Filesystem             Size  Used Avail Use% Mounted on
/dev/mapper/rhel-root   17G  2.1G   15G  13% /
/dev/sda1              960M  262M  699M  28% /boot
```

## Annotated Output

```annotated
command: ls -l /dev/sda /dev/null /run/systemd/notify /etc/localtime
output: |
  brw-rw----. 1 root disk    8, 0 Oct  4 09:57 /dev/sda
  crw-rw-rw-. 1 root root    1, 3 Oct  4 09:57 /dev/null
  srwxrwxrwx. 1 root root       0 Oct  4 09:57 /run/systemd/notify
  lrwxrwxrwx. 1 root root      25 Jun 24 10:05 /etc/localtime -> ../usr/share/zoneinfo/UTC
notes:
  - { line: 1, text: "**b** = block device (a disk). Instead of a size, devices show the major and minor numbers (8, 0) the kernel uses to find the driver." }
  - { line: 2, text: "**c** = character device. /dev/null discards everything written to it." }
  - { line: 3, text: "**s** = socket, used by programs to talk to each other. Lives in /run, so it disappears at shutdown." }
  - { line: 4, text: "**l** = symbolic link; the arrow shows the (here relative) target. The time zone is configured by pointing this link at a zone file." }
```

## Verify

- `pwd` before relative operations; absolute paths in anything you will run again (scripts, cron, fstab).
- `ls -ld` and `stat` show what a directory really is (type, owner, mode); do not trust a name.
- `df -h PATH` or `findmnt -T PATH` before writing data into a mount point.
- `cat /etc/os-release` when you need to know exactly which release you are on.

## Common Mistakes

> [!MISTAKE]
> Copying data into `/data` before mounting the new file system there. The files end up on `/`, and they "disappear"
> as soon as the real file system is mounted on top of them.

- **Editing package files in `/usr/lib`** (unit files, default configuration) instead of creating overrides in `/etc`.
- **Keeping important files in `/tmp`**, which is emptied at boot.
- **Relative paths in configuration** (`fstab`, cron, unit files): the program's working directory is not yours.
- **Confusing `/root` and `/`**: root's home directory is `/root`.

## Why Did This Fail?

```diagnose
symptom: "Files copied to /data yesterday are gone today after a reboot, but df shows the new disk mounted on /data."
steps:
  - { check: "Is a file system mounted there now?", run: "findmnt /data", look_for: "the new device" }
  - { check: "Were the files written before the mount?", run: "umount /data; ls /data", look_for: "the 'missing' files reappear on the root file system" }
cause: "The data was copied while /data was still a plain directory on /; the later mount hid it."
fix: "Unmount, move the files aside, mount the file system, then copy the files into it. Check with df -h /data before copying."
```

## Exam Focus

> [!EXAM]
> Know where configuration lives without searching: `/etc/fstab`, `/etc/ssh/sshd_config.d/`, `/etc/sudoers.d/`,
> `/etc/yum.repos.d/`, `/etc/systemd/system/`, `/etc/chrony.conf`, `/etc/NetworkManager/system-connections/`.

- When a task gives a path, use it exactly; tab completion catches typos.
- After any mount-related task, `df -h` and `findmnt` show where your data really lives.

## Lab

Navigate the hierarchy, create and organise files and links, and edit a configuration file.

::lab[TOOL-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[FUND-01]

## Quiz

::quiz

## Summary

- RHEL is a supported enterprise distribution; Fedora and CentOS Stream are its upstreams; BaseOS and AppStream are its two repositories.
- One directory tree; other file systems are mounted into it, and a mount hides what was underneath.
- `/etc` is for configuration, `/var` for changing data, `/usr` for packaged software, `/srv` for served data.
- `/bin`, `/sbin` and `/lib` are links into `/usr` on RHEL.
- Absolute paths in anything that runs later; `df`/`findmnt -T` to see which file system a path is on.

## Cheat Sheet

```bash
cat /etc/redhat-release ; cat /etc/os-release ; uname -r
pwd ; cd DIR ; cd .. ; cd - ; cd ~ ; cd ~USER
ls -l ; ls -la ; ls -ld DIR ; ls -lh ; ls -i ; ls -Z
stat FILE ; file FILE ; tree -L 2 DIR
df -h PATH ; findmnt -T PATH ; findmnt
# type chars: - file  d dir  l link  b block  c char  s socket  p pipe
# /etc config · /var data+logs · /usr packaged · /srv served · /tmp lost at boot
```
