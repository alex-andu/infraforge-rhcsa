---
id: persistent-mounts-swap
title: Persistent mounts by UUID or label, and swap
module: storage
minutes: 45
level: intermediate
summary: Write /etc/fstab entries that survive device renaming, validate them before any reboot, and add swap space from partitions and logical volumes persistently.
objectives: [STOR-05, STOR-06, FS-01]
skills: [fstab, swap, filesystems]
commands: [blkid, findmnt, mount, mkswap, swapon, free, parted, systemctl]
labs: [STG-05, STG-01, TRB-01, STG-06, STG-08]
terms: [fstab, filesystem-uuid, filesystem-label, swap, emergency-target, mount-point]
related: [partitions-filesystems, lvm, boot-troubleshooting]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "fstab(5) manual page", url: "https://man7.org/linux/man-pages/man5/fstab.5.html" }
  - { title: "systemd.mount(5) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.mount.html" }
---

## Introduction

A file system mounted by hand is gone after the next reboot. To make it permanent, it goes into
**[[fstab|/etc/fstab]]** - one line that systemd reads at every boot. That line is also the most dangerous text you
will write on a server: a typo in a UUID or a file system type can stop the next boot in
[[emergency-target|emergency mode]], far from your SSH session.

This lesson shows how to write fstab entries that are robust (by UUID or label rather than device name), how to
prove an entry correct **before** rebooting, and how to add swap space - as a partition or a logical volume - that is
active now and at every boot.

## Objectives

After this lesson you can:

- Write /etc/fstab entries that mount file systems at boot by UUID or by label (EX200: *Configure systems to mount file systems at boot by universally unique ID (UUID) or label*).
- Validate fstab and apply changes without rebooting.
- Create, activate and persist swap space on a new partition or logical volume, without disturbing existing data (EX200: *Add new partitions and logical volumes, and swap to a system non-destructively*).
- Recognise what happens at boot when an fstab entry is wrong, and recover.

## Theory

### Why not /dev/sdb1?

Device names are handed out in discovery order. Add a disk, change a controller or boot with a USB stick attached,
and yesterday's `/dev/sdb1` may be a different partition today. A [[filesystem-uuid|UUID]] is written into the file
system when it is created and travels with it; a [[filesystem-label|label]] is a name you chose at mkfs time. Both
identify the file system, wherever its device name ends up. Logical volume paths (`/dev/vgdata/lvapps`) are also
stable, because LVM names them from metadata.

`blkid` and `lsblk -f` print UUIDs and labels. To avoid typos, let the shell insert the UUID:
`echo "UUID=$(blkid -s UUID -o value /dev/sdb1) /archive xfs defaults 0 0" >> /etc/fstab` - with `>>`. A single `>`
replaces the whole file, including the root file system's line.

### The six fields

```text
UUID=5d1c...e6f   /archive   xfs    defaults   0 0
LABEL=backups     /backups   xfs    defaults   0 0
/dev/vgdata/lvapps /apps     xfs    defaults   0 0
UUID=8c2f...a8b9  none       swap   defaults   0 0
```

1. **Source** - `UUID=...`, `LABEL=...`, a stable path, or for NFS `server:/export`.
2. **Mount point** - an existing directory; `none` (or `swap`) for swap.
3. **Type** - `xfs`, `ext4`, `vfat`, `swap`, `nfs` ...
4. **Options** - `defaults` (rw, suid, dev, exec, auto, nouser, async), or a comma-separated list: `ro`, `noexec`,
   `nofail` (do not fail the boot if missing), `_netdev`, `x-systemd.automount`, `pri=10` for swap.
5. **dump** - legacy backup flag, `0`.
6. **fsck order** - `0` skips the boot-time check, `1` for the root file system, `2` for others. XFS does not use
   boot-time fsck, so `0` is customary for XFS; ext4 data file systems usually use `2` (or `0`).

### Reading one line, field by field

Take a line the way a requirement would ask for it: *mount the 1 GiB XFS file system `records` on `/srv/records`, by UUID, read-only for the application and with no program execution*.

```text
UUID=5d1c7e0a-3f4b-4c2d-9e8f-1a2b3c4d5e6f  /srv/records  xfs  defaults,ro,noexec  0  0
```

