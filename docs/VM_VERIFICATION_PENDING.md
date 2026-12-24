# Real-VM verification list (RHEL 10)

Everything below was written without access to a RHEL 10 VM. Each item must be confirmed by running the commands on a lab VM; correct the lab or lesson if the result differs.

## BOOT-05
the dracut shell prompt and the `rd.break` steps (as in TRB-04); that the relabel after `touch /.autorelabel` finishes and removes `/.autorelabel`; that `grubby --info=ALL` shows no `rd.break` afterwards.

## COCKPIT-01
`cockpit` is available from the lab mirror (AppStream) or installed in the template; the SELinux type for port 9090 is `websm_port_t` (`semanage port -l | grep 9090`); the cockpit.socket unit name and the clearing behavior of `ListenStream=`; that `curl -k` output contains the word Cockpit.

## INT-16
`systemctl status orders-gateway` shows `status=1/FAILURE` for the three layered failures; the exact `journalctl -o cat` text of each FATAL line; `runuser -u ordersgw -- cat` works for a `nologin` user; the `gateway-service-broken` component leaves the unit stopped and disabled.

## KMOD-01
the `dummy` and `pcspkr` modules exist in the template's kernel packages (otherwise `kernel-modules-extra` is needed, which must then be installed in the template); `modprobe -c` prints `blacklist pcspkr`; the dummy interfaces are named `dummy0` and `dummy1`; a NetworkManager unmanaged state does not change that.

## LVM-05 and the lvm lesson (RHEL 10.2)

| Item | Command or behavior | Expected result | Evidence to collect |
|---|---|---|---|
| LVM-05 | solution as written, then Check with reboot | full score, both passes | grading report |
| LVM-05 | `vgextend vgapp DISK2-partition-1` after `vgremove vgold` | accepted without `pvcreate` | command output, `pvs` |
| LVM-05 | submit with nothing done | every task fails | grading report |
| LVM-05 | `lvextend -L 1G` instead of `+1G` | only the size checks fail | grading report |
| lesson, `lvextend` page | `lvextend -r` on a mounted XFS volume | `lvs` and `df -h` both show the new size; exact message lines | full output |
| `lvreduce` page | `lvreduce -L` without `-r` on a volume with XFS | LVM refuses (newer versions) | full output, on a test volume only |
| lesson | LVM devices file | `pvcreate` adds the new disk | `lvmdevices` before and after |

## LOG-02
the wording of journald's startup line with the size limit (the last check greps for `200.0M`); the name of the rotated file (`app.log-YYYYMMDD` depends on `dateext`, a RHEL default in /etc/logrotate.conf); that `logrotate -f` works for a file without a SELinux label problem under /var/log/orders.

## POD-01
`podman` and the Quadlet generator are installed and active (`/etc/containers/systemd` is read); the lab network can reach registry.access.redhat.com (`requires: [internet]`); the image (UBI 10 httpd-24, listens on 8080 as a non-root user) exists in registry.access.redhat.com and serves `/var/www/html`; the unit starts at boot without `systemctl enable` because of the `[Install]` section; the published port and firewalld cooperate without extra rules for loopback tests.

## SCHED-02
`at` and `atd` are installed in the template (otherwise add them to docs/RHEL_TEMPLATE.md); the exact refusal message of `at` for a user missing from at.allow; that `at -c N` shows the command text in the output.

## STG-07
`parted resizepart` on a mounted partition works non-interactively with `-s` or after answering the prompt; `resize2fs` online growth is supported by the RHEL 10 kernel for ext4; the data-partition component's mount point seed file is `IMPORTANT.txt` (STG labs use that name already); `findmnt` shows `noexec,nosuid` after remount.

## SW-06
`createrepo_c` is in AppStream; `dnf download` does not need the `dnf-plugins-core` package to be installed separately; `dnf group list` includes a name containing `Server` (for example "Server" or "Minimal Install" only - adjust the second check if no group matches); `rpm -V chrony` prints nothing on a fresh install.

