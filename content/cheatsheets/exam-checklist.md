---
id: exam-checklist
title: Exam verification checklist
summary: What to check before you call a task done, area by area, which changes are runtime only, and the final pass - one reboot, then every check again.
order: 14
modules: [exam-prep]
objectives: [RUN-01, RUN-02, DEPLOY-02, DEPLOY-03, STOR-05, NET-01, SEC-01, SEC-04, FS-03, DEPLOY-01, DEPLOY-04, RUN-08]
commands: [systemctl, findmnt, mount, firewall-cmd, getenforce, nmcli, ip, id, sudo, chage, lvs, swapon, crontab, chronyc, tuned-adm, journalctl, grubby, restorecon, semanage]
---

## How to use it

- After **each** task: run that area's checks below. A task is done when its check passes, not when the command returned.
- Every task is graded on the state **after a reboot**. Ask for each change: "who recreates this at boot?"
- Read the task's exact names, numbers, paths and sizes back from the system (`id`, `lvs`, `getent`), not from memory.

## Per area

### Users, groups, sudo

| Check | Command | Pass when |
|---|---|---|
| UID, groups | `id maria` | exact UID, primary group and every supplementary group |
| Shell, home, comment | `getent passwd maria` | the values asked for (`/sbin/nologin` if no login) |
| Password set / aging | `passwd -S maria; chage -l maria` | password usable; max/min/warn/expiry as asked |
| sudo | `visudo -c; sudo -l -U maria` | `parsed OK`; the rule appears |
| Test as the user | `su - maria -c 'id; sudo -n true'` | new groups present; sudo works as specified |

### Permissions and umask

| Check | Command | Pass when |
|---|---|---|
| Mode, owner, special bits | `stat -c '%a %U:%G %n' /srv/finance` | e.g. `2770 root:finance` |
| Access as the user | `su - dave -c 'touch /srv/finance/x && echo ok'` | allowed or denied exactly as required |
| umask | `su - alice -c umask` | the value, in a fresh login |

### Services

| Check | Command | Pass when |
|---|---|---|
| Running and enabled | `systemctl is-active httpd; systemctl is-enabled httpd` | `active` + `enabled` |
| Nothing failed | `systemctl --failed` | `0 loaded units listed` |
| Listening | `ss -tlnp` | the service on the expected port and address |
| Not masked or disabled by mistake | `systemctl is-enabled sshd chronyd firewalld` | `enabled` for each |

### Network and SSH

| Check | Command | Pass when |
|---|---|---|
| Profile stored | `nmcli -f ipv4.method,ipv4.addresses,ipv4.gateway,ipv4.dns,ipv6.addresses,connection.autoconnect con show NAME` | `manual`, values as asked, autoconnect `yes` |
| Applied | `ip -br addr; ip route` | the same addresses; default route |
| Names | `hostnamectl; getent hosts files` | FQDN; resolution works |
| SSH keys | `ssh -o BatchMode=yes maria@serverb true && echo ok` | `ok` without a password |
| sshd settings | `sshd -T \| grep -iE 'permitrootlogin\|passwordauthentication'` | the values asked for |

### Firewall

| Check | Command | Pass when |
|---|---|---|
| On | `systemctl is-active firewalld; systemctl is-enabled firewalld` | `active`, `enabled` |
| Runtime = permanent | `firewall-cmd --list-all; firewall-cmd --permanent --list-all` | same services/ports in both |
| From outside | `curl -I http://servera.lab.example:8080/` from another host | answers |

### SELinux

| Check | Command | Pass when |
|---|---|---|
| Mode | `getenforce; grep ^SELINUX= /etc/selinux/config` | `Enforcing`, `SELINUX=enforcing` |
| Labels | `restorecon -Rnv /srv/web` | no output |
| Local rules | `semanage fcontext -l -C; semanage port -l -C; semanage boolean -l -C` | your rules, ports and booleans |
| No denials | `ausearch -m AVC -ts recent` | `<no matches>` after testing the service |

### Storage

| Check | Command | Pass when |
|---|---|---|
| Layout | `lsblk -f` | partitions, file systems, labels as asked |
| Mounted by UUID or label | `grep -vE '^#' /etc/fstab` | `UUID=` / `LABEL=` for new entries, not `/dev/sdX` |
| fstab | `findmnt --verify; mount -a` | no errors, no output |
| Mounted | `findmnt /archive; df -hT /archive` | right source, type and size |
| Swap | `swapon --show; free -h` | the new swap with its size |

### LVM

| Check | Command | Pass when |
|---|---|---|
| PVs and VG | `pvs; vgs; vgdisplay vgdata \| grep 'PE Size'` | the disks, the VG name, the extent size asked for |
| LV size | `lvs --units m` | within the required range |
| File system grew too | `df -hT /apps` | fs size = LV size |
| Mounted from the LV | `findmnt /apps` | `/dev/mapper/vgdata-lvapps` |

### NFS and autofs

| Check | Command | Pass when |
|---|---|---|
| fstab NFS mount | `umount /mnt/projects; mount -a; findmnt /mnt/projects` | mounted again as `nfs4` |
| autofs service | `systemctl is-enabled autofs; systemctl is-active autofs` | `enabled`, `active` |
| On-demand mount | `ls /shares/projects; findmnt /shares/projects` | content listed, mount present |
| As the user | `su - alice -c 'touch ~/t && echo ok'` | `ok` (rw if asked) |

