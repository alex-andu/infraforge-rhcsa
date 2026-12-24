---
id: lvm
title: Logical Volume Manager - create, extend and add swap
module: lvm
minutes: 70
level: intermediate
summary: Build physical volumes, volume groups and logical volumes, size them in extents or units, grow logical volumes and their file systems online, add capacity with new disks, and create swap on LVM.
objectives: [STOR-02, STOR-03, STOR-04, STOR-06, FS-04]
skills: [lvm, filesystems, swap]
commands: [pvcreate, pvs, vgcreate, vgs, vgdisplay, vgextend, lvcreate, lvs, lvextend, lvreduce, lvremove, xfs-growfs, df, mkfs, mkswap, swapon]
labs: [LVM-01, LVM-02, LVM-04, LVM-05]
terms: [lvm, physical-volume, volume-group, logical-volume, physical-extent, xfs, ext4, swap]
related: [partitions-filesystems, persistent-mounts-swap]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "lvm(8) manual page", url: "https://man7.org/linux/man-pages/man8/lvm.8.html" }
  - { title: "lvextend(8) manual page", url: "https://man7.org/linux/man-pages/man8/lvextend.8.html" }
---

## Introduction

Partitions are fixed: once a disk is carved up, growing one partition usually means moving others. **[[lvm|LVM]]** adds
a layer that removes that rigidity. Disks and partitions are pooled into a **volume group**, and **logical volumes** of
any size are carved from the pool. When a logical volume fills up, you extend it - even onto a new disk - while it
stays mounted, and grow its file system in the same command.

RHEL itself installs onto LVM (the `rhel` volume group with `root` and `swap`), and the objectives cover the whole
life cycle: create and remove physical volumes, assign them to volume groups, create and delete logical volumes, extend
them, and add swap. This lesson explains the three layers, the extent arithmetic that trips people up, and the
commands that get each job done non-destructively.

## Objectives

After this lesson you can:

- Create and remove physical volumes (EX200: *Create and remove physical volumes*).
- Create volume groups with a chosen extent size and extend them with new physical volumes (EX200: *Assign physical volumes to volume groups*).
- Create logical volumes sized in extents or units, and delete them (EX200: *Create and delete logical volumes*).
- Extend logical volumes and their file systems online (EX200: *Extend existing logical volumes*).
- Add a logical volume and swap to a system without disturbing existing data (EX200: *Add new partitions and logical volumes, and swap to a system non-destructively*).

## Theory

### Three layers

- A **[[physical-volume|physical volume]]** (PV) is a disk or partition initialised by `pvcreate`. LVM writes a label and metadata to it and divides the rest into extents.
- A **[[volume-group|volume group]]** (VG) pools one or more PVs. Its capacity is the sum of their extents. `vgcreate` creates it, `vgextend` adds PVs, `vgreduce` removes an unused PV.
- A **[[logical-volume|logical volume]]** (LV) is a block device allocated from the VG's free extents - possibly spread over several PVs. It appears as `/dev/VG/LV` and `/dev/mapper/VG-LV` and is used exactly like a partition: mkfs, mount, fstab, mkswap.

Short reporting commands show each layer: `pvs`, `vgs`, `lvs`. Their long forms (`pvdisplay`, `vgdisplay`,
`lvdisplay`) show details such as extent counts.

### How the command names work

You do not need to memorise a list of LVM commands. Every name is a **layer** followed by an **action**:

| | create | extend | list (short / long) | release space | remove |
|---|---|---|---|---|---|
| **pv** physical volume | `pvcreate` | - | `pvs` / `pvdisplay` | `pvmove` (empty a PV) | `pvremove` |
| **vg** volume group | `vgcreate` | `vgextend` | `vgs` / `vgdisplay` | `vgreduce` | `vgremove` |
| **lv** logical volume | `lvcreate` | `lvextend` | `lvs` / `lvdisplay` | `lvreduce` | `lvremove` |

The arguments follow a pattern too. The object you act on comes first, and what you add to it comes after:
`vgextend vgweb /dev/sdc` reads "extend *vgweb* with */dev/sdc*". A logical volume is always named together with its
group, as `vgweb/lvcontent`, because two groups may each contain a volume called `lvcontent`. The exception is
`lvcreate -n lvcontent ... vgweb`: the volume does not exist yet, so its name is given with `-n`.

