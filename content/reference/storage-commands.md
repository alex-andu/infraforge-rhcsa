---
id: storage-commands
title: Storage commands
summary: Lookup tables for disks, partitions, file systems, swap and LVM - how devices are named, how to inspect them, and the order of operations to create, grow and remove each layer.
order: 70
group: commands
---

Storage is built in layers: disk, partition, (LVM physical volume, volume group, logical volume), file system or
swap, mount. Every layer has its own inspect, create, grow and remove commands, and the **order** matters: you
build bottom-up and tear down top-down. Worked procedures are in the [storage](/cheatsheets/storage) and
[LVM](/cheatsheets/lvm) cheat sheets.

```layers
title: The storage stack, top to bottom
layers:
  - { title: "Mount", text: "/etc/fstab line or autofs; findmnt" }
  - { title: "File system or swap", text: "mkfs.xfs, mkfs.ext4, mkfs.vfat, mkswap; blkid" }
  - { title: "Logical volume (optional)", text: "lvcreate, lvextend; lvs" }
  - { title: "Volume group (optional)", text: "vgcreate, vgextend; vgs" }
  - { title: "Physical volume (optional)", text: "pvcreate; pvs" }
  - { title: "Partition", text: "parted, fdisk, gdisk; lsblk" }
  - { title: "Disk", text: "/dev/vdb, /dev/sdb, /dev/nvme0n1" }
```

## Device names

| Name | What it is |
|---|---|
| `/dev/sda`, `/dev/sdb` ... | SCSI, SATA, USB or virtio-scsi disks; partitions `/dev/sdb1`, `/dev/sdb2` |
| `/dev/vda`, `/dev/vdb` ... | virtio-blk disks in virtual machines; partitions `/dev/vdb1` |
| `/dev/nvme0n1` | NVMe controller 0, namespace 1; partitions add `p`: `/dev/nvme0n1p1` |
| `/dev/sr0` | Optical drive (or a virtual DVD/ISO) |
| `/dev/dm-0`, `/dev/dm-1` ... | Device-mapper devices (LVM, LUKS): the kernel names, not stable |
| `/dev/mapper/VG-LV` | The device-mapper name of an LV, e.g. `/dev/mapper/vgdata-lvweb` |
| `/dev/VG/LV` | Symlink to the same LV, e.g. `/dev/vgdata/lvweb` |
| `/dev/disk/by-uuid/UUID` | Symlink per file system UUID (what `UUID=` in fstab resolves to) |
| `/dev/disk/by-label/LABEL` | Symlink per file system label |
| `/dev/disk/by-partuuid/`, `by-id/`, `by-path/` | Partition UUID, hardware ID, bus path |

> [!WARNING]
> `/dev/sdX` and `/dev/vdX` letters can change between boots when disks are added or removed. In `/etc/fstab` use
> `UUID=` (or `LABEL=`, or the stable LVM path `/dev/vgdata/lvweb`), never `/dev/vdb1`.

> [!TIP]
> In `/dev/mapper` names, a dash inside a VG or LV name is doubled: VG `data-vg` with LV `web` becomes
> `/dev/mapper/data--vg-web`. The `/dev/data-vg/web` path avoids the confusion.

## Inspect

| Question | Command |
|---|---|
| Disks, partitions, LVs as a tree, with sizes | `lsblk` |
| ... with file system type, label, UUID, mount point | `lsblk -f` |
| ... with partition table type and partition type | `lsblk -o NAME,SIZE,TYPE,PTTYPE,PARTTYPENAME,FSTYPE,MOUNTPOINTS` |
| UUID and type of one device | `blkid /dev/vdb1` |
| Partition table, free space | `parted /dev/vdb unit MiB print free` |
| What is mounted where, with options | `findmnt`, `findmnt /data`, `findmnt -t xfs` |
| Check `/etc/fstab` without rebooting | `findmnt --verify` |
| Free space per file system | `df -hT` |
| Space used by a directory tree | `du -sh /var/log`, `du -h --max-depth=1 /var` |
| Active swap | `swapon --show`, `free -h` |
| Physical volumes, volume groups, logical volumes | `pvs`, `vgs`, `lvs` |
| Free extents and extent size of a VG | `vgdisplay vgdata` (`PE Size`, `Free PE / Size`) |
| Which PVs an LV uses | `lvs -o +devices` |
| XFS details (block size, ...) | `xfs_info /data` |
| ext4 details | `tune2fs -l /dev/vdb2` |

## Create (bottom-up)

| Step | Plain partition | With LVM |
|---|---|---|
| 1. Partition table (new disk only) | `parted /dev/vdb mklabel gpt` | same |
| 2. Partition | `parted /dev/vdb mkpart data xfs 1MiB 1GiB` | `parted /dev/vdb mkpart lvm 1GiB 3GiB` then `parted /dev/vdb set 2 lvm on` |
| 3. Kernel sees it | `udevadm settle` (or `partprobe /dev/vdb`), `lsblk /dev/vdb` | same |
| 4. LVM layers | - | `pvcreate /dev/vdb2; vgcreate vgdata /dev/vdb2; lvcreate -n lvweb -L 500M vgdata` |
| 5. File system | `mkfs.xfs /dev/vdb1` | `mkfs.xfs /dev/vgdata/lvweb` |
| 6. Mount point | `mkdir -p /data` | `mkdir -p /srv/web` |
| 7. fstab line | `UUID=... /data xfs defaults 0 0` (UUID from `blkid`) | `/dev/vgdata/lvweb /srv/web xfs defaults 0 0` |
| 8. Mount and verify | `systemctl daemon-reload; findmnt --verify; mount -a; findmnt /data` | same with `/srv/web` |

