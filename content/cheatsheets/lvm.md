---
id: lvm
title: LVM
summary: Physical volumes, volume groups and logical volumes - create, size by extents, extend online with the file system, add LVM swap, remove cleanly, and snapshots.
order: 9
modules: [lvm]
objectives: [STOR-02, STOR-03, STOR-04, STOR-06, FS-04, STOR-05]
commands: [pvcreate, pvs, vgcreate, vgs, vgdisplay, vgextend, lvcreate, lvs, lvextend, lvremove, lvconvert, xfs-growfs, mkfs, mkswap, swapon, df, findmnt]
---

## Do it

### Physical volumes

| Task | Command |
|---|---|
| Initialise disks or partitions | `pvcreate /dev/sdb /dev/sdc1` |
| List / details | `pvs; pvdisplay /dev/sdb` |
| Move data off a PV (before removing it) | `pvmove /dev/sdb` |
| Remove the PV label | `pvremove /dev/sdb` |

### Volume groups

| Task | Command |
|---|---|
| Create (default extent 4 MiB) | `vgcreate vgdata /dev/sdb /dev/sdc1` |
| Create with 16 MiB extents | `vgcreate -s 16M vgdata /dev/sdb` |
| Add a PV (more space) | `pvcreate /dev/sdd; vgextend vgdata /dev/sdd` |
| Take a PV out | `vgreduce vgdata /dev/sdd` |
| Size, free space, extent size | `vgs; vgdisplay vgdata \| grep -E 'PE Size\|Free  PE'` |
| Rename / remove | `vgrename vgdata vgapps; vgremove vgdata` |

### Logical volumes

| Task | Command |
|---|---|
| By size | `lvcreate -n lvapps -L 1G vgdata` |
| By number of extents | `lvcreate -n lvapps -l 60 vgdata` |
| All free space / half the VG | `lvcreate -n lvall -l 100%FREE vgdata; lvcreate -n lvhalf -l 50%VG vgdata` |
| File system and mount | `mkfs.xfs /dev/vgdata/lvapps; mkdir -p /apps; mount /dev/vgdata/lvapps /apps` |
| Persistent mount | `echo '/dev/vgdata/lvapps /apps xfs defaults 0 0' >> /etc/fstab` (or `UUID=` from `blkid`) |
| List / details | `lvs; lvs -o +devices; lvdisplay vgdata/lvapps` |
| Rename | `lvrename vgdata lvapps lvweb` |

Sizing by extents: "an LV of 60 extents of 16 MiB" = `vgcreate -s 16M` then `lvcreate -l 60` (960 MiB).

### Extend (online, no unmount)

| Task | Command |
|---|---|
| Grow LV and file system together | `lvextend -r -L +500M vgdata/lvapps` |
| Grow to an exact size | `lvextend -r -L 2G vgdata/lvapps` |
| Use all remaining free space | `lvextend -r -l +100%FREE vgdata/lvapps` |
| Forgot `-r`: grow XFS (by mount point) | `xfs_growfs /apps` |
| Forgot `-r`: grow ext4 | `resize2fs /dev/vgdata/lvlogs` |
| VG is full: add a disk first | `pvcreate /dev/sdd; vgextend vgdata /dev/sdd` |

### Swap on LVM

```bash
lvcreate -n lvswap -L 512M vgdata
mkswap /dev/vgdata/lvswap
echo '/dev/vgdata/lvswap none swap defaults 0 0' >> /etc/fstab
swapon -a; swapon --show
# Grow it later: swapoff, extend, re-create, swapon
swapoff /dev/vgdata/lvswap; lvextend -L +256M vgdata/lvswap; mkswap /dev/vgdata/lvswap; swapon -a
```

### Remove cleanly (reverse order)

```bash
umount /apps                      # 1. stop using it
vim /etc/fstab                    # 2. delete its line, then: systemctl daemon-reload
lvremove -y vgdata/lvapps         # 3. LV
vgremove vgdata                   # 4. VG (when empty)
pvremove /dev/sdb /dev/sdc1       # 5. PV labels
```