## TOOL-07
`file-content` creates `/srv/incident/auth.log` with the exact content; the grader reference for `suspect-logins.txt` (a `while read` loop) runs under the grader's shell; output ordering matches the GNU grep, sort and uniq on RHEL 10.

## TOOL-06
`rsync` is installed in the template (it is part of the base installation on RHEL; otherwise add it to docs/RHEL_TEMPLATE.md).

## WEB-01
`httpd` is installed in the template (docs/RHEL_TEMPLATE.md); Apache's default configuration on RHEL 10 still includes `conf.d/*.conf`; `semanage` is available (policycoreutils-python-utils).

## Loturile 1-5 (labs fără notă în fișier; lista din rezumatul de lucru)
- **PERM-05, permissions lesson**: pachetul `acl` este prezent în template; un ACL implicit ignoră umask; `setfacl`/`chmod` sunt refuzate pe fișiere imutabile (`chattr +i`); coloanele `lsattr`.
- **BOOT-03, BOOT-04, XT-BOOT-01..06**: calea `/run/systemd/shutdown/scheduled`; `grubby --remove-args` cere potrivire exactă a textului; calea `/boot/grub2/grub.cfg`; efectul mască ctrl-alt-del pe consolă.
- **SYS-04**: mesajul de eroare pentru dublu `ExecStart=` fără resetare.
- **INT-06/07/08**: `fallocate` pentru swapfile; `wipefs`.
- **INT-09/10/11**: liniile `login.defs` necomentate; formularea `chage -l`; `sudoers.d` cu `visudo -c`.
- **INT-12/13/14**: `sshd -T` cu linii `Port` repetate; prezența `semanage`; mutarea zonei la `firewall-cmd --reload`; `ipv4.never-default`/`connection.zone` în profile keyfile.

## Task sets SET-01 .. SET-40
None of the 40 task-set labs has run on a real VM. Suggested first runs: SET-26 (file systems), SET-29 (LVM), SET-34 (NetworkManager on dummy interfaces) and SET-38 (SELinux), because they exercise the new components in `content/components/sets.yaml`.

General items:
- **Disk and partition names.** The storage sets (SET-25..31, SET-40) address partitions as `<disk>N` (for example `/dev/sdb1`, `/dev/sdb10`); confirm this matches the template's disk naming (a virtio name such as `vdb1` follows the same rule, NVMe `p1` suffixes would not).
- **New components.** `raw-partitions`, `vg-lv`, `swap-on`, `nfs-mount`, `nm-dummy-profile`, `firewall-open`, `selinux-mislabel`, `selinux-fcontext-rule` and `selinux-port-rule` each have a `verify` probe; run one lab per component and check that setup completes and the probe passes.
- **Dummy interfaces.** SET-34, SET-35 and SET-40 create NetworkManager profiles of type `dummy` (`dummy1` ..): the same kernel module question as KMOD-01 (the `dummy` module may need `kernel-modules-extra` in the template), and that NetworkManager creates the interface on activation.
- **Checks used with unusual parameters.** `fstab` with a bind-mount or tmpfs source (SET-27) and an NFS source (SET-32), `swap` with a swap file (SET-28), `selinux_boolean` with `persistent: false` (SET-38), `sudo_privilege` with `all: false` (SET-40), `autofs_mount` for a direct map (SET-33) and `http` with a non-200 `status` (SET-39).