| Other creates | Command |
|---|---|
| ext4 / VFAT file system | `mkfs.ext4 /dev/vdb3`, `mkfs.vfat /dev/vdb4` |
| With a label | `mkfs.xfs -L webdata /dev/vdb1`, `mkfs.ext4 -L archive /dev/vdb3` |
| Label an existing file system | `xfs_admin -L webdata /dev/vdb1` (unmounted), `e2label /dev/vdb3 archive` |
| LV size in extents / percent of free space | `lvcreate -n lvlogs -l 50 vgdata`, `lvcreate -n lvlogs -l 100%FREE vgdata` |
| VG with a given extent size | `vgcreate -s 16M vgdata /dev/vdb2` |
| Swap partition | `parted /dev/vdb mkpart swap linux-swap 3GiB 3584MiB; mkswap /dev/vdb3` |
| Swap on an LV | `lvcreate -n lvswap -L 512M vgdata; mkswap /dev/vgdata/lvswap` |
| Swap fstab line, activate | `UUID=... none swap defaults 0 0`, then `swapon -a; swapon --show` |
| Snapshot of an LV | `lvcreate -s -n lvweb-snap -L 200M /dev/vgdata/lvweb` |

> [!NOTE]
> `-L` takes a size (`500M`, `2G`), `-l` takes extents or a percentage (`50`, `100%FREE`, `50%VG`). An exam task
> that says "40 extents" means `-l 40`; check the result in extents with `lvs -o +seg_size_pe`, or
> `lvdisplay vgdata/lvlogs` (`Current LE`).

## Grow

| Layer | Command | Notes |
|---|---|---|
| Volume group | `vgextend vgdata /dev/vdc1` | `pvcreate` the new partition first (vgextend does it implicitly too) |
| LV + file system together | `lvextend -r -L +1G /dev/vgdata/lvweb` | `-r` runs the right resize tool for XFS or ext4 |
| LV to an absolute size | `lvextend -r -L 2G /dev/vgdata/lvweb` | `+` adds, no `+` sets the total |
| LV into all free space | `lvextend -r -l +100%FREE /dev/vgdata/lvweb` | |
| XFS after a plain `lvextend` | `xfs_growfs /srv/web` | takes the **mount point**, must be mounted |
| ext4 after a plain `lvextend` | `resize2fs /dev/vgdata/lvweb` | works mounted or unmounted |
| Swap on an LV | `swapoff /dev/vgdata/lvswap; lvextend -L +256M /dev/vgdata/lvswap; mkswap /dev/vgdata/lvswap; swapon -a` | `mkswap` writes a new UUID: update fstab if it uses `UUID=` |

> [!WARNING]
> **XFS cannot shrink.** `lvreduce` on an XFS volume destroys data. Only ext4 can shrink (unmounted, with
> `lvreduce -r -L SIZE`). Verify a grow with `df -hT /srv/web`, not only with `lvs`: an LV that grew under a file
> system that did not is the most common "it didn't work".

## Remove (top-down)

| Step | Command |
|---|---|
| 1. Stop using it | `umount /srv/web` (or `swapoff /dev/vgdata/lvswap`); `findmnt /srv/web` must be empty |
| 2. Remove the fstab line | edit `/etc/fstab`, then `systemctl daemon-reload; findmnt --verify` |
| 3. Logical volume | `lvremove /dev/vgdata/lvweb` |
| 4. Volume group | `vgremove vgdata` (or take one PV out: `pvmove /dev/vdb2; vgreduce vgdata /dev/vdb2`) |
| 5. Physical volume | `pvremove /dev/vdb2` |
| 6. Partition | `parted /dev/vdb rm 2` |
| 7. Leftover signatures | `wipefs -a /dev/vdb2` before removing, or `wipefs /dev/vdb` to list |

> [!MISTAKE]
> Removing a device but leaving its line in `/etc/fstab`. The next boot waits for the device and drops into
> emergency mode. `findmnt --verify` catches it before you reboot.

Commands: [[cmd:lsblk]], [[cmd:blkid]], [[cmd:parted]], [[cmd:mkfs]], [[cmd:findmnt]], [[cmd:mount]],
[[cmd:swapon]], [[cmd:pvcreate]], [[cmd:vgcreate]], [[cmd:lvcreate]], [[cmd:lvextend]], [[cmd:xfs-growfs]].
Lessons: [Partitions and file systems](/learn/partitions-filesystems), [Persistent mounts and swap](/learn/persistent-mounts-swap),
[LVM](/learn/lvm), [LVM snapshots](/learn/lvm-snapshots).

::lab[STG-06]

::lab[LVM-02]

::lab[TRB-01]
