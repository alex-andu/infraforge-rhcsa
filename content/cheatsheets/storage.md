---
id: storage
title: Partitions, file systems, mounts and swap
summary: GPT partitions with parted, XFS, ext4 and VFAT, mounting by UUID or label in /etc/fstab, swap - and the fstab checks that keep the next boot safe.
order: 8
modules: [storage]
objectives: [STOR-01, STOR-05, STOR-06, FS-01]
commands: [lsblk, blkid, parted, mkfs, mount, umount, findmnt, df, mkswap, swapon, free, systemctl]
---

## Do it

### Look before you touch

| Task | Command |
|---|---|
| Disks, partitions, mount points | `lsblk` |
| With file system type, label, UUID | `lsblk -f` |
| UUIDs and labels | `blkid; blkid /dev/sdb1` |
| Partition table and free space | `parted /dev/sdb unit MiB print free` |
| Mounted file systems, with sizes | `df -hT; findmnt` |
| What `/etc/fstab` declares | `findmnt -s` |
| Swap in use | `swapon --show; free -h` |

### GPT partitions (parted writes immediately, there is no "save")

| Task | Command |
|---|---|
| New GPT label on an EMPTY disk (destroys the table) | `parted -s /dev/sdb mklabel gpt` |
| 1 GiB partition | `parted -s /dev/sdb mkpart data xfs 1MiB 1025MiB` |
| 512 MiB swap partition | `parted -s /dev/sdb mkpart swap1 linux-swap 1025MiB 1537MiB` |
| Partition for LVM | `parted -s /dev/sdb mkpart pvdata 1537MiB 2561MiB; parted -s /dev/sdb set 3 lvm on` |
| Partition for VFAT | `parted -s /dev/sdb mkpart xfer fat32 2561MiB 2817MiB` |
| Delete partition 3 | `parted -s /dev/sdb rm 3` |
| Let udev create the device nodes | `udevadm settle; lsblk /dev/sdb` |
| Interactive alternatives | `parted /dev/sdb`, `fdisk /dev/sdb` (`g` GPT, `n` new, `t` type, `p`, `w` write), `gdisk /dev/sdb` |

### File systems

| Task | Command |
|---|---|
| XFS with a label | `mkfs.xfs -L archive /dev/sdb1` |
| ext4 with a label | `mkfs.ext4 -L scratch /dev/sdc1` |
| VFAT with a label (upper case, max 11 chars) | `mkfs.vfat -n XFER /dev/sdb4` (package `dosfstools`) |
| Overwrite an old signature | `mkfs.xfs -f /dev/sdb1` (check `lsblk -f` first) |
| Change a label | `xfs_admin -L newlabel /dev/sdb1` (unmounted); `e2label /dev/sdc1 newlabel`; `fatlabel /dev/sdb4 NEWLBL` |

### Mount

| Task | Command |
|---|---|
| Mount point + mount now | `mkdir -p /archive; mount /dev/sdb1 /archive` |
| By UUID or label | `mount LABEL=archive /archive; mount LABEL=scratch /scratch` |
| Read-only / remount | `mount -o ro /dev/sdc1 /mnt; mount -o remount,rw /mnt` |
| Unmount | `umount /archive` |
| "target is busy": who uses it | `fuser -vm /archive; lsof +f -- /archive` |

### /etc/fstab (one line per file system)

```bash
blkid -s UUID -o value /dev/sdb1                     # copy the UUID, never type it
echo "UUID=$(blkid -s UUID -o value /dev/sdb1) /archive xfs defaults 0 0" >> /etc/fstab
echo 'LABEL=scratch /scratch ext4 defaults 0 0' >> /etc/fstab
echo "UUID=$(blkid -s UUID -o value /dev/sdb4) /xfer vfat defaults 0 0" >> /etc/fstab
echo "UUID=$(blkid -s UUID -o value /dev/sdb2) none swap defaults 0 0" >> /etc/fstab
mkdir -p /archive /scratch /xfer
systemctl daemon-reload
findmnt --verify && mount -a && swapon -a
```

| Field | Example | Notes |
|---|---|---|
| 1 device | `UUID=...` / `LABEL=...` | not `/dev/sdb1`: names can change between boots |
| 2 mount point | `/archive` | `none` for swap; the directory must exist |
| 3 type | `xfs`, `ext4`, `vfat`, `swap`, `nfs` | must match `lsblk -f` |
| 4 options | `defaults`, `ro`, `noexec`, `nofail` | `nofail` = do not stop the boot if missing |
| 5, 6 dump, fsck | `0 0` | XFS ignores fsck order; ext4 may use `0 2` |