Per set (what the solution's note lists):
- **SET-01** `passwd -S` status letter (`LK` or `L`); `useradd -e` accepts an ISO date.
- **SET-02** whether `passwd --stdin` is still shipped; `passwd -S` status letters.
- **SET-03** the `sudo -l` wording used by the `evan`, `sam` and `karl` checks; `/usr/sbin/ip` versus `/usr/bin/ip`; `visudo -c` prints `parsed OK`.
- **SET-05** the `umask` check sees a value set in `~/.bashrc` for a login shell.
- **SET-09** the date check does not straddle midnight.
- **SET-10** `/etc/profile.d/*.sh` is read by `su -` login shells; the `chrony` documentation directory exists; `man -f` finds the `crontab` pages after `mandb`.
- **SET-15** the `RestartUSec` value format (`3s`); `systemctl show --value`.
- **SET-16** where `grub.cfg` lives (BIOS or UEFI) for the `timeout=7` check; `grubby --info=DEFAULT` and `grub2-editenv list` output formats.
- **SET-17** process names `ps` shows for the copied programs (15-character limit); `pgrep -f` finds the `sleep` commands.
- **SET-18** `tuned-adm list` / `active` wording; `timedatectl set-ntp true` with chronyd; `tuned-adm verify` for throughput-performance in a VM.
- **SET-19** default journald `Storage` and whether `/var/log/journal` exists; rotated file naming (`dateext`).
- **SET-20** `at` and `cronie` installed; `systemctl list-timers` column layout.
- **SET-21** content of `50-redhat.conf`; `ClientAliveCountMax` and `Banner` reported by `sshd -T`.
- **SET-22** `rsync` installed; wording of the `--stats` line.
- **SET-23** all named packages exist in the DVD mirror; wording of `dnf provides`, `info`, `repolist`; `dnf download`.
- **SET-24** option names and defaults in this dnf version (`priority`, `cost`, `includepkgs`, `excludepkgs`, `keepcache`); `dnf repolist` layout.
- **SET-25** how the `partition` check reads GPT names and type flags after `parted set N lvm on` / `swap on`; `parted print` layout.
- **SET-26** `mkfs.vfat` available (dosfstools); `tune2fs -l` field wording; partition device naming.
- **SET-27** the bind-mount and tmpfs fstab entries; `fstab-broken-entry` plus `fstab-line` on two mount points in one lab.
- **SET-28** `swapon --show=NAME,PRIO,TYPE,SIZE --raw` columns; `mkswap -U`; default priority without `-p`.
- **SET-29** exact VG sizes (8 MiB extents) against the ticket tolerances; `lvs -o lv_path`; `vgrename` with an fstab UUID mount after reboot.
- **SET-30** `lvreduce -r` on mounted ext4 without a manual unmount; `lvred` placed on the first partition so `vgreduce` needs no `pvmove`; `df -BM` after XFS growth; `fs_size` thresholds.
- **SET-31** same `lvreduce -r` question; `findmnt -no SOURCE` form `/dev/mapper/vgrep-lvrep`; `vgextend` on an unformatted partition.
- **SET-32** `vers=4.2` in `findmnt -no OPTIONS`; `showmount -e --no-headers`; exit status of `touch` on the read-only export; the `fstab-line` fault twice in one lab.
- **SET-33** autofs reload picks up a new drop-in; `--timeout=30` accepted as a master option; `vers=4.2` for automounts; direct map reporting.
- **SET-34** dummy devices (see above); a dummy link reports `UNKNOWN`; `ipv4.addresses ""` clears the list; routes and metrics on dummy interfaces cannot disturb the management default route.
- **SET-35** `hostnamectl status` prints `Chassis:` and `Location:`; `hostnamectl chassis` and `location` accepted; the template's `hosts:` line in nsswitch.conf.
- **SET-36** wording of `--info-service` and `--list-rich-rules`; default zone `public` holds the management interface; moving the default zone to `home` keeps SSH reachable for grading; `--new-service` after `--reload`.
- **SET-37** default types (`var_t` below `/srv`, `home_root_t`, `tmp_t`); `semanage login -l` has a `root` line; `ps -o label=` for the main sshd process.
- **SET-38** the named booleans and port types exist in the RHEL 10 policy; `semanage port -l -C` format for ranges; `selinux-port-missing` really makes httpd fail on 8090.
- **SET-39** the listed ports are `http_port_t` by default; `ServerTokens Prod` yields `Server: Apache`; TRACE returns 405 with `TraceEnable off`; an uncommented `DocumentRoot` in `httpd.conf`.
- **SET-40** the cron check pattern against how `crontab -e` stores `30 3 * * 1`; `throughput-performance` exists; the `archive` check accepts `etc/hosts`.

## Batch 8 (software)
| Item | Command | Expected | Evidence |
|---|---|---|---|
| SW-07 | `flatpak remote-modify --enable flathub` on a remote added with `--no-gpg-verify` | remote listed by `flatpak remotes` | output |
| SW-07 | `flatpak install -y flathub org.gnome.TextEditor` / `org.gnome.Calculator` | both IDs resolve | output |
| SW-07 | `flatpak remote-ls --system --updates` right after `flatpak update -y` | prints nothing | output |
| dnf lesson | `dnf history`, `dnf history info N` layout; NVRA of `chrony`, `tree` | as in the illustrative examples | output |
| rpm card | `rpm -V chrony` after appending a line to `/etc/chrony.conf` | `S.5....T.  c /etc/chrony.conf` | output |

## Depth batch 6: processes, services, scheduling, time

| Item | Command | Expected result | Evidence |
|---|---|---|---|
| PROC-02 | the whole guided lab as written | `renice` output wording; `nohup nice -n 15 ... &` leaves `NI 15`; all four tasks pass | grader report |
| `top` card | `top -b -n 1 \| head -12` | header lines and column names as shown on the card | the output |
| `jobs` card | `Ctrl+Z`, `bg %1`, `jobs -l` | messages as on the card | terminal output |
| TIME-02 | `chrony-misconfigured` fault: `timedatectl set-ntp false` stops and disables chronyd; `set-local-rtc 1` accepted | `NTP service: inactive`, `RTC in local TZ: yes`; fixed by the solution, also after reboot | `timedatectl` before and after |
| TIME-02 | `timedatectl show -p NTP --value`, `-p LocalRTC --value` | `yes` / `no` when fixed | the output |
| `timedatectl` card | `timedatectl set-time` with NTP on | "Automatic time synchronization is enabled" | the output |
| scheduling lesson | `crontab` for a user not in `cron.allow`; behaviour with neither allow nor deny file; default files shipped by RHEL 10 | refusal message; who is allowed | `su - USER -c 'crontab -l'` and `ls /etc/cron.*` |
## SEL-04 and the SELinux command pages (batch 4)
| Item | Command | Expected result | Evidence |
|---|---|---|---|
| Port 5000 type | `semanage port -l \| grep -w 5000` | not `http_port_t` (expected `commplex_main_port_t`), so the proxy is denied | output |
| Denial at the start | `ausearch -m AVC -ts recent -c httpd` after the faults | `name_bind` on 8090, later `name_connect` with `dest=5000` | audit lines |
| Proxy modules | `httpd -M \| grep proxy` | `proxy_module` and `proxy_http_module` loaded by `conf.modules.d/00-proxy.conf` | output |
| Boolean fix | `setsebool -P httpd_can_network_connect on`, then `curl /api/stock` | HTTP 200, body `42 items in stock` | curl output |
| Back end unit | `systemctl status inventory-api` | active, runs under an unconfined domain and reads `/opt/inventory-api` | status |
| AVC / `matchpathcon` wording | examples in `content/commands/security.yaml` | field order and `matchpathcon` output match the pages | output |
## INT-15 (and the users/permissions depth batch)
| Item | Command | Expected result | Evidence |
|---|---|---|---|
| Start state | `id dana`, `ls -ld /srv/teams/ops`, `getfacl /srv/teams/ops/oncall.txt`, `ls /etc/sudoers.d` | dana only in `docs`; directory `drwxr-s---`; entry `user:dana:rw-` with `#effective:r--`; file `ops.conf` | output of the four commands after Start |
| sudo drop-in with a dot | `sudo -l -U dana` before and after `mv ops.conf ops` | empty before, the `chronyd` rule after (wording of the header to be noted) | both outputs |
| Task failures | submit without changes | every task fails | grading report |
| Full solution | the commands in the lab solution, then reboot | pass score 100, also after reboot | report |
| Examples in `groupmod`, `groupdel`, `last`, `chage`, `setfacl`, `chattr` | run each example | output as in the command page; the wording of `groupdel` and `last` columns may differ | pasted output |
## Batch 2: partitions and mounts (STG-08 and the new command sheets)

| Element | Command | Expected result | Evidence |
|---|---|---|---|
| `fdisk`, `partprobe`, `xfs_repair` sheets | the three example sessions | outputs match the sheets (captured on Ubuntu with loop devices, wording may differ on RHEL 10.2) | the output of each |
| `gdisk` | `dnf provides */gdisk`; `rpm -q gdisk` | package available in the RHEL 10 repos; the sheet says it is not confirmed on a default install | both outputs |
| XFS minimum size | `mkfs.xfs` on a 250 MiB partition | refuses with `Filesystem must be larger than 300MB` (Ubuntu xfsprogs 6.x) | the message on RHEL 10.2 |
| STG-08 `fstab-label-mismatch` | the lab's setup and fault | `mount -a` prints `can't find LABEL=media`; `findmnt --verify` reports the source unreachable | both outputs |
| STG-08 | fix both lines, `mount -o remount /srv/media`, Check with reboot | pass, `noexec` listed by `findmnt /srv/media` | grading report |
| `tune2fs -L` on a mounted ext4 | `tune2fs -L archive DEV` then `blkid` | label changes, UUID the same | the output |
## Batch 5: networking, SSH, firewall

| Item | Command | Expected result | Evidence |
|---|---|---|---|
| SSH-02 / `ssh-key-refused` | `ssh -v`, `journalctl -u sshd -b` after the fault | `bad ownership or modes for directory /home/deploy` for mode 775 | the journal line |
| SSH-02 label | key login with `authorized_keys` as `user_tmp_t` | whether sshd is denied (AVC) or not; the graded label `ssh_home_t` is independent | `ausearch -m avc -ts recent` |
| SSH-02 | `cat` of `10-legacy.conf` with `PubkeyAuthentication no` | `sshd -T` shows `no`; the first value wins | `sshd -T` output |
| FW-03 | two `firewall-port-wrong-zone` faults (`work`, `dmz`) in one lab | both zones inactive; `firewall_port ... allowed: false` passes after cleanup | grading report |
| firewalld lesson | rich rule reject/drop versus accept ordering for one source | which rule wins | `firewall-cmd --list-rich-rules` plus a test |
| firewalld lesson | source-bound zone replaces the default zone for its clients | web site unreachable until `mgmt` allows http | `curl` before and after |
| networkmanager lesson | `+ipv4.routes` output shape and the unreachable-gateway error text | route with `proto static`; error on a gateway outside the host's networks | `ip route`, `nmcli connection up` |
| `dig` | `bind-utils` present in the template | `dig +short` works | `rpm -q bind-utils` |
| `resolvectl` | not added: availability and role on RHEL 10 are unconfirmed | decide whether a card is warranted | `rpm -q systemd-resolved` |


## Batch 10: NFS, autofs and combined scenarios

| Item | Command | Expected result | Evidence |
|---|---|---|---|
| AUTOFS-02 | `automount -m` with one indirect and one direct map | output shape as in the lesson (mount point, map, one line per key) | the output |
| AUTOFS-02 | `findmnt -n -o OPTIONS /data/archive` after access | contains `ro` | the output |
| AUTOFS-02 | idle timeout of autofs on RHEL 10 | 300 seconds | `mount` output, `timeout=` |
| showmount card | `showmount -e` against an NFSv4-only server | the error text in the card | the output |
| INT-17 | `RequiresMountsFor=` in `[Unit]` of a Quadlet file | present in the generated `site.service` | `systemctl cat site.service` |
| INT-17 | `:Z` on the root of a mounted XFS volume with data | content served, no AVC | `curl`, `ausearch -m avc` |
| INT-17 | image `ubi10/httpd-24` reachable from the lab network | image pulled | `podman pull` |
| INT-17 | `lvextend -r` with a running container | service stays active | `systemctl is-active` |
| INT-18 | vendor of the lab mirror packages | `Red Hat, Inc.` | `rpm -q --qf '%{VENDOR}\n' httpd` |
| INT-18 | dnf messages for a missing GPG key and for excludes | wording in the solution table | the output |
| INT-18 | `rpm -qc httpd` against the check's reference | identical list | grading report |