| Field | Value | What it says | If it is wrong |
|---|---|---|---|
| 1. source | `UUID=5d1c...` | find the file system whose superblock holds this identifier | `can't find UUID=...`; the boot stops in emergency mode |
| 2. mount point | `/srv/records` | the directory that must already exist | `mount point does not exist` |
| 3. type | `xfs` | which kernel driver reads it | `wrong fs type, bad option, bad superblock` |
| 4. options | `defaults,ro,noexec` | `defaults` plus two changes (see the table below) | `unknown mount option`, or a writable mount where read-only was required |
| 5. dump | `0` | old `dump` backup flag; nothing on RHEL uses it | no effect |
| 6. fsck order | `0` | `0` = no boot-time check, `1` = root, `2` = others | none for XFS, which is never checked at boot |

### Mount options you meet in tasks

An option changes how the **kernel** treats the mount, not the files on disk. `mount -o remount,OPTION MOUNTPOINT` applies a change to a mounted file system without unmounting it; `findmnt MOUNTPOINT` shows the options in force.

| Option | Meaning | Typical reason |
|---|---|---|
| `defaults` | `rw,suid,dev,exec,auto,nouser,async` | normal data |
| `ro` | read-only: writes fail with `Read-only file system` | archives, evidence |
| `noexec` | files cannot be run as programs from this mount | upload areas, `/tmp`-like places |
| `nosuid` | the set-user-ID bit is ignored | untrusted data |
| `nodev` | device files are not interpreted | untrusted data |
| `nofail` | a missing device does not stop the boot | removable or optional disks; not a fix for a wrong line |
| `_netdev` | needs the network first | NFS, iSCSI |
| `x-systemd.automount` | mount at first access | rarely used paths |

### A worked example, from requirement to proof

**Requirement:** a new partition `/dev/sdb1` must be mounted on `/srv/records` as XFS, by UUID, with `noexec`, and survive a reboot.

1. **Read the words.** "By UUID" decides field 1, `noexec` field 4, "XFS" field 3, "survive a reboot" means an fstab line.
2. **Look first.** `lsblk -f /dev/sdb` must show `sdb1` with `xfs` (or no file system yet).
3. **Write the line without typing the UUID:**
   `mkdir -p /srv/records` and
   `echo "UUID=$(blkid -s UUID -o value /dev/sdb1) /srv/records xfs defaults,noexec 0 0" >> /etc/fstab`
4. **Validate:** `findmnt --verify`, `systemctl daemon-reload`, `mount -a`.
5. **Proof:** `findmnt /srv/records` lists `noexec` in `OPTIONS`; `grep records /etc/fstab` shows `UUID=`; after a reboot the same two commands give the same result.

### Message, layer, first command

| What you see | Layer | First command |
|---|---|---|
| `can't find UUID=...` | field 1: the identifier does not exist | `blkid`, compare character by character |
| `LABEL=x`: no such device | field 1: no file system with this label (renamed, not created, or two disks) | `blkid -L x`, `lsblk -f` |
| `wrong fs type, bad option, bad superblock` | field 3 or 4, or the file system is damaged | `blkid DEVICE`, then `dmesg \| tail` |
| `mount point does not exist` | field 2 | `ls -ld DIRECTORY`, `mkdir -p` |
| `unknown mount option` | field 4 | `man mount` for the type, remove the option |
| emergency mode at boot | any of the above on a local file system | root password on the console, `findmnt --verify` |

### How systemd uses fstab

At boot (and on `systemctl daemon-reload`), the systemd fstab generator turns each line into a `.mount` or `.swap`
unit. Local file systems are required by `local-fs.target`; if one fails to mount and the entry does not carry
`nofail`, the boot cannot reach its target and systemd drops into emergency mode, asking for the root password on the
console.

When you edit fstab on a running system, systemd still uses the units it generated from the old file until you run
`systemctl daemon-reload` - `mount` even prints a hint about it. The safe routine after every edit is therefore:

1. `findmnt --verify` - parses fstab and checks every source, target and type. Errors are what would break the boot.
2. `systemctl daemon-reload` - regenerate the mount units.
3. `mount -a` - mount everything not yet mounted (for swap: `swapon -a`).
4. `findmnt MOUNTPOINT` - the result is what you expect.

`mount -a` succeeding is the strongest evidence short of a reboot that the entry works; on the exam, reboot at the end
anyway.

### Swap

**[[swap|Swap]]** is disk space the kernel uses for memory pages when RAM is short. It can live on a partition, a
logical volume or a file. The steps are always the same:

1. Create the space - a partition (`parted mkpart NAME linux-swap START END`) or an LV (`lvcreate -n lvswap -L 512M VG`).
2. `mkswap DEVICE` - writes the swap signature and prints its UUID.
3. Add an fstab line: `UUID=... none swap defaults 0 0` (or the LV path).
4. `swapon -a` - activates every swap entry in fstab, which tests your line at the same time.
5. `swapon --show` and `free -h` - the new area is listed and the Swap total grew.

Swap areas have a priority; higher is used first. Add `pri=N` in the options field when a requirement asks for one.
Adding swap is non-destructive when you use free space; existing partitions and the system's own swap are untouched.

`swapoff DEVICE` deactivates an area (the kernel moves its pages back to RAM or other swap), which is needed before
removing or resizing it.

### Labels versus UUIDs

Both are valid for the objective. Labels are readable (`LABEL=backups`) but must be unique - two disks with the same
label make the result unpredictable. UUIDs are unique by construction. When a requirement says "by label", create the
file system with the label and use `LABEL=` in fstab; when it says "by UUID", use `UUID=`.

## Visualize

```flow
title: After every fstab edit
steps:
  - { title: "edit /etc/fstab", text: "append with >>, or use an editor" }
  - { title: "findmnt --verify", text: "no [E] errors" }
  - { title: "systemctl daemon-reload", text: "regenerate mount units" }
  - { title: "mount -a / swapon -a", text: "mount what is missing" }
  - { title: "findmnt / swapon --show", text: "result as required" }
```

```layers
title: Boot with a broken fstab entry
layers:
  - { title: "systemd-fstab-generator", text: "creates srv-records.mount from the line" }
  - { title: "local-fs.target", text: "requires the mount" }
  - { title: "mount fails", text: "wrong UUID, wrong type, missing directory" }
  - { title: "emergency.target", text: "console only, root password, / read-only" }
```

## Commands

| Task | Command |
|---|---|
| UUID of a file system | [[cmd:blkid]] `blkid -s UUID -o value /dev/sdb1` |
| Append an entry | `echo "UUID=$(blkid -s UUID -o value /dev/sdb1) /archive xfs defaults 0 0" >> /etc/fstab` |
| By label | `echo 'LABEL=backups /backups xfs defaults 0 0' >> /etc/fstab` |
| Validate | [[cmd:findmnt]] `findmnt --verify` |
| Apply | [[cmd:systemctl]] `systemctl daemon-reload`, [[cmd:mount]] `mount -a` |
| Swap partition | [[cmd:parted]] `parted -s /dev/sdc mkpart swap linux-swap 1025MiB 1793MiB` |
| Swap signature | [[cmd:mkswap]] `mkswap /dev/sdc2` |
| Activate from fstab | [[cmd:swapon]] `swapon -a`, `swapon --show` |
| Memory overview | [[cmd:free]] `free -h` |

```console
# mkswap /dev/sdc2
Setting up swapspace version 1, size = 768 MiB (805302272 bytes)
no label, UUID=8c2f1a3e-7d4b-4e1f-a2b3-c4d5e6f7a8b9
# echo "UUID=$(blkid -s UUID -o value /dev/sdc2) none swap defaults 0 0" >> /etc/fstab
# swapon -a
# swapon --show
NAME      TYPE      SIZE USED PRIO
/dev/dm-1 partition   2G   0B   -2
/dev/sdc2 partition 768M   0B   -3
# mkfs.xfs -L backups /dev/sdd1 >/dev/null
# mkdir /backups
# echo 'LABEL=backups /backups xfs defaults 0 0' >> /etc/fstab
# findmnt --verify && systemctl daemon-reload && mount -a
Success, no errors or warnings detected
# findmnt /backups
TARGET   SOURCE    FSTYPE OPTIONS
/backups /dev/sdd1 xfs    rw,relatime,seclabel,attr2,inode64,logbufs=8,logbsize=32k,noquota
```

## Annotated Output

```annotated
command: findmnt --verify --verbose
output: |
  /
     [ ] target exists
     [ ] FS options: rw,relatime
  /archive
     [ ] target exists
     [ ] UUID=5d1c7e0a-3f4b-4c2d-9e8f-1a2b3c4d5e6f translated to /dev/sdb1
     [ ] source /dev/sdb1 exists
     [ ] FS type is xfs
  /srv/records
     [E] unreachable source: UUID=0b6e2f4a-1c3d-4e5f-8a9b-0c1d2e3f4a5c
     [E] target does not exist
  none
     [ ] swap
  0 parse errors, 2 errors, 0 warnings
notes:
  - { line: 4, text: "A healthy entry: target exists, UUID resolves to a device, type matches." }
  - { line: 10, text: "[E] = error. No file system has this UUID - typo, or the file system was re-created." }
  - { line: 11, text: "The mount point directory is missing. Either error alone stops the boot in emergency mode." }
```

