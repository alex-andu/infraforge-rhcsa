---
id: lvm-snapshots
title: LVM snapshots and thin provisioning
module: lvm
minutes: 40
level: advanced
beyond: true
summary: Beyond RHCSA - take copy-on-write snapshots of logical volumes before risky changes, mount and inspect them, roll back by merging, and create thin pools and thin volumes that allocate space only when written.
objectives: [STOR-04]
skills: [lvm]
commands: [lvcreate, lvs, lvconvert, lvextend, mount, findmnt]
labs: [LVM-03]
terms: [lvm, logical-volume, volume-group, physical-extent]
related: [lvm, persistent-mounts-swap, archives]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "lvmthin(7) manual page", url: "https://man7.org/linux/man-pages/man7/lvmthin.7.html" }
  - { title: "lvcreate(8) manual page", url: "https://man7.org/linux/man-pages/man8/lvcreate.8.html" }
  - { title: "lvconvert(8) manual page", url: "https://man7.org/linux/man-pages/man8/lvconvert.8.html" }
---

## Introduction

> [!BEYOND]
> Snapshots and thin provisioning are not EX200 objectives. They build directly on the LVM lesson and are everyday
> tools for administrators: a snapshot before an upgrade turns a failed change into a two-minute rollback.

A **snapshot** freezes the state of a logical volume at one moment. LVM does not copy the data when you create it;
it only records the blocks that change afterwards, so creating a snapshot takes a second, even for a large volume.
**Thin provisioning** goes further: volumes get a virtual size and consume space from a shared pool only as data is
written. Both features change how you plan capacity, and both have failure modes you must monitor.

## Objectives

After this lesson you can:

- Explain copy-on-write snapshots and size them for the expected amount of change.
- Create, list, mount (read-only) and remove a snapshot.
- Roll a volume back to its snapshot with `lvconvert --merge`.
- Create a thin pool and thin volumes, and monitor pool usage.

## Theory

### Classic (thick) snapshots

```console
# lvcreate -s -n lvapp-pre -L 256M vgdata/lvapp
  Logical volume "lvapp-pre" created.
# lvs vgdata
  LV        VG     Attr       LSize   Pool Origin Data%
  lvapp     vgdata owi-aos--- 600.00m
  lvapp-pre vgdata swi-a-s--- 256.00m      lvapp  0.01
```

`-s` (`--snapshot`) makes a snapshot of the **origin** `vgdata/lvapp`; `-L` sizes the copy-on-write area. When a block
of the origin changes, LVM first copies the old block into the snapshot. The snapshot therefore needs space for every
block that changes while it exists - not for the whole origin. `Data%` in `lvs` shows how full it is. **If it reaches
100 %, the snapshot becomes invalid** and is useless; size it generously or extend it with `lvextend`, and remove it as
soon as it is no longer needed, because every write to the origin costs an extra copy.

In the `Attr` column, `o` marks an origin and `s` a snapshot.

### Sizing a snapshot

Estimate how much of the origin will be rewritten while the snapshot exists, then add a margin. A package upgrade
that replaces 300 MiB of files on a 10 GiB volume needs a little more than 300 MiB; a database that rewrites its
whole data file needs the full size of that file. When in doubt, `-l 100%ORIGIN` reserves as much space as the origin
itself, which can never overflow. You can also let LVM grow snapshots automatically: with
`snapshot_autoextend_threshold = 70` and `snapshot_autoextend_percent = 20` in `/etc/lvm/lvm.conf`, the monitoring
service (`lvm2-monitor`) extends a snapshot by 20 % whenever it passes 70 % - as long as the volume group has free
extents. Without free extents, autoextension cannot help, which is one more reason to leave some space unallocated in
volume groups that hold snapshots.

### Consistency

A snapshot captures the blocks on disk at one instant. Data that an application still holds in memory is not in it,
so for databases and similar services, stop the service briefly or use its own "flush and freeze" mechanism before
creating the snapshot, then resume. For ordinary files the result is "crash-consistent" - the same state as after a
sudden power loss - which journaling file systems such as XFS and ext4 recover from cleanly when the snapshot is
mounted.