If you forget an option during the exam, `lvcreate --help` lists them and `man lvcreate` has an EXAMPLES section.

### Extents and sizing

A VG allocates space in **[[physical-extent|physical extents]]** (PE), 4 MiB by default. `vgcreate -s 8M` chooses
another size at creation; every LV is a whole number of extents. This gives two ways to size an LV:

- `-L 512M` / `-L 2G` - a size with a unit, rounded up to whole extents.
- `-l 120` - a number of extents. With 8 MiB extents, `-l 120` is 960 MiB. `-l 100%FREE` uses all free space.

Requirements written in extents test whether you know the VG's PE size: check it with `vgdisplay VG | grep 'PE Size'`
or `vgs -o +vg_extent_size`. A tolerance of a few percent on sizes given in MiB is normal, because of rounding and
metadata.

### Creating storage

The usual sequence is: partition (optional - whole disks work too), `pvcreate`, `vgcreate`, `lvcreate`, `mkfs`,
mount point, fstab, mount. If you use partitions, the GPT type "Linux LVM" (`parted set N lvm on`) is good practice,
though LVM does not require it. `vgcreate` initialises devices that are not yet PVs automatically, but running
`pvcreate` explicitly makes each step visible and easy to verify.

On RHEL 9 and 10, LVM uses a **devices file** (`/etc/lvm/devices/system.devices`) that lists the devices LVM may use.
`pvcreate` and `vgcreate` add new devices to it automatically. A disk moved from another system with existing LVM
metadata is not visible until it is added with `lvmdevices --adddev` or `vgimportdevices` - worth knowing when a VG
seems to be missing.

### Extending a logical volume

There are three separate sizes, and each has its own command. Most LVM confusion comes from looking at the wrong one:

| Layer | Question it answers | Look with | Grow with |
|---|---|---|---|
| Volume group | How much space is left to hand out? | `vgs` (`VFree`) | `vgextend` |
| Logical volume | How large is the block device? | `lvs` (`LSize`) | `lvextend` |
| File system | How much can users store? | `df -h` (`Size`) | `xfs_growfs`, `resize2fs`, or `lvextend -r` |

Growing is two operations: the LV (more extents) and the file system on it (use the new space). `lvextend -r` does
both: it extends the LV and then calls the right tool - `xfs_growfs` for XFS, `resize2fs` for ext4 - while the file
system stays mounted.

- `lvextend -r -L 1800M VG/LV` - **to** an absolute size.
- `lvextend -r -L +500M VG/LV` - **by** an amount.
- `lvextend -r -l +100%FREE VG/LV` - by all free extents.

If you forget `-r`, `lvs` shows the new size and `df` the old one. Fix it by growing the file system afterwards:
`xfs_growfs MOUNTPOINT` or `resize2fs DEVICE`.

If the VG has too little free space, add capacity first: a new disk or partition → `pvcreate` → `vgextend VG PV` →
then `lvextend`. Nothing is unmounted at any point, which is what "non-destructively" means in practice.

XFS can only grow. ext4 can shrink, but only unmounted (`lvreduce -r` handles the order); shrinking is outside the
objectives and risky.

### Swap on LVM

A swap LV is created like any other LV and prepared with `mkswap`: `lvcreate -n lvswap -L 512M VG`, `mkswap
/dev/VG/lvswap`, fstab line `/dev/VG/lvswap none swap defaults 0 0`, `swapon -a`. LV paths are stable, so they are
fine in fstab; UUIDs work too.

### Removing LVM storage

Remove from the top down: stop using it (umount, swapoff), delete the fstab line, `lvremove VG/LV`, then if
required `vgremove VG` and `pvremove PV`. Leaving an fstab line for a removed LV breaks the next boot. Removing one PV
from a VG that still has LVs on it requires moving their extents away first (`pvmove`), which is beyond the objectives.