### Swap

| Task | Command |
|---|---|
| Format a partition as swap | `mkswap /dev/sdb2` |
| Enable now / everything in fstab | `swapon /dev/sdb2; swapon -a` |
| Disable (before removing it) | `swapoff /dev/sdb2` |
| Priority | `swapon -p 10 /dev/sdb2`, in fstab `defaults,pri=10` |

## Verify

| Check | Command | Look for |
|---|---|---|
| Partition sizes and types | `lsblk /dev/sdb; parted /dev/sdb print` | sizes asked for, `gpt` table, flags |
| File system and label | `lsblk -f /dev/sdb; blkid /dev/sdb1` | `TYPE="xfs" LABEL="archive"` |
| fstab is valid | `findmnt --verify` | `0 parse errors, 0 errors` (warnings: read them) |
| fstab mounts work | `mount -a` | no output |
| Mounted where and from what | `findmnt /archive` | `SOURCE /dev/sdb1`, `FSTYPE xfs`, options |
| Size and type | `df -hT /archive` | the expected size and type |
| Swap active | `swapon --show; free -h` | the device with its size; `Swap:` total grew |
| The real proof | `systemctl reboot`, then all of the above | everything back without you |

## Make it persistent

| Runtime only | Persistent |
|---|---|
| `mount /dev/sdb1 /archive` | line in `/etc/fstab` |
| `swapon /dev/sdb2` | `swap` line in `/etc/fstab` |
| - | partitions and file systems (on disk as soon as created) |

- After editing `/etc/fstab`, run `systemctl daemon-reload`: systemd turns fstab into mount units and otherwise
  keeps the old version (`mount` warns about it).
- Mount by `UUID=` or `LABEL=` (what the objectives ask for); `/dev/sdX` names follow detection order.

## Traps

- A typo in `/etc/fstab` (UUID, type, missing directory) drops the next boot into emergency mode. `findmnt --verify` and `mount -a` before any reboot.
- `mklabel gpt` on a disk that has data wipes its partition table. `parted /dev/sdX print` first.
- The wrong disk: compare `lsblk` sizes and mount points before `mkfs`; never format a mounted device.
- `UUID=` copied from the disk, `PARTUUID=` or another partition. Use `blkid -s UUID -o value /dev/sdXN`.
- Type in fstab differs from the file system (`ext4` vs `xfs`): mount fails. Copy it from `lsblk -f`.
- Mount point directory not created: `mount -a` fails with "does not exist".
- Partitions overlapping or ending past the disk: give exact `MiB` boundaries starting at `1MiB`.
- XFS cannot be shrunk; plan sizes, or use ext4 when shrinking may be needed.
- A data disk that may be missing at boot without `nofail` blocks the boot. Add `nofail` only when the task allows it.
- `mkswap` on a partition gives it a new UUID: update fstab if you re-run it.

## Where to look

- Man pages: `parted(8)`, `fdisk(8)`, `mkfs.xfs(8)`, `mkfs.ext4(8)`, `mkfs.fat(8)`, `mount(8)` (options), `fstab(5)`, `findmnt(8)`, `mkswap(8)`, `swapon(8)`, `systemd.mount(5)`.
- Files: `/etc/fstab`, `/proc/partitions`, `/proc/swaps`, `/dev/disk/by-uuid/`, `/dev/disk/by-label/`.
- Glossary: [[block-device]], [[gpt]], [[partition]], [[filesystem-uuid]], [[filesystem-label]], [[xfs]], [[ext4]], [[vfat]], [[mount-point]], [[fstab]], [[swap]].
- Commands: [[cmd:lsblk]], [[cmd:blkid]], [[cmd:parted]], [[cmd:mkfs]], [[cmd:mount]], [[cmd:umount]], [[cmd:findmnt]], [[cmd:df]], [[cmd:mkswap]], [[cmd:swapon]], [[cmd:fdisk]], [[cmd:gdisk]], [[cmd:partprobe]], [[cmd:xfs-repair]].
- Lessons: [GPT partitions and file systems](/learn/partitions-filesystems), [Persistent mounts and swap](/learn/persistent-mounts-swap), [Boot recovery](/learn/boot-troubleshooting) (a broken fstab).

::lab[STG-01]

::lab[STG-05]

::lab[STG-06]

::lab[STG-08]

::lab[TRB-01]