### Using a snapshot

- **Inspect or back up a consistent state**: mount the snapshot read-only and archive it while the origin stays in
  use: `mount -o ro,nouuid /dev/vgdata/lvapp-pre /mnt/snap` (`nouuid` is required for XFS, because the snapshot has the
  same file system UUID as the mounted origin).
- **Roll back**: merge the snapshot into the origin. The origin returns to the snapshot's state and the snapshot
  disappears:

```console
# umount /srv/app
# lvconvert --merge vgdata/lvapp-pre
  Merging of volume vgdata/lvapp-pre started.
  vgdata/lvapp: Merged: 100.00%
# mount /srv/app
```

If the origin is in use (for example the root file system), the merge is deferred until the next activation of the
volume - in practice, the next reboot.

- **Discard**: `lvremove vgdata/lvapp-pre` when the change succeeded.

### Thin provisioning

A **thin pool** is a special logical volume that holds data for **thin volumes**. Each thin volume has a virtual size
that may exceed the pool (over-provisioning); blocks are allocated from the pool only when written.

```console
# lvcreate --type thin-pool -L 512M -n thinpool vgdata
# lvcreate --type thin -V 2G --thinpool vgdata/thinpool -n thinvol
# lvs -o lv_name,segtype,lv_size,data_percent,pool_lv vgdata
  LV       Type      LSize   Data%  Pool
  thinpool thin-pool 512.00m 0.00
  thinvol  thin      2.00g   0.00   thinpool
```

Thin snapshots need no size at all (`lvcreate -s -n thinsnap vgdata/thinvol`) and share blocks with their origin, which
makes many snapshots cheap. The risk moves to the pool: **if the pool fills up, every thin volume in it stops
accepting writes**. Watch `Data%` and `Meta%` of the pool, extend it with `lvextend -L +256M vgdata/thinpool`, and
consider automatic extension (`thin_pool_autoextend_threshold` in `/etc/lvm/lvm.conf`). Stratis on RHEL builds on
the same thin-provisioning technology.

### Snapshots are not backups

A snapshot lives in the same volume group, on the same disks, as the origin. A disk failure takes both. Use snapshots
for short-lived safety around changes and for consistent backups - then copy the data elsewhere. A common pattern
combines both lessons: snapshot, mount the snapshot read-only, `tar -czf` it to another server, unmount, remove the
snapshot - a consistent backup with only seconds of impact on the running service. The lab practises the snapshot and
rollback steps of this sequence on a small volume, so you see each command's output before you need it.

## Visualize

```flow
title: Safe change with a snapshot
steps:
  - { title: "Snapshot", text: "lvcreate -s -n NAME-pre -L SIZE VG/LV" }
  - { title: "Change", text: "upgrade, migrate, edit" }
  - { title: "Decide", text: "worked → lvremove the snapshot; failed → roll back" }
  - { title: "Roll back", text: "umount ; lvconvert --merge VG/NAME-pre ; mount" }
  - { title: "Verify", text: "data restored, snapshot gone, lvs" }
```

```layers
title: Thin provisioning
layers:
  - { title: "Thin volumes", text: "virtual sizes, may total more than the pool" }
  - { title: "Thin pool", text: "real capacity; watch Data% and Meta%" }
  - { title: "Volume group", text: "free extents to extend the pool" }
  - { title: "Physical volumes", text: "the disks" }
```

## Commands

| Task | Command |
|---|---|
| Snapshot | [[cmd:lvcreate]] `lvcreate -s -n lvapp-pre -L 256M vgdata/lvapp` |
| Usage | [[cmd:lvs]] `lvs -o lv_name,lv_attr,origin,data_percent vgdata` |
| Mount read-only (XFS) | [[cmd:mount]] `mount -o ro,nouuid /dev/vgdata/lvapp-pre /mnt/snap` |
| Roll back | [[cmd:lvconvert]] `lvconvert --merge vgdata/lvapp-pre` |
| Remove | `lvremove -y vgdata/lvapp-pre` |
| Thin pool | `lvcreate --type thin-pool -L 512M -n thinpool vgdata` |
| Thin volume | `lvcreate --type thin -V 2G --thinpool vgdata/thinpool -n thinvol` |
| Grow a pool or snapshot | [[cmd:lvextend]] `lvextend -L +256M vgdata/thinpool` |