### Snapshots

| Task | Command |
|---|---|
| Snapshot of an LV | `lvcreate -s -n lvapps-snap -L 256M vgdata/lvapps` |
| Mount it read-only (XFS needs `nouuid`) | `mount -o ro,nouuid /dev/vgdata/lvapps-snap /mnt/snap` |
| How full the snapshot is | `lvs -o lv_name,origin,data_percent vgdata` |
| Roll back to it | `umount /apps; lvconvert --merge vgdata/lvapps-snap; mount /apps` |
| Drop it | `lvremove -y vgdata/lvapps-snap` |

## Verify

| Check | Command | Look for |
|---|---|---|
| PVs in the VG | `pvs` | each disk with `VG vgdata` |
| VG size and free space | `vgs vgdata` | `VSize`, `VFree` as planned |
| Extent size | `vgdisplay vgdata \| grep 'PE Size'` | `16.00 MiB` if asked |
| LV size in exact units | `lvs --units m vgdata` | the size the task asks for (extents round it) |
| File system really grew | `df -hT /apps` | new size, not only in `lvs` |
| Mounted from the right LV | `findmnt /apps` | `/dev/mapper/vgdata-lvapps xfs` |
| fstab safe | `findmnt --verify; mount -a` | no errors |
| LVM swap | `swapon --show; free -h` | `/dev/dm-N` with the LV size |

## Make it persistent

- PV, VG and LV metadata is written to the disks immediately; volume groups are activated automatically at boot.
- Mounts and swap need `/etc/fstab` lines (`/dev/vgdata/lvapps`, `/dev/mapper/vgdata-lvapps` or `UUID=` all work: LV names are stable).
- `lvextend -r` grows the file system in the same step; without it, only the block device grows.

## Traps

- `lvextend` without `-r`: `lvs` shows the new size, `df` the old one. Run `xfs_growfs /apps` or `resize2fs`.
- `-L` (size) vs `-l` (extents); `+500M` (add) vs `500M` (set). Read the task's wording twice.
- XFS cannot shrink. `lvreduce` on an XFS LV destroys it; ext4 only with `lvreduce -r` and unmounted.
- "Insufficient free extents": add a PV with `vgextend` before extending.
- Sizes like "between 450 and 550 MiB": extents round the size. Check with `lvs --units m`.
- Extent size can only be chosen when the VG is created (`vgcreate -s`).
- Removing an LV that is still in `/etc/fstab` makes the next boot fail. Delete the line first.
- `mkswap` writes a new UUID: an fstab line using `UUID=` must be updated; use `/dev/vgdata/lvswap` to avoid that.
- `/dev/mapper` doubles dashes in names (`vg-data`/`lv-1` -> `vg--data-lv--1`); `/dev/VG/LV` does not.
- `pvcreate` on the wrong disk or on a partition in use: check `lsblk -f` first.

## Where to look

- Man pages: `lvm(8)`, `pvcreate(8)`, `vgcreate(8)`, `lvcreate(8)` (EXAMPLES), `lvextend(8)`, `lvmthin(7)`, `xfs_growfs(8)`, `resize2fs(8)`.
- Files: `/etc/lvm/lvm.conf`, `/etc/lvm/backup/` (metadata backups), `/etc/fstab`.
- Glossary: [[lvm]], [[physical-volume]], [[volume-group]], [[logical-volume]], [[physical-extent]], [[swap]], [[fstab]].
- Commands: [[cmd:pvcreate]], [[cmd:vgcreate]], [[cmd:vgextend]], [[cmd:lvcreate]], [[cmd:lvextend]], [[cmd:lvs]], [[cmd:lvremove]], [[cmd:xfs-growfs]], [[cmd:lvconvert]].
- Lessons: [LVM - create, extend and add swap](/learn/lvm), [Snapshots and thin provisioning](/learn/lvm-snapshots).

::lab[LVM-01]

::lab[LVM-02]

::lab[LVM-04]

::lab[LVM-05]
