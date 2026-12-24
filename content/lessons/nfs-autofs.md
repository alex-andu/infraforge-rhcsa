---
id: nfs-autofs
title: NFS client mounts and autofs
module: network-storage
minutes: 45
level: intermediate
summary: Discover NFS exports, mount them manually and at boot, and configure autofs master and indirect maps - including wildcard maps - so shares mount on demand.
objectives: [FS-02, FS-03, STOR-05]
skills: [nfs, autofs, fstab]
commands: [showmount, mount, umount, findmnt, systemctl, automount]
labs: [NFS-01, AUTOFS-01, AUTOFS-02, NFS-02, NFS-03]
terms: [nfs, export, autofs, master-map, indirect-map, direct-map, fstab, mount-point]
related: [persistent-mounts-swap, firewalld]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "nfs(5) manual page", url: "https://man7.org/linux/man-pages/man5/nfs.5.html" }
  - { title: "auto.master(5) manual page", url: "https://man7.org/linux/man-pages/man5/auto.master.5.html" }
---

## Introduction

Shared directories on a network file server are a daily reality: home directories that follow users from machine to
machine, project shares, archives. As an NFS **client**, a RHEL system can mount such shares like local file systems -
manually, at every boot through fstab, or **on demand** with autofs, which mounts a share the moment someone accesses
its path and unmounts it again when it is idle.

This lesson covers both client methods named in the objectives. You will learn how to discover what a server exports,
how NFS mounts behave, how to make them persistent, and how autofs maps work - including the wildcard map that serves
any number of user directories with one line.

## Objectives

After this lesson you can:

- List the exports of an NFS server and mount and unmount an export manually (EX200: *Mount and unmount network file systems using NFS*).
- Make an NFS mount persistent in /etc/fstab.
- Configure autofs with master and indirect maps, including wildcard keys, and direct maps (EX200: *Configure autofs*).
- Verify mounts and diagnose the common failures (wrong path, firewall, service not enabled).

## Theory

### NFS in one page

**[[nfs|NFS]]** lets a server share (export) directories over the network. An **[[export]]** is defined on the server
in `/etc/exports` or `/etc/exports.d/*.exports` with the clients allowed and options such as `rw`/`ro`, `sync` and
`root_squash` (root on the client is mapped to an unprivileged user on the server). The RHCSA objectives cover the
client side; the server is provided for you.

RHEL clients speak NFSv4 by default and negotiate the highest version both sides support (4.2 on current systems).
NFSv4 needs only TCP port 2049 on the server. The client package is `nfs-utils`.

File ownership over NFS is numeric: a file owned by UID 2001 on the server appears as owned by whichever local user
has UID 2001. Consistent UIDs across systems (or a central directory service) matter, and so does the server's
`root_squash`: being root on the client does not make you root on the share.

### Discovering exports

`showmount -e SERVER` asks the server's mount daemon for its export list. It needs the `mountd` and `rpc-bind`
services reachable through the server's firewall; NFSv4-only servers may not answer at all. In that case, mount the
server's NFSv4 pseudo-root and look around: `mount SERVER:/ /mnt; ls /mnt`.

### Manual mounts

`mount -t nfs SERVER:/export/path /mountpoint` - the source is written `host:path`. Options go after `-o`: `ro`,
`vers=4.2`, `sync`, `soft`/`hard` (keep `hard`, the default, unless a requirement says otherwise). `findmnt
/mountpoint` shows `nfs4` as the type for any NFSv4 mount; `nfsstat -m` or `mount | grep nfs` show the negotiated
options. `umount /mountpoint` detaches it.

### Persistent mounts in fstab

An NFS line in `/etc/fstab` follows the usual six fields:

`serverb:/exports/projects  /mnt/projects  nfs  defaults  0 0`

The type `nfs` tells systemd this is a network file system, so it orders the mount after the network is online and
does not treat it as a local file system that blocks the boot. `_netdev` makes that explicit and is needed only when
the type would not reveal it. Verify like any fstab entry: `findmnt --verify`, `systemctl daemon-reload`, `mount -a`.

### autofs: mounts on demand

**[[autofs]]** watches configured directories. When a process accesses a path under one of them, autofs mounts the
corresponding share there; after a timeout without use (5 minutes by default), it unmounts it. Nothing is mounted at
boot, so an unreachable server does not slow the boot, and hundreds of possible shares cost nothing until used.

autofs is configured with maps:

- The **[[master-map|master map]]**, `/etc/auto.master` plus files in `/etc/auto.master.d/*.autofs`. Each line names a
  directory autofs manages and the map file for it: `/remote  /etc/auto.remote`. Use a drop-in file in
  `auto.master.d` (the name must end in `.autofs`) rather than editing auto.master.
- An **[[indirect-map|indirect map]]** (here `/etc/auto.remote`): each line is a **key** - a subdirectory name under
  the managed directory - optional mount options, and the location:
  `alice  -rw,sync  serverb:/exports/homes/alice`. Accessing `/remote/alice` mounts that export.
- A **[[direct-map|direct map]]**: master map line `/-  /etc/auto.direct`, map lines with absolute paths:
  `/mnt/docs  -ro  serverb:/exports/docs`. Each path is mounted exactly where listed.

### Wildcards

Writing one line per user does not scale. In an indirect map, the key `*` matches any name, and `&` in the location
is replaced by the matched key:

`*  -rw,sync  serverb:/exports/homes/&`

Accessing `/remote/bob` mounts `serverb:/exports/homes/bob`; a new user's directory works without touching the map.

### Reading a map line piece by piece

A map line has three parts separated by white space: **key**, **options**, **location**.

| Part | Example | Meaning |
|---|---|---|
| key | `sales` | In an indirect map: the subdirectory name under the managed directory. In a direct map: the full absolute path. `*` matches any name. |
| options | `-ro,sync` | Mount options, always starting with a dash. They are passed to `mount`. Optional. |
| location | `serverb:/exports/sales` | `server:/path`. `&` is replaced by the key. |

The master map line has two parts: the **managed directory** and the **map file** (optionally followed by options for the
whole map, such as `--timeout=60`). `/-` as the managed directory means "this is a direct map".

| | Indirect map | Direct map |
|---|---|---|
| Master line | `/team  /etc/auto.team` | `/-  /etc/auto.direct` |
| Map line | `sales  -rw  serverb:/exports/sales` | `/data/archive  -ro  serverb:/exports/archive` |
| Result | `/team/sales` | `/data/archive` |
| Use it when | many shares below one parent, or wildcards | a share must appear at one exact path outside any shared parent |

Worked example. Requirement: *"The archive export must be readable at `/data/archive`, never writable, and mounted
only when used."* Reading it: "exact path" means a **direct** map, "never writable" means the option **`ro`**,
"only when used" means **autofs** and no fstab line. Commands: a master drop-in with `/-`, a one-line map, then
`systemctl enable --now autofs`, and the proof is `ls /data/archive; findmnt /data/archive`.

### Running and checking autofs

Install `autofs`, write the maps, then `systemctl enable --now autofs`. After changing the master map, `systemctl
reload autofs` (or restart) makes autofs read it again; changes to an indirect map's entries are picked up on the next
lookup. Do **not** create the subdirectories (`/remote/alice`) yourself - autofs creates them on access; the managed
directory (`/remote`) is created by autofs as well.

An indirect mount point looks empty in `ls /remote` until a key has been accessed, because autofs cannot list every
possible key. Access the full path (`ls /remote/alice` or `cd /remote/alice`) to trigger the mount. The `browse` option
(or `--ghost` in the master map) pre-creates directories for keys explicitly listed in the map, which is convenient
for humans but does not work with `*`.

## Visualize

```flow
title: First access to /remote/alice
steps:
  - { title: "ls /remote/alice", text: "process looks up the key alice" }
  - { title: "autofs", text: "master map: /remote → /etc/auto.remote" }
  - { title: "Map lookup", text: "* matches, & = alice → serverb:/exports/homes/alice" }
  - { title: "NFS mount", text: "mounted on /remote/alice, ls continues" }
  - { title: "Idle timeout", text: "unmounted again" }
```

```layers
title: autofs configuration files
layers:
  - { title: "/etc/auto.master.d/remote.autofs", text: "/remote  /etc/auto.remote" }
  - { title: "/etc/auto.remote (indirect)", text: "*  -rw,sync  serverb:/exports/homes/&" }
  - { title: "/etc/auto.direct (direct)", text: "/mnt/docs  -ro  serverb:/exports/docs   (master line: /-  /etc/auto.direct)" }
  - { title: "autofs.service", text: "systemctl enable --now autofs" }
```

## Commands

