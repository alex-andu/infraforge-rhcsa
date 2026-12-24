---
id: nfs-autofs
title: NFS and autofs
summary: Mount NFS exports by hand and at boot, and on demand with autofs direct, indirect and wildcard maps - with the checks that prove the mount really happens.
order: 10
modules: [network-storage]
objectives: [FS-02, FS-03, STOR-05]
commands: [showmount, mount, umount, findmnt, df, systemctl, dnf, setsebool]
---

## Do it

### Client setup

| Task | Command |
|---|---|
| Client tools and automounter | `dnf install -y nfs-utils autofs` |
| What the server exports (NFSv3 query) | `showmount -e serverb.lab.example` |
| Browse an NFSv4-only server | `mount serverb.lab.example:/ /mnt; ls /mnt; umount /mnt` |

### Manual mount and /etc/fstab

| Task | Command |
|---|---|
| Mount now | `mkdir -p /mnt/projects; mount -t nfs serverb.lab.example:/exports/projects /mnt/projects` |
| With options | `mount -t nfs -o ro,vers=4.2 serverb.lab.example:/exports/docs /mnt/docs` |
| Unmount | `umount /mnt/projects` |
| At every boot | `echo 'serverb.lab.example:/exports/projects /mnt/projects nfs defaults,_netdev 0 0' >> /etc/fstab` |
| Apply and check fstab | `systemctl daemon-reload; findmnt --verify; mount -a` |

### autofs: indirect map (one parent directory, keys below it)

```bash
# master map: mount point, map file, options (the drop-in name must end in .autofs)
echo '/shares /etc/auto.shares --timeout=300' > /etc/auto.master.d/shares.autofs
# map: key  options  server:/export   ->  /shares/projects, /shares/docs
cat > /etc/auto.shares <<'EOF'
projects  -rw,sync  serverb.lab.example:/exports/projects
docs      -ro       serverb.lab.example:/exports/docs
EOF
systemctl enable --now autofs
systemctl reload autofs          # after any later map change
```

### autofs: wildcard map (home directories)

```bash
echo '/home/remote /etc/auto.remote' > /etc/auto.master.d/remote.autofs
echo '*  -rw,sync  serverb.lab.example:/exports/homes/&' > /etc/auto.remote
systemctl reload autofs          # /home/remote/alice -> serverb:/exports/homes/alice
```

### autofs: direct map (full paths as keys)

```bash
echo '/- /etc/auto.direct' > /etc/auto.master.d/direct.autofs
echo '/mnt/docs  -ro  serverb.lab.example:/exports/docs' > /etc/auto.direct
systemctl reload autofs
```

| Map | Master line | Map line | Result |
|---|---|---|---|
| Indirect | `/shares /etc/auto.shares` | `projects -rw srv:/exports/projects` | `/shares/projects` |
| Wildcard | `/home/remote /etc/auto.remote` | `* -rw srv:/exports/homes/&` | `/home/remote/<any key>` |
| Direct | `/- /etc/auto.direct` | `/mnt/docs -ro srv:/exports/docs` | `/mnt/docs` |

### SELinux for NFS content

| Task | Command |
|---|---|
| Home directories on NFS | `setsebool -P use_nfs_home_dirs on` |
| Apache serving files from NFS | `setsebool -P httpd_use_nfs on` |

## Verify

| Check | Command | Look for |
|---|---|---|
| Mounted, from where, which version | `findmnt -t nfs,nfs4; nfsstat -m` | source `serverb...:/exports/projects`, `vers=4.2` |
| Size from the server | `df -hT /mnt/projects` | type `nfs4` |
| fstab entry valid | `findmnt --verify; umount /mnt/projects; mount -a; findmnt /mnt/projects` | mounted again by `mount -a` |
| autofs running at boot | `systemctl is-active autofs; systemctl is-enabled autofs` | `active`, `enabled` |
| Maps as autofs reads them | `automount -m` | your keys and locations |
| On-demand mount happens | `ls /shares/projects; findmnt /shares/projects` | content listed; then an `nfs4` mount appears |
| Wildcard works (alice's home is under /home/remote) | `su - alice -c 'pwd; touch ~/t && echo rw-ok'` | `/home/remote/alice`, `rw-ok` |
| Errors | `journalctl -u autofs -b` | no `mount(nfs): ... failed` lines |

## Make it persistent

| Runtime only | Persistent |
|---|---|
| `mount -t nfs ...` | `nfs` line in `/etc/fstab` |
| autofs started but not enabled | `systemctl enable --now autofs` |
| - | `/etc/auto.master.d/*.autofs` and the map files |

- NFS lines in fstab are recognised as network mounts and wait for the network; `_netdev` makes it explicit.
- autofs mounts disappear after the idle timeout and come back on the next access: that is normal.

## Traps

- `ls /shares` is empty with an indirect map: keys appear only when accessed. `ls /shares/projects` (or `cd`) triggers the mount.
- A master-map drop-in not ending in `.autofs` is ignored. Check `ls /etc/auto.master.d/`.
- autofs started but not enabled: on-demand mounts stop after the reboot.
- Map changes without `systemctl reload autofs` are not seen.
- Map line order is `key options location`; options start with `-`. Direct maps use `/-` in the master map and absolute keys.
- The same path both in fstab and in an autofs map: they fight. Use one mechanism per path.
- Testing as root on a `root_squash` export: root is mapped to `nobody`. Test as the user who will use it.
- `showmount -e` failing does not mean NFS is broken: NFSv4-only servers may not answer it. Mount the export directly.
- Wrong export path (`/exports/project` vs `/exports/projects`): `mount.nfs: access denied` or `No such file or directory`.
- Never fix access by setting SELinux permissive: use the `use_nfs_home_dirs` / `httpd_use_nfs` booleans.

## Where to look

- Man pages: `nfs(5)` (mount options), `mount.nfs(8)`, `showmount(8)`, `nfsstat(8)`, `auto.master(5)`, `autofs(5)` (map format, `&` and `*`), `automount(8)`.
- Files: `/etc/fstab`, `/etc/auto.master`, `/etc/auto.master.d/`, `/etc/autofs.conf`, `/etc/nfs.conf`, `/etc/auto.misc` (commented examples).
- Glossary: [[nfs]], [[export]], [[autofs]], [[master-map]], [[indirect-map]], [[direct-map]], [[fstab]].
- Commands: [[cmd:showmount]], [[cmd:automount]], [[cmd:mount]], [[cmd:umount]], [[cmd:findmnt]], [[cmd:systemctl]], [[cmd:setsebool]].
- Lesson: [NFS client mounts and autofs](/learn/nfs-autofs).

::lab[NFS-02]

::lab[NFS-01]

::lab[AUTOFS-01]

::lab[AUTOFS-02]

::lab[NFS-03]
