---
id: partitions-filesystems
title: GPT partitions and XFS, ext4 and VFAT file systems
module: storage
minutes: 50
level: foundation
summary: Identify disks safely, create and delete GPT partitions without touching existing data, and create, mount and use XFS, ext4 and VFAT file systems.
objectives: [STOR-01, FS-01, STOR-06]
skills: [block-devices, partitions, filesystems]
commands: [lsblk, blkid, parted, fdisk, gdisk, partprobe, mkfs, mount, umount, findmnt, df, resize2fs, xfs-repair]
labs: [STG-01, STG-06, STG-07, STG-08]
terms: [block-device, gpt, mbr, partition, filesystem-uuid, filesystem-label, xfs, ext4, vfat, mount-point, mount-option]
related: [persistent-mounts-swap, lvm]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "GNU parted manual", url: "https://www.gnu.org/software/parted/manual/parted.html" }
  - { title: "mkfs.xfs(8) manual page", url: "https://man7.org/linux/man-pages/man8/mkfs.xfs.8.html" }
---

## Introduction

Storage tasks are where a single wrong keystroke costs the most: writing a partition table to the wrong disk destroys
whatever was on it, and no undo exists. They are also some of the most reliable points on the exam once you have a
disciplined routine - identify, change, verify - and understand what each layer is.

This lesson covers the bottom of the storage stack: [[block-device|block devices]], partition tables, partitions and
file systems. You will learn how to recognise the disk you are allowed to change, how GPT partitions are laid out,
how to add a partition next to existing ones without disturbing them, and how to create and mount the three file
system types the objectives name - XFS, ext4 and VFAT. Making mounts permanent is the subject of the next lesson,
[Persistent mounts and swap](/learn/persistent-mounts-swap).

## Objectives

After this lesson you can:

- List block devices and identify an unused disk and the partitions on it.
- Create a GPT label, add partitions of exact sizes, and delete partitions (EX200: *List, create, and delete partitions on GPT disks*).
- Add a partition to a disk that already holds data, without affecting existing partitions (EX200: *Add new partitions ... non-destructively*).
- Create, mount, unmount and use XFS, ext4 and VFAT file systems, with labels (EX200: *Create, mount, unmount, and use VFAT, ext4, and XFS file systems*).

## Theory

### Block devices and their names

A block device is anything the kernel reads and writes in blocks. Disk names depend on the driver:

- `/dev/sda`, `/dev/sdb` ... - SCSI, SATA, USB and virtio-scsi disks (Proxmox's default controller); partitions `sdb1`, `sdb2`.
- `/dev/vda`, `/dev/vdb` ... - virtio-blk disks; partitions `vdb1`.
- `/dev/nvme0n1` ... - NVMe namespaces; partitions add a `p`: `nvme0n1p1`.

Names are assigned at boot in discovery order and can change when disks are added or removed, which is why
persistent configuration refers to file systems by UUID or label instead. Before changing anything, run `lsblk`: the
system disk shows partitions with `/boot` and an LVM physical volume holding `/` and swap; a new disk has no children
and no mount points.

### Partition tables: GPT and MBR

A disk starts with a **partition table** describing its partitions. Two formats exist:

- **[[gpt|GPT]]** (GUID Partition Table): up to 128 partitions by default, disks beyond 2 TiB, a backup copy of the
  table at the end of the disk, a unique GUID and an optional **name** per partition. Required for UEFI boot disks and
  the format the objectives name.
- **[[mbr|MBR]]** (msdos label): four primary partitions (or three plus an extended partition containing logical
  ones), 2 TiB limit. Legacy.

Each GPT partition also carries a **type** GUID - Linux file system, Linux swap, Linux LVM, EFI System - which tools
use as a hint. It does not format anything.

### Creating partitions with parted

`parted` changes the disk **immediately**; there is no "write" step to cancel. With `-s` (script mode) it never asks
questions - convenient and dangerous in equal measure.

- `parted -s DISK mklabel gpt` writes a new, empty GPT. Any existing partitions are lost.
- `parted -s DISK mkpart NAME [FSTYPE] START END` creates a partition. On GPT the first word is the partition name; the optional file system type only sets the type hint (`linux-swap` marks swap).
- `parted DISK unit MiB print free` shows partitions and the free gaps between them.
- `parted -s DISK rm N` deletes partition N; `set N lvm on` marks it as Linux LVM.

Work in **MiB**. parted's `MB` and `GB` are decimal (1 GB = 953.7 MiB), which produces sizes that look right and
fail a strict check. Start the first partition at `1MiB` for correct alignment and begin each subsequent partition
where the previous one ended: a 1 GiB partition is `1MiB 1025MiB`, the next 512 MiB one is `1025MiB 1537MiB`.

`fdisk` (and `gdisk`) are equally valid interactive tools. fdisk handles GPT, works on a copy in memory and changes
the disk only when you type `w` - safer for exploratory work. Use whichever you know well.

After changing a partition table, the kernel must learn about it. parted informs the kernel itself; if a disk is in
use, `partprobe DISK` asks again. `udevadm settle` waits until udev has created the new `/dev` nodes, so a following
`mkfs` does not race the device's appearance.

### Adding a partition non-destructively

When a disk already holds partitions with data, do not run `mklabel`. Print the free space, create the new partition
inside a free gap, and leave every existing partition untouched:

1. `parted DISK unit MiB print free` - note where free space begins.
2. `parted -s DISK mkpart NAME START END` inside that gap.
3. `udevadm settle; lsblk DISK` - the old partitions are unchanged, the new one appears.

### File systems

A partition is raw space; a **file system** organises it into files and directories. RHEL's main choices:

- **[[xfs|XFS]]** - RHEL's default. High performance, scales to huge sizes, grows online with `xfs_growfs`, **cannot shrink**. `mkfs.xfs -L LABEL DEV`; label changes with `xfs_admin -L` (unmounted).
- **[[ext4]]** - mature, grows online, can shrink offline with `resize2fs`. `mkfs.ext4 -L LABEL DEV`; label with `e2label` or `tune2fs -L`.
- **[[vfat|VFAT]]** - FAT32, readable by almost every OS, useful for exchange media and the EFI system partition. No Unix ownership or permissions. `mkfs.vfat -n LABEL DEV` (note `-n`); from the dosfstools package.

Every new file system receives a **[[filesystem-uuid|UUID]]** and optionally a **[[filesystem-label|label]]**,
both shown by `blkid` and `lsblk -f`. Formatting again creates a new UUID.

mkfs tools refuse to overwrite an existing file system unless forced (`mkfs.xfs -f`, `mkfs.ext4 -F`). Treat that refusal
as a warning that you may have picked the wrong device. `wipefs -a DEV` removes old signatures deliberately.

### Growing a partition and its file system

Growing takes two steps, in this order: first the layer underneath, then the file system. A partition can only grow
into free space that follows it on the disk. `parted /dev/sdb resizepart 1 3073MiB` moves the end of partition 1 (the
kernel may need `partprobe /dev/sdb` to notice); then `resize2fs /dev/sdb1` grows ext4 and `xfs_growfs /mountpoint`
grows XFS, both while mounted. Shrinking is different: XFS cannot shrink at all, and ext4 only offline and in the reverse
order (file system first, then the partition), which is why the exam does not ask for it. Whether `resizepart` on a
mounted partition needs the `-s` flag or a confirmation on RHEL 10: *needs real-VM verification*.

### Which partitioning tool, and what it writes

`parted`, `fdisk` and `gdisk` edit the same on-disk table; they differ in how you drive them.

| Tool | Style | Writes when | Good for |
|---|---|---|---|
| [[cmd:parted]] | one-line commands (`-s` for scripts) | immediately, after every command | scripts and exact `MiB` boundaries |
| [[cmd:fdisk]] | interactive menu (`g n t p w`) | only at `w`; `q` discards | looking around, undoing a mistake |
| [[cmd:gdisk]] | the same menu, GPT only, hex type codes | only at `w` | repairing a GPT; types `8300`, `8200`, `8e00` |

### Telling the kernel, and repairing

After the table changes, the kernel may keep the old one if any partition of that disk is in use. The partitioning tool says so (`Re-reading the partition table failed`). Run `partprobe DISK`, then `lsblk DISK`: only now can `mkfs` see `/dev/sdb1`. [[cmd:partprobe]] changes nothing on the disk.

If a mount fails with `wrong fs type, bad option, bad superblock`, do not repair first. Compare `blkid DEVICE` with the type you are mounting. Only a real XFS file system that fails to mount after its log was replayed needs [[cmd:xfs-repair]]: unmount it, `xfs_repair -n DEVICE` to look, `xfs_repair DEVICE` to fix. `xfs_repair -L` discards the log and is a last resort. ext4 uses `e2fsck` in the same way.

### A worked example, from requirement to proof

**Requirement:** on the empty disk `/dev/sdb`, create two partitions of 400 MiB and 200 MiB. The first is an XFS file system labelled `reports`.

1. **Look.** `lsblk /dev/sdb` shows no children, so nothing is lost.
2. **Table and partitions.** `parted -s /dev/sdb mklabel gpt mkpart reports 1MiB 401MiB mkpart spare 401MiB 601MiB` (`mklabel` is allowed only because the disk is empty).
3. **Kernel.** `partprobe -s /dev/sdb` prints `gpt partitions 1 2`.
4. **File system.** `mkfs.xfs -L reports /dev/sdb1` (XFS needs a partition of at least about 300 MiB; the tool says so otherwise).
5. **Proof.** `lsblk -f /dev/sdb` shows `xfs` and the label `reports` on `sdb1`, and `sdb2` without a file system.

### Mounting and unmounting

A file system becomes usable when it is **mounted** on a directory, its [[mount-point|mount point]]: `mkdir /archive;
mount /dev/sdb1 /archive`. `mount` detects the type of local file systems; `-t` names it explicitly. `findmnt
/archive` and `df -hT /archive` show what is mounted where. `umount /archive` (or the device) detaches it; it fails with
"target is busy" while a process - often your own shell's current directory - uses it.

Mounting on a non-empty directory hides its contents until the file system is unmounted. Manual mounts last until the
next reboot; persistence comes from /etc/fstab, covered in the next lesson.

VFAT has no owners or permission bits; everything appears owned by the user who mounted it (root) with permissions
from the `umask`, `uid=` and `gid=` mount options. If a requirement says a user must write to a VFAT file system,
those options are the tool.

## Visualize

```layers
title: The storage stack in this lesson
layers:
  - { title: "Disk", text: "/dev/sdb - a block device" }
  - { title: "Partition table", text: "GPT - created by parted mklabel gpt" }
  - { title: "Partitions", text: "/dev/sdb1, /dev/sdb2 ... - created by mkpart" }
  - { title: "File system", text: "xfs / ext4 / vfat - created by mkfs, has a UUID and label" }
  - { title: "Mount point", text: "/archive - where files become visible" }
```

```flow
title: Identify - change - verify
steps:
  - { title: "lsblk", text: "which disk is unused?" }
  - { title: "parted print free", text: "existing partitions and gaps" }
  - { title: "mkpart", text: "exact MiB boundaries" }
  - { title: "udevadm settle; lsblk", text: "new partition visible" }
  - { title: "mkfs; blkid", text: "type, label, UUID" }
  - { title: "mount; findmnt", text: "usable" }
```

## Commands

| Task | Command |
|---|---|
| All block devices | [[cmd:lsblk]] `lsblk`, `lsblk -f` |
| Partitions and free space | [[cmd:parted]] `parted /dev/sdb unit MiB print free` |
| New GPT label | `parted -s /dev/sdb mklabel gpt` |
| 1 GiB partition | `parted -s /dev/sdb mkpart archive 1MiB 1025MiB` |
| Delete partition 3 | `parted -s /dev/sdb rm 3` |
| File systems | [[cmd:mkfs]] `mkfs.xfs -L archive /dev/sdb1`, `mkfs.ext4 /dev/sdb2`, `mkfs.vfat -n XFER /dev/sdb3` |
| Signatures | [[cmd:blkid]] `blkid /dev/sdb1` |
| Mount / unmount | [[cmd:mount]] `mount /dev/sdb1 /archive`, [[cmd:umount]] `umount /archive` |
| What is mounted | [[cmd:findmnt]] `findmnt /archive`, [[cmd:df]] `df -hT` |

```console
# lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS /dev/sdb
NAME SIZE TYPE FSTYPE MOUNTPOINTS
sdb    5G disk
# parted -s /dev/sdb mklabel gpt
# parted -s /dev/sdb mkpart archive 1MiB 1025MiB
# parted -s /dev/sdb mkpart scratch 1025MiB 1537MiB
# udevadm settle
# mkfs.xfs -L archive /dev/sdb1
# mkfs.ext4 /dev/sdb2
# mkdir /archive /scratch
# mount /dev/sdb1 /archive; mount /dev/sdb2 /scratch
# df -hT /archive /scratch
Filesystem     Type  Size  Used Avail Use% Mounted on
/dev/sdb1      xfs   960M   39M  922M   5% /archive
/dev/sdb2      ext4  488M   24K  452M   1% /scratch
```

## Annotated Output

```annotated
command: parted /dev/sdb unit MiB print free
output: |
  Model: QEMU QEMU HARDDISK (scsi)
  Disk /dev/sdb: 5120MiB
  Sector size (logical/physical): 512B/512B
  Partition Table: gpt
  Disk Flags:

  Number  Start    End      Size     File system  Name     Flags
          0.02MiB  1.00MiB  0.98MiB  Free Space
   1      1.00MiB  1025MiB  1024MiB  xfs          archive
   2      1025MiB  1537MiB  512MiB   ext4         scratch
          1537MiB  5120MiB  3583MiB  Free Space
notes:
  - { line: 4, text: "The label type. `unknown` here means no partition table yet - only then is `mklabel` harmless." }
  - { line: 9, text: "Partition 1: start, end and size in MiB, the file system found on it and its GPT **name**." }
  - { line: 11, text: "The free gap. A new partition goes here: `mkpart NAME 1537MiB 2049MiB` for 512 MiB, existing partitions untouched." }
```

## Verify

- `lsblk DISK` and `parted DISK unit MiB print` - number and size of partitions, compared with the requirement (sizes within a small tolerance are normal).
- `blkid DEV` - `TYPE` and `LABEL` as requested.
- `findmnt MOUNTPOINT` - source and type; `df -hT` - size.
- Write a test file and read it back, as the user who must use the file system.

## Mount options

The fourth `/etc/fstab` field (and `mount -o`) takes comma-separated options. `defaults` means `rw,suid,dev,exec,auto,nouser,async`.
Common additions are `noexec` (no program may be run from it), `nosuid` (set-user-ID bits are ignored), `nodev`,
`ro`, and `nofail` (boot continues if the device is missing). After editing fstab run `systemctl daemon-reload`
and apply a change to a mounted file system with `mount -o remount /mountpoint`; `findmnt /mountpoint` shows the options
in effect. Remember that `noexec` blocks running scripts directly, but `bash script.sh` still works.

## Common Mistakes

> [!MISTAKE]
> `mklabel gpt` on a disk that already has partitions you were supposed to keep. Always `print free` first.

- **Wrong disk.** Device names are not stable; read lsblk every time.
- **Decimal units.** `mkpart p 1GB 2GB` is not 1 GiB. Use MiB.
- **Formatting before udev catches up.** `udevadm settle` before mkfs on a new partition.
- **`mkfs.vfat -L`** instead of `-n` for the label.
- **Forcing mkfs** (`-f`) without understanding why it refused.
- **Expecting a manual mount to survive a reboot.**

## Why Did This Fail?

```diagnose
symptom: "mkfs.xfs /dev/sdb3 says: 'appears to contain an existing filesystem' or the device does not exist."
steps:
  - { check: "Is it the right device?", run: "lsblk -f /dev/sdb", look_for: "partition 3 present, and which file system it already holds" }
  - { check: "Has the kernel seen the new partition?", run: "udevadm settle; partprobe /dev/sdb; ls /dev/sdb3", look_for: "the node exists" }
cause: "Either the partition node did not exist yet (udev race) or you are pointing at a partition that is already formatted."
fix: "Wait for udev / partprobe; if it already holds a file system, re-check the requirement before forcing with -f."
```

```diagnose
symptom: "umount /archive fails with 'target is busy'."
steps:
  - { check: "Who uses it?", run: "fuser -vm /archive", look_for: "a process - often bash in your own session" }
  - { check: "Your own shell?", run: "pwd", look_for: "a path under /archive" }
cause: "A process has a file open or its working directory inside the mount."
fix: "cd / (or stop the process), then umount again."
```

## Exam Focus

> [!EXAM]
> Storage tasks are graded after a reboot and by sizes within a tolerance. Use MiB, check `print free` before adding
> partitions, verify with `lsblk -f` and `blkid`, and never touch the system disk unless a task requires it.

- The partition must be the requested size; the file system must be the requested type and label.
- If a task says "do not destroy existing data", the existing partitions and their contents must survive.
- `man parted` and `parted --help` are available offline.

## Lab

Partition a blank disk with GPT, create XFS, ext4 and VFAT file systems and mount them by UUID.

::lab[STG-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[STG-06]

## Quiz

::quiz

## Summary

- Disks are block devices with unstable names; identify the right one with `lsblk` every time.
- GPT is the modern partition table: many partitions, named, with a backup copy.
- parted changes disks immediately; work in MiB, start at 1MiB, chain partition boundaries.
- Add partitions in free gaps (`print free`) to stay non-destructive.
- XFS (default, grow only), ext4 (grow and shrink offline), VFAT (portable, no Unix permissions; label with -n).
- mount/umount attach and detach; findmnt and df verify; persistence comes from fstab.

## Cheat Sheet

```bash
lsblk; lsblk -f; blkid
parted /dev/sdb unit MiB print free
parted -s /dev/sdb mklabel gpt                       # NEW table - destroys partitions
parted -s /dev/sdb mkpart archive 1MiB 1025MiB       # 1 GiB
parted -s /dev/sdb mkpart swap linux-swap 1025MiB 1537MiB
parted -s /dev/sdb set 3 lvm on; parted -s /dev/sdb rm 3
udevadm settle; partprobe /dev/sdb
mkfs.xfs -L archive /dev/sdb1
mkfs.ext4 -L scratch /dev/sdb2
mkfs.vfat -n XFER /dev/sdb3
xfs_admin -L newlabel /dev/sdb1; e2label /dev/sdb2 newlabel
mkdir -p /archive; mount /dev/sdb1 /archive; umount /archive
findmnt /archive; df -hT /archive
```