If the PV is unused (`pvs` shows `PFree` equal to `PSize`), `vgreduce VG PV` takes it out of the group. This is how a disk
from a retired project gets a second life: remove the old LV and VG, then `vgextend` another group with the same PV. There is
no need to run `pvremove` and `pvcreate` in between, because the label is still valid.

### Worked example: from requirement to proof

Requirement: *"Users report that `/srv/content` is almost full. Add 1200 MiB. The site must stay online."*

**1. Translate the words.** "Add" means *by*, so the size needs a `+`. "Stay online" means no `umount`. The mount point has to
be matched to a volume: `findmnt -no SOURCE /srv/content` prints `/dev/mapper/vgweb-lvcontent`, so the group is `vgweb` and the
volume `lvcontent`.

**2. Ask whether there is room.** `vgs vgweb` shows `VFree 420.00m`. That is less than 1200 MiB, so the group must grow first.

**3. Find new space.** `lsblk -f` shows `/dev/sdc` with no partitions, no file system and no mount point: a safe candidate.

**4. Work from the bottom layer up.**

```console
# pvcreate /dev/sdc
  Physical volume "/dev/sdc" successfully created.
# vgextend vgweb /dev/sdc
  Volume group "vgweb" successfully extended
# lvextend -r -L +1200M vgweb/lvcontent
  Size of logical volume vgweb/lvcontent changed from 600.00 MiB (150 extents) to <1.76 GiB (450 extents).
  Logical volume vgweb/lvcontent successfully resized.
```

**5. Prove it at every layer.** `lvs vgweb` shows the new volume size, `df -h /srv/content` the new file system size, and a file
that existed before still opens. Nothing changes in `/etc/fstab`: neither the device path nor the UUID depends on the size.

## Visualize

```layers
title: LVM stack
layers:
  - { title: "File systems / swap", text: "/apps (xfs), /logs (ext4), swap" }
  - { title: "Logical volumes", text: "/dev/vgdata/lvapps (120 PE), /dev/vgdata/lvlogs (512 MiB)" }
  - { title: "Volume group", text: "vgdata - PE size 8 MiB, ~10 GiB" }
  - { title: "Physical volumes", text: "/dev/sdb, /dev/sdc" }
  - { title: "Disks", text: "two 5 GiB disks" }
```

```flow
title: Growing a full LV without downtime
steps:
  - { title: "vgs", text: "VFree too small?" }
  - { title: "pvcreate /dev/sdc", text: "new disk becomes a PV" }
  - { title: "vgextend vgweb /dev/sdc", text: "pool grows" }
  - { title: "lvextend -r -L 1800M", text: "LV and XFS grow online" }
  - { title: "lvs + df -h", text: "both show the new size" }
```

## Commands

| Task | Command |
|---|---|
| Physical volumes | [[cmd:pvcreate]] `pvcreate /dev/sdb /dev/sdc`, [[cmd:pvs]] `pvs` |
| Volume group with 8 MiB PE | [[cmd:vgcreate]] `vgcreate -s 8M vgdata /dev/sdb /dev/sdc` |
| PE size and free extents | [[cmd:vgdisplay]] `vgdisplay vgdata`, [[cmd:vgs]] `vgs -o +vg_extent_size` |
| LV in extents / in MiB | [[cmd:lvcreate]] `lvcreate -n lvapps -l 120 vgdata`, `lvcreate -n lvlogs -L 512M vgdata` |
| Add a disk to a VG | [[cmd:vgextend]] `vgextend vgweb /dev/sdc` |
| Grow LV and file system | [[cmd:lvextend]] `lvextend -r -L 1800M vgweb/lvcontent` |
| Grow XFS afterwards | [[cmd:xfs-growfs]] `xfs_growfs /srv/content` |
| Swap LV | `lvcreate -n lvswap -L 512M vgweb; mkswap /dev/vgweb/lvswap` |
| Remove | [[cmd:lvremove]] `lvremove vgdata/lvold` |