| Task | Command |
|---|---|
| Exports of a server | [[cmd:showmount]] `showmount -e serverb` |
| Manual mount | [[cmd:mount]] `mount -t nfs serverb:/exports/projects /mnt/projects` |
| Check it | [[cmd:findmnt]] `findmnt /mnt/projects` |
| Unmount | [[cmd:umount]] `umount /mnt/projects` |
| Persistent | `echo 'serverb:/exports/projects /mnt/projects nfs defaults 0 0' >> /etc/fstab` |
| autofs master drop-in | `echo '/remote /etc/auto.remote' > /etc/auto.master.d/remote.autofs` |
| Wildcard indirect map | `echo '* -rw,sync serverb:/exports/homes/&' > /etc/auto.remote` |
| Start autofs | [[cmd:systemctl]] `systemctl enable --now autofs` |
| Trigger and verify | `ls /remote/alice; findmnt /remote/alice` |

```console
# showmount -e serverb
Export list for serverb:
/exports/homes    *
/exports/projects *
# mkdir -p /mnt/projects
# echo 'serverb:/exports/projects /mnt/projects nfs defaults 0 0' >> /etc/fstab
# systemctl daemon-reload; mount -a
# findmnt /mnt/projects
TARGET        SOURCE                    FSTYPE OPTIONS
/mnt/projects serverb:/exports/projects nfs4   rw,relatime,vers=4.2,rsize=262144,wsize=262144,...
# dnf install -y autofs
# echo '/remote /etc/auto.remote' > /etc/auto.master.d/remote.autofs
# echo '* -rw,sync serverb:/exports/homes/&' > /etc/auto.remote
# systemctl enable --now autofs
# ls /remote
# ls /remote/alice
WELCOME
# findmnt /remote/alice
TARGET        SOURCE                         FSTYPE OPTIONS
/remote/alice serverb:/exports/homes/alice   nfs4   rw,relatime,sync,vers=4.2,...
```

## Annotated Output

```annotated
command: mount | grep -E 'autofs|nfs4'
output: |
  /etc/auto.remote on /remote type autofs (rw,relatime,fd=6,pgrp=1234,timeout=300,minproto=5,maxproto=5,indirect,pipe_ino=23456)
  serverb:/exports/homes/alice on /remote/alice type nfs4 (rw,relatime,sync,vers=4.2,rsize=262144,wsize=262144,hard,proto=tcp,sec=sys,clientaddr=10.20.0.21,addr=10.20.0.22)
notes:
  - { line: 1, text: "autofs's own placeholder on /remote: an indirect map with a 300 second idle timeout. Present as soon as autofs runs." }
  - { line: 2, text: "The real NFS mount, created on first access to /remote/alice. vers=4.2 was negotiated; hard is the default retry behaviour." }
```


`automount -m` shows what autofs has actually loaded, which is the first thing to compare with the files you wrote:

```annotated
command: automount -m
output: |
  autofs dump map information
  ===========================
  global options: none configured
  Mount point: /team

  source(s):

    instance type(s): file
    map: /etc/auto.team

    sales | -rw,sync serverb:/exports/sales
    ops | -rw,sync serverb:/exports/ops
notes:
  - { line: 4, text: "The managed directory from the master map. If it is missing here, the master map line was not read: check the .autofs suffix and reload." }
  - { line: 9, text: "The map file that belongs to this mount point." }
  - { line: 11, text: "One line per key: key, then options and location. An empty list means the map file is empty or unreadable." }
```

## Verify

- `findmnt MOUNTPOINT` shows type `nfs4` and the expected source.
- Read (and, for rw, write) a file as the user who must use the share.
- fstab: `findmnt --verify`, then `mount -a`; autofs: `systemctl is-enabled autofs`, `systemctl is-active autofs`.
- autofs: access a key (`ls /remote/alice`), then `findmnt /remote/alice`. Try a second key to prove the wildcard.
- Reboot and repeat - autofs mounts must work again after the first access.

## Common Mistakes

> [!MISTAKE]
> Creating `/remote/alice` by hand or putting the autofs mounts in /etc/fstab. autofs manages the directory; fstab
> entries for the same paths conflict with it.

- **Expecting `ls /remote` to list shares.** Indirect maps show only keys already accessed (unless browse is used for explicit keys).
- **Master map drop-in without the `.autofs` suffix** - it is ignored.
- **Forgetting `systemctl enable`** - autofs works until the reboot.
- **Wrong export path** - check with showmount or by mounting the pseudo-root.
- **Spaces in the wrong place:** a map line is `key  options  location`; options start with `-`.
- **Assuming root on the client is root on the share** - root_squash maps it to nobody.