### Scheduling

| Check | Command | Pass when |
|---|---|---|
| cron | `crontab -u maria -l; cat /etc/cron.d/*` | the exact time fields, user and command |
| at | `atq; systemctl is-enabled atd` | the job is queued; `enabled` |
| Timer | `systemctl is-enabled backup-etc.timer; systemctl list-timers` | `enabled`; next run in the future |

### Boot target and boot loader

| Check | Command | Pass when |
|---|---|---|
| Default target | `systemctl get-default` | the target asked for |
| Kernel args stored | `grubby --info=DEFAULT \| grep args` | the argument present |
| Kernel args active | `cat /proc/cmdline` (after the reboot) | the argument present |
| Root password | console login as root | works with the password the task gave |

### Time and tuning

| Check | Command | Pass when |
|---|---|---|
| Time source | `chronyc sources; grep -E '^(server\|pool)' /etc/chrony.conf` | `^*` on the server asked for |
| Sync and zone | `timedatectl` | `synchronized: yes`, `NTP service: active`, the time zone |
| Tuning | `tuned-adm active; systemctl is-enabled tuned` | the profile; `enabled` |

### Journal

| Check | Command | Pass when |
|---|---|---|
| Persistent storage | `ls -d /var/log/journal` | the directory exists (or `Storage=persistent` set) |
| Survived the reboot | `journalctl --list-boots` | 2 or more boots |

### Scripts and software

| Check | Command | Pass when |
|---|---|---|
| Script | `ls -l /usr/local/bin/NAME; bash -n /usr/local/bin/NAME` | executable; no syntax error |
| Behaviour | run it with good args, no args, bad args; `echo $?` | output, stderr and exit codes as specified |
| Repos | `dnf repolist` | the repositories asked for, enabled |
| Packages | `rpm -q PKG; flatpak list --app` | installed (system or user as asked) |

## Runtime vs permanent

| Runtime only (lost at reboot) | Make it permanent with |
|---|---|
| `systemctl start` | `systemctl enable --now` |
| `systemctl isolate` | `systemctl set-default` |
| `ip addr add`, `hostname NAME` | `nmcli con mod` + `nmcli con up`; `hostnamectl set-hostname` |
| `firewall-cmd --add-...` | `--permanent` + `--reload` (or `--runtime-to-permanent`) |
| `setenforce`, `setsebool BOOL on` | `/etc/selinux/config`; `setsebool -P` |
| `chcon` | `semanage fcontext -a` + `restorecon -Rv` |
| `mount`, `swapon` | `/etc/fstab` (+ `systemctl daemon-reload`) |
| `umask 027` at the prompt | `~/.bashrc` or `/etc/profile.d/*.sh` |
| `renice`, `kill` | nothing to persist (or `Nice=` in a unit drop-in) |
| `tuned-adm profile` with tuned disabled | `systemctl enable tuned` |
| journal in `/run/log/journal` | `/var/log/journal` or `Storage=persistent` |
| GRUB `e` edit | `grubby --update-kernel=ALL --args=...` |

## Final pass

```bash
# 1. Before rebooting: the things that can stop the boot
findmnt --verify && mount -a && swapon -a
systemctl daemon-reload
visudo -c
# 2. Reboot once, on purpose, with time left to fix what breaks
systemctl reboot
# 3. After the reboot: everything again
systemctl --failed
systemctl get-default
findmnt --verify; df -hT; swapon --show
getenforce
firewall-cmd --list-all
nmcli con show --active; ip -br addr
chronyc sources; tuned-adm active
journalctl -p err -b --no-pager | tail -20
# 4. Then each task's own check from the tables above
```

> [!EXAM]
> Leave 15-20 minutes for this pass. A machine that does not boot loses every task on it; a service you never
> enabled loses its task silently. If you reset the root password with `rd.break`, wait for the relabel to finish.

## Traps

- Testing as root: root bypasses permissions and sudo rules. Test as the user named in the task.
- Testing on the server itself: firewall rules apply to other hosts. Use the second machine.
- A rule tested in runtime and never made permanent - the commonest lost point after a reboot.
- `/etc/fstab` edited without `findmnt --verify` + `mount -a`: the reboot ends in emergency mode.
- `setenforce 0` left over from a test, or firewalld stopped "for a minute": the final state fails.
- Not rebooting at all because "it works": the grader reboots for you.
- Typos in names (`opertors`), sizes in GB instead of GiB/MiB, the wrong UID: read the values back with `getent`, `lvs --units m`.

## Where to look

- Lessons: [Exam strategy and the final verification pass](/learn/exam-strategy), and every sheet before this one for the
  area's details: [Essential CLI](/cheatsheets/essential-cli) ... [Boot, recovery and logs](/cheatsheets/boot-logs).
- Offline help on the exam machine: `man -k KEYWORD`, `man 5 fstab`, `/usr/share/doc/`, `COMMAND --help`.
- Commands: [[cmd:systemctl]], [[cmd:findmnt]], [[cmd:firewall-cmd]], [[cmd:getenforce]], [[cmd:journalctl]], [[cmd:grubby]].
- Glossary: [[runtime-config]], [[enabled-unit]], [[default-target]], [[fstab]], [[persistent-journal]], [[enforcing-mode]].

::lab[EXAM-01]

::lab[INT-01]

::lab[EXAM-02]