```console
# pvcreate /dev/sdb /dev/sdc
  Physical volume "/dev/sdb" successfully created.
  Physical volume "/dev/sdc" successfully created.
# vgcreate -s 8M vgdata /dev/sdb /dev/sdc
  Volume group "vgdata" successfully created
# lvcreate -n lvapps -l 120 vgdata
  Logical volume "lvapps" created.
# lvcreate -n lvlogs -L 512M vgdata
  Logical volume "lvlogs" created.
# mkfs.xfs /dev/vgdata/lvapps >/dev/null; mkfs.ext4 -q /dev/vgdata/lvlogs
# mkdir -p /apps /logs
# echo '/dev/vgdata/lvapps /apps xfs defaults 0 0' >> /etc/fstab
# echo '/dev/vgdata/lvlogs /logs ext4 defaults 0 0' >> /etc/fstab
# findmnt --verify && systemctl daemon-reload && mount -a
Success, no errors or warnings detected
# lvs vgdata
  LV     VG     Attr       LSize
  lvapps vgdata -wi-ao---- 960.00m
  lvlogs vgdata -wi-ao---- 512.00m
```

## Annotated Output

```annotated
command: vgdisplay vgweb
output: |
    --- Volume group ---
    VG Name               vgweb
    Format                lvm2
    VG Access             read/write
    VG Status             resizable
    VG Size               5.99 GiB
    PE Size               4.00 MiB
    Total PE              1534
    Alloc PE / Size       450 / 1.76 GiB
    Free  PE / Size       1084 / 4.23 GiB
notes:
  - { line: 6, text: "Total capacity of all PVs in the VG (minus LVM metadata)." }
  - { line: 7, text: "The extent size chosen at vgcreate. `lvcreate -l N` allocates N of these." }
  - { line: 9, text: "Extents in use by LVs. 450 × 4 MiB = 1800 MiB - the grown lvcontent." }
  - { line: 10, text: "What is left for lvcreate/lvextend. `-l 100%FREE` would take all 1084 extents." }
```

```annotated
command: lvs -o +devices vgweb
output: |
  LV        VG    Attr       LSize   Pool Origin Data%  Meta%  Move Log Cpy%Sync Convert Devices
  lvcontent vgweb -wi-ao----  <1.76g                                                     /dev/sdb1(0)
  lvcontent vgweb -wi-ao----  <1.76g                                                     /dev/sdc(0)
notes:
  - { line: 1, text: "The empty columns from Pool to Convert belong to snapshots, thin pools and mirrors. For a plain volume they stay blank." }
  - { line: 2, text: "`w` writeable, `a` active, `o` open (mounted). The first part of the volume is on /dev/sdb1, starting at extent 0." }
  - { line: 3, text: "The same volume again: it continues on /dev/sdc. One LV on two disks is normal after vgextend; it also means both disks are now needed." }
```

## Verify

- `pvs`, `vgs`, `lvs` - every object exists with the expected size and VG membership.
- `vgdisplay VG | grep 'PE Size'` - the extent size, when one was required.
- `lvdisplay VG/LV | grep 'Current LE'` - the extent count, when an LV was specified in extents.
- `df -hT MOUNTPOINT` - the file system size matches the LV after an extension.
- Data written before the resize is still readable.
- `findmnt --verify`, `swapon --show`, and a reboot for persistence.

## Common Mistakes

> [!MISTAKE]
> `lvextend` without `-r`: the LV grows, the file system does not. Users still see a full disk.

- **`-l` versus `-L`:** `-l 512` is 512 extents (2 GiB with 4 MiB extents), not 512 MiB.
- **Wrong PE size:** forgetting `-s` at vgcreate when the task fixes the extent size.
- **`-L 500M` when the task says "add 500 MiB":** that sets the size to 500 MiB. Use `+500M`.
- **Unmounting to resize XFS.** Not necessary - and XFS cannot shrink.
- **Removing an LV but not its fstab line.**
- **Answering `y` to "Wipe it?"** on lvcreate without checking; it means the space held an old signature.

## Why Did This Fail?

```diagnose
symptom: "After lvextend, df still shows the old size of /srv/content."
steps:
  - { check: "LV size", run: "lvs vgweb/lvcontent", look_for: "the new size" }
  - { check: "File system size", run: "df -h /srv/content", look_for: "the old size" }
cause: "The LV was extended without -r, so the file system was not grown."
fix: "xfs_growfs /srv/content (XFS) or resize2fs /dev/vgweb/lvcontent (ext4)."
```