## Verify

- `findmnt --verify` reports no errors.
- `findmnt MOUNTPOINT` shows the expected source and type; for swap `swapon --show` lists the device.
- `grep MOUNTPOINT /etc/fstab` uses `UUID=` or `LABEL=` as the requirement asks.
- `free -h` shows the larger swap total.
- Reboot (in labs: **Check with reboot**) and check again.

## Common Mistakes

> [!MISTAKE]
> `echo ... > /etc/fstab` with one `>` overwrites the file. The next boot cannot find the root file system's options
> and other mounts. Always `>>`, or edit with vim.

- **Rebooting to test fstab** instead of `findmnt --verify` and `mount -a`.
- **Forgetting `systemctl daemon-reload`** after editing; systemd may mount the old definition.
- **Forgetting to create the mount point directory.**
- **Copying a UUID by hand** and mistyping one character.
- **Re-running mkfs** after writing fstab - the UUID changes.
- **swapon DEVICE** without an fstab line: active now, gone after reboot.
- **Wrong type** in fstab (ext4 for an XFS file system).

## Why Did This Fail?

```diagnose
symptom: "mount -a prints: mount: /srv/records: can't find UUID=..."
steps:
  - { check: "Real UUIDs", run: "blkid", look_for: "the UUID of the intended partition" }
  - { check: "Compare", run: "grep records /etc/fstab", look_for: "a differing character" }
  - { check: "Everything else", run: "findmnt --verify --verbose", look_for: "other [E] lines - type, missing directory" }
cause: "The UUID in fstab does not exist (typo or the file system was re-created)."
fix: "Correct the UUID (better: insert it with $(blkid -s UUID -o value DEV)), then findmnt --verify, daemon-reload, mount -a."
```

```diagnose
symptom: "The new swap area is active, but after a reboot free -h shows the old total."
steps:
  - { check: "Is it in fstab?", run: "grep swap /etc/fstab", look_for: "a line for the new area with type swap" }
  - { check: "Does the line work?", run: "swapoff /dev/sdc2; swapon -a; swapon --show", look_for: "the area listed again" }
cause: "It was activated with swapon DEVICE only, or the fstab line is wrong."
fix: "Add 'UUID=... none swap defaults 0 0' and test with swapon -a."
```

## Exam Focus

> [!EXAM]
> Every storage task is checked after a reboot. After each fstab edit: `findmnt --verify`, `systemctl daemon-reload`,
> `mount -a` (or `swapon -a`). If the task says UUID or label, use exactly that form.

- Mount points must exist and must not be inside another file system you might unmount.
- Swap: mkswap, fstab line with type swap and mount point none, `swapon -a`.
- If a reboot ever lands in emergency mode, the [boot troubleshooting lesson](/learn/boot-troubleshooting) shows the recovery.

## Lab

Add a data partition and swap to a disk that already holds data, and mount a second disk by label.

::lab[STG-05]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[STG-06]

::lab[TRB-01]

Two mounts broken in different ways, plus a constraint to meet:

::lab[STG-08]

## Quiz

::quiz

## Summary

- fstab has six fields: source, mount point, type, options, dump, fsck order.
- Use `UUID=`, `LABEL=` or LVM paths - never bare `/dev/sdX` names.
- Validate with `findmnt --verify`, then `systemctl daemon-reload` and `mount -a`.
- A failed local mount without `nofail` stops the boot in emergency mode.
- Swap: create space, `mkswap`, fstab line `none swap defaults 0 0`, `swapon -a`, check `swapon --show` and `free -h`.

## Cheat Sheet

```bash
blkid; lsblk -f
blkid -s UUID -o value /dev/sdb1
echo "UUID=$(blkid -s UUID -o value /dev/sdb1) /archive xfs defaults 0 0" >> /etc/fstab
echo 'LABEL=backups /backups xfs defaults 0 0' >> /etc/fstab
mkdir -p /archive /backups
findmnt --verify && systemctl daemon-reload && mount -a
findmnt /archive; df -hT /archive
mkswap /dev/sdc2
echo "UUID=$(blkid -s UUID -o value /dev/sdc2) none swap defaults 0 0" >> /etc/fstab
swapon -a; swapon --show; free -h
swapoff /dev/sdc2                                # before removing it
```