## Why Did This Fail?

```diagnose
symptom: "ls /remote/alice says No such file or directory."
steps:
  - { check: "Is autofs running and enabled?", run: "systemctl status autofs", look_for: "active (running)" }
  - { check: "Is the master map entry loaded?", run: "automount -m | head -20", look_for: "Mount point: /remote with the map file" }
  - { check: "Does the map line resolve?", run: "cat /etc/auto.remote; showmount -e serverb", look_for: "the export path matching server:/exports/homes/&" }
  - { check: "Does a manual mount work?", run: "mount serverb:/exports/homes/alice /mnt; umount /mnt", look_for: "success, ruling out server and firewall issues" }
cause: "Typically a master map file without the .autofs suffix, autofs not reloaded after the change, or a wrong export path."
fix: "Fix the file name or path, systemctl reload autofs (enable --now if needed), then access the path again."
```

```diagnose
symptom: "mount serverb:/exports/projects /mnt/projects hangs and finally times out."
steps:
  - { check: "Name and route", run: "getent hosts serverb; ping -c 2 serverb", look_for: "the right address, replies" }
  - { check: "NFS port reachable", run: "timeout 3 bash -c '</dev/tcp/serverb/2049' && echo open", look_for: "open" }
cause: "The server's firewall does not allow the nfs service (or the server is down)."
fix: "On the server: firewall-cmd --permanent --add-service=nfs; firewall-cmd --reload (not part of a client-only task, but know the symptom)."
```

## Message, layer, first command

| What you see | Layer | First command |
|---|---|---|
| `No such file or directory` below the managed directory | autofs did not take over the directory | `automount -m`, then `systemctl status autofs` |
| `clnt_create: RPC: Program not registered` or no export list | server side or firewall | `showmount -e SERVER`, then try a manual `mount` |
| `Permission denied` on a mounted share | server export rules or file ownership by numeric UID | `ls -ln`, `id` on both sides |
| `Read-only file system` | the `ro` option, or the export is `ro` | `findmnt -o TARGET,OPTIONS PATH` |
| works only until the reboot | service not enabled | `systemctl is-enabled autofs` |

## Exam Focus

> [!EXAM]
> For autofs tasks: master map drop-in, map file, `systemctl enable --now autofs`, then **access the path** to prove it.
> For fstab NFS tasks: the `server:/path` source and type `nfs`, then `mount -a`. Both must work after a reboot.

- Wildcard home directories: `* -rw,sync server:/path/&`.
- `man 5 autofs` and `man auto.master` contain map examples offline.
- Do not mix fstab and autofs for the same path.

## Lab

Mount a share manually and at boot, then configure on-demand home directories with an autofs wildcard map.

::lab[NFS-01]

::lab[AUTOFS-01]

::lab[AUTOFS-02]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[NFS-02]

::lab[NFS-03]

## Quiz

::quiz

## Summary

- NFS sources are `server:/export`; RHEL negotiates NFSv4.2 and shows type nfs4.
- `showmount -e` lists exports when mountd is reachable; otherwise mount `server:/` and browse.
- fstab lines with type `nfs` are ordered after the network automatically.
- autofs: master map (`/etc/auto.master.d/*.autofs`) → map file; indirect keys are subdirectories, direct maps use absolute paths.
- `*` and `&` make one line serve every key.
- Enable autofs, access the path to trigger the mount, verify with findmnt.

## Cheat Sheet

```bash
dnf install -y nfs-utils autofs
showmount -e serverb
mount -t nfs serverb:/exports/projects /mnt/projects; findmnt /mnt/projects
echo 'serverb:/exports/projects /mnt/projects nfs defaults 0 0' >> /etc/fstab
systemctl daemon-reload; mount -a
# autofs - indirect with wildcard
echo '/remote /etc/auto.remote' > /etc/auto.master.d/remote.autofs
echo '* -rw,sync serverb:/exports/homes/&' > /etc/auto.remote
# autofs - direct
echo '/- /etc/auto.direct' > /etc/auto.master.d/direct.autofs
echo '/mnt/docs -ro serverb:/exports/docs' > /etc/auto.direct
systemctl enable --now autofs; systemctl reload autofs
ls /remote/alice; findmnt /remote/alice
```