## Annotated Output

```annotated
command: lvs -o lv_name,lv_attr,origin,data_percent vgdata
output: |
  LV         Attr       Origin Data%
  lvapp      owi-aos---
  lvapp-pre  swi-a-s---  lvapp  37.52
  lvapp-old  swi-I-s---  lvapp 100.00
notes:
  - { line: 2, text: "`o` = origin, `a` = active, `o` (6th) = open/mounted." }
  - { line: 3, text: "A healthy snapshot, 37.5 % of its copy-on-write space used. Extend it if a long change is still running." }
  - { line: 4, text: "`I` = invalid: it filled up (100 %) and can no longer be used or merged. Remove it." }
```

## Verify

- `lvs` shows the snapshot with `s` in `Attr`, the right origin and a `Data%` well below 100.
- After a merge: the snapshot is gone from `lvs`, and the data on the origin is the snapshot-time version.
- Thin: `lvs -o lv_name,segtype,data_percent,pool_lv` shows `thin-pool` and `thin` with the expected sizes.

## Common Mistakes

> [!MISTAKE]
> Leaving an old snapshot in place for weeks. It fills up, becomes invalid, and meanwhile slows every write to the
> origin. Snapshots are for the duration of a change.

- **Mounting an XFS snapshot without `nouuid`** while the origin is mounted: "Filesystem has duplicate UUID".
- **Under-sizing the snapshot** for a change that rewrites much of the volume.
- **Treating snapshots as backups** - same disks, same failure.
- **Over-provisioning a thin pool without monitoring** - a full pool stops writes on every thin volume.

## Why Did This Fail?

```diagnose
symptom: "lvconvert --merge vgdata/lvapp-pre reports: Delaying merge since origin is open. The data is unchanged."
steps:
  - { check: "Is the origin still mounted or in use?", run: "findmnt /srv/app; lvs -o lv_name,lv_attr vgdata", look_for: "the mount, and 'o' (open) in the 6th Attr position of lvapp" }
cause: "The merge cannot start while the origin is open; it is scheduled for the next activation."
fix: "Stop users of the volume, umount /srv/app (the merge then starts), wait for 100 %, and mount it again - or reboot if it is a system volume."
```

## Exam Focus

> [!EXAM]
> Not an EX200 objective. On the exam, LVM tasks are about creating, extending and removing PVs, VGs and LVs. Use
> this knowledge on real systems - and in the lab to practise rolling back safely.

## Lab

Take a snapshot, survive a broken "upgrade" by merging it back, keep a snapshot for auditors, and build a thin pool.

::lab[LVM-03]

## Quiz

::quiz

## Summary

- `lvcreate -s -L SIZE -n NAME VG/LV` creates a copy-on-write snapshot; size it for the expected changes.
- Mount XFS snapshots with `ro,nouuid`; roll back with `lvconvert --merge` (deferred while the origin is open).
- An invalid (100 %) snapshot is lost; remove snapshots when the change is done.
- Thin pools allocate on write; watch `Data%`/`Meta%` and extend before they fill.

## Cheat Sheet

```bash
lvcreate -s -n LV-pre -L 256M VG/LV ; lvs -o lv_name,lv_attr,origin,data_percent VG
mount -o ro,nouuid /dev/VG/LV-pre /mnt/snap ; umount /mnt/snap
umount /mnt/point ; lvconvert --merge VG/LV-pre ; mount /mnt/point
lvremove -y VG/LV-pre ; lvextend -L +128M VG/LV-pre
lvcreate --type thin-pool -L 512M -n thinpool VG ; lvcreate --type thin -V 2G --thinpool VG/thinpool -n thinvol
lvs -o lv_name,segtype,lv_size,data_percent,metadata_percent,pool_lv VG
```