```diagnose
symptom: "lvextend fails: Insufficient free space: 350 extents needed, but only 105 available."
steps:
  - { check: "Free space in the VG", run: "vgs vgweb", look_for: "VFree" }
  - { check: "Unused disks or free partition space", run: "lsblk; parted /dev/sdb unit MiB print free", look_for: "an empty disk or a free gap" }
cause: "The volume group does not have enough free extents."
fix: "pvcreate the new disk (or a new partition), vgextend vgweb DEVICE, then lvextend -r again."
```

```diagnose
symptom: "vgreduce refuses to release a disk: Physical volume \"/dev/sdb1\" still in use."
steps:
  - { check: "Is part of the PV allocated?", run: "pvs /dev/sdb1", look_for: "PFree smaller than PSize" }
  - { check: "Which volume is on it?", run: "lvs -o +devices", look_for: "/dev/sdb1 in the Devices column" }
cause: "A logical volume still has extents on that disk."
fix: "If the volume is obsolete: umount, delete its fstab line, lvremove. If it is needed: leave the disk in place (or pvmove, beyond the objectives)."
```

When you see an error, first decide which layer is speaking:

| Message or symptom | Layer | First command |
|---|---|---|
| `Insufficient free space` | volume group is full | `vgs` |
| `New size given ... not larger than existing size` | a `+` is probably missing | `lvs` |
| `lvs` is right, `df` is old | file system was not grown | `df -hT` |
| *No space left on device* | file system is full | `df -h`, then `vgs` |
| Volume missing after a reboot | mount or fstab, rarely LVM | `lvs`, then `findmnt --verify` |

## Exam Focus

> [!EXAM]
> Read every LVM requirement for three numbers: the PE size, the LV size (and whether it is in extents or units), and
> the target mount point. Extend with `-r`. Verify with lvs **and** df, then reboot.

- `-l` extents, `-L` sizes; `+` means "by".
- New capacity: pvcreate → vgextend → lvextend -r.
- Swap LV: lvcreate, mkswap, fstab, swapon -a.

## Lab

Build LVM storage from two disks with custom extents, then grow a full volume group onto new space and add swap.

::lab[LVM-01]

::lab[LVM-02]

Then diagnose two volumes that somebody else changed:

::lab[LVM-04]

Finally, work from requirements only, as in the exam: retire an old volume and give its disk to a busy one.

::lab[LVM-05]

## Quiz

::quiz

## Summary

- PVs pool into VGs; LVs are carved from VGs and used like partitions.
- The PE size (default 4 MiB, `vgcreate -s`) is the allocation unit; `-l` counts extents, `-L` takes sizes.
- `lvextend -r` grows the LV and its file system online; `+` means relative.
- Add capacity with pvcreate + vgextend; nothing is unmounted.
- Swap on LVM works like any LV plus mkswap and a swap fstab line.
- Remove top-down: unmount/swapoff, fstab, lvremove, vgremove, pvremove.

## Cheat Sheet

```bash
pvcreate /dev/sdb /dev/sdc; pvs
vgcreate -s 8M vgdata /dev/sdb /dev/sdc; vgs; vgdisplay vgdata | grep 'PE Size'
lvcreate -n lvapps -l 120 vgdata          # extents
lvcreate -n lvlogs -L 512M vgdata         # size
lvcreate -n lvall -l 100%FREE vgdata      # all free space
mkfs.xfs /dev/vgdata/lvapps; mkfs.ext4 /dev/vgdata/lvlogs
echo '/dev/vgdata/lvapps /apps xfs defaults 0 0' >> /etc/fstab
pvcreate /dev/sdd; vgextend vgdata /dev/sdd
lvextend -r -L +500M vgdata/lvapps        # grow LV + fs online
xfs_growfs /apps; resize2fs /dev/vgdata/lvlogs   # if -r was forgotten
lvcreate -n lvswap -L 512M vgdata; mkswap /dev/vgdata/lvswap
echo '/dev/vgdata/lvswap none swap defaults 0 0' >> /etc/fstab; swapon -a
umount /apps; lvremove vgdata/lvapps; vgremove vgdata; pvremove /dev/sdb
```
