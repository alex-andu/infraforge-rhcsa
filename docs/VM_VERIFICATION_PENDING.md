# Real-VM verification list (RHEL 10)

Everything below was written without access to a RHEL 10 VM. Each item must be confirmed by running the commands on a lab VM; correct the lab or lesson if the result differs.

## COCKPIT-01
`cockpit` is available from the lab mirror (AppStream) or installed in the template; the SELinux type for port 9090 is `websm_port_t` (`semanage port -l | grep 9090`); the cockpit.socket unit name and the clearing behavior of `ListenStream=`; that `curl -k` output contains the word Cockpit.

## KMOD-01
the `dummy` and `pcspkr` modules exist in the template's kernel packages (otherwise `kernel-modules-extra` is needed, which must then be installed in the template); `modprobe -c` prints `blacklist pcspkr`; the dummy interfaces are named `dummy0` and `dummy1`; a NetworkManager unmanaged state does not change that.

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
