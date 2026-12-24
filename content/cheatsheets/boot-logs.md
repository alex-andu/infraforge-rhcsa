---
id: boot-logs
title: Boot, recovery and logs
summary: Boot targets, one-time boots into rescue or emergency mode, root password recovery with rd.break, repairing a broken fstab, kernel arguments with grubby, and reading and preserving the journal.
order: 13
modules: [troubleshooting]
objectives: [RUN-01, RUN-02, RUN-03, RUN-07, RUN-08, DEPLOY-03, DEPLOY-06, STOR-05]
commands: [systemctl, journalctl, grubby, grub2-mkconfig, uname, findmnt, mount, blkid, logger, systemd-analyze, tail]
---

## Do it

### Reboot, shut down, targets

| Task | Command |
|---|---|
| Reboot / power off cleanly | `systemctl reboot; systemctl poweroff` |
| Reboot in 10 minutes / cancel | `shutdown -r +10 "maintenance"; shutdown -c` |
| Default target | `systemctl get-default` |
| Boot to text mode / graphical every time | `systemctl set-default multi-user.target; systemctl set-default graphical.target` |
| Switch the running system now | `systemctl isolate multi-user.target` |
| Rescue mode now (console only) | `systemctl isolate rescue.target` |

### One-time boot into another target (GRUB menu)

```flow
title: Edit one boot entry, once
steps:
  - { title: "Reboot, stop the menu", text: "press an arrow key when the GRUB menu appears" }
  - { title: "Press e", text: "on the entry to boot" }
  - { title: "Go to the linux line", text: "End of the line that starts with linux" }
  - { title: "Append the argument", text: "systemd.unit=rescue.target, systemd.unit=emergency.target or rd.break" }
  - { title: "Ctrl+X", text: "boots with the change, this time only" }
```

| Target | What you get | Use it for |
|---|---|---|
| `rescue.target` | root password, local file systems mounted, no network, single user | most repairs |
| `emergency.target` | root password, only `/` mounted **read-only** | broken `/etc/fstab`, failing mounts |
| `rd.break` | shell inside the initramfs, real root at `/sysroot` read-only, no password | lost root password |

### Reset a lost root password (rd.break)

```console
switch_root:/# mount -o remount,rw /sysroot
switch_root:/# chroot /sysroot
sh-5.2# passwd root
sh-5.2# touch /.autorelabel
sh-5.2# exit
switch_root:/# exit
```

The first boot afterwards relabels the file system and reboots once: let it finish. If `rd.break` does not stop
where expected on your RHEL 10 minor release, the alternative is `init=/bin/bash` on the `linux` line, then
`mount -o remount,rw /`, `passwd`, `touch /.autorelabel`, `exec /sbin/init`. Rehearse both on the lab console.

### Repair a broken /etc/fstab (emergency mode)

```bash
mount -o remount,rw /           # / is read-only in emergency mode
vi /etc/fstab                   # fix or comment the bad line (blkid shows the real UUIDs)
systemctl daemon-reload
findmnt --verify                # 0 errors before going on
mount -a
systemctl default               # continue to the default target (or: systemctl reboot)
```

### Kernel arguments and boot loader

| Task | Command |
|---|---|
| Default entry and its arguments | `grubby --info=DEFAULT; grubby --default-kernel` |
| All entries | `grubby --info=ALL` |
| Add an argument to every kernel | `grubby --update-kernel=ALL --args="console=ttyS0,115200"` |
| Remove arguments | `grubby --update-kernel=ALL --remove-args="rhgb quiet"` |
| Change the default kernel | `grubby --set-default=/boot/vmlinuz-$(uname -r)` or `grubby --set-default-index=1` |
| Menu timeout | `GRUB_TIMEOUT=10` in `/etc/default/grub`, then `grub2-mkconfig -o /boot/grub2/grub.cfg` |
| Arguments of the running kernel | `cat /proc/cmdline; uname -r` |

### Read the journal

| Task | Command |
|---|---|
| This boot / previous boot | `journalctl -b; journalctl -b -1` |
| Boots the journal knows | `journalctl --list-boots` |
| One unit, this boot | `journalctl -u sshd -b` |
| Errors and worse | `journalctl -p err -b` |
| Kernel messages | `journalctl -k` |
| Time window | `journalctl --since "2026-10-04 08:00" --until "1 hour ago"` |
| Follow live / last 50 lines | `journalctl -f; journalctl -n 50 --no-pager` |
| By tag or PID | `journalctl -t backup; journalctl _PID=1234` |
| With explanations, jump to the end | `journalctl -xe` |
| Disk usage / trim | `journalctl --disk-usage; journalctl --vacuum-time=2weeks` |
| Slow boot units | `systemd-analyze blame; systemd-analyze critical-chain` |

### Make the journal persistent

```bash
mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/persistent.conf <<'EOF'
[Journal]
Storage=persistent
EOF
systemctl restart systemd-journald
journalctl --flush                 # move the current /run journal to /var/log/journal
ls /var/log/journal/               # a directory named after /etc/machine-id
```

### Classic log files (rsyslog)

| Task | Command |
|---|---|
| General / authentication / cron | `tail /var/log/messages; tail /var/log/secure; tail /var/log/cron` |
| SELinux and audit events | `/var/log/audit/audit.log` (read with `ausearch`) |
| Write a test message | `logger -t backup -p local5.info "backup started"` |
| Send a facility to its own file | `echo 'local5.* /var/log/backup.log' > /etc/rsyslog.d/backup.conf; systemctl restart rsyslog` |

## Verify

| Check | Command | Look for |
|---|---|---|
| Default target | `systemctl get-default` | the target asked for |
| Kernel argument stored | `grubby --info=DEFAULT \| grep args` | your argument in `args=` |
| Kernel argument active | `cat /proc/cmdline` (after a reboot) | the argument present |
| Journal is persistent | `journalctl --list-boots` after a reboot | more than one boot listed |
| Storage setting | `ls -d /var/log/journal; systemd-analyze cat-config systemd/journald.conf \| grep Storage` | directory exists, `Storage=persistent` |
| Nothing failed this boot | `systemctl --failed; journalctl -p err -b` | `0 loaded units listed` |
| fstab safe | `findmnt --verify; mount -a` | no errors |
| Root password works | log in at the console as root | prompt, no `Login incorrect` |

## Make it persistent

| Runtime / one time | Persistent |
|---|---|
| `systemctl isolate TARGET` | `systemctl set-default TARGET` |
| `e` in GRUB, `systemd.unit=...`, `rd.break` | `grubby --update-kernel=ALL --args=...` |
| editing `/boot/grub2/grub.cfg` (regenerated) | `/etc/default/grub` + `grub2-mkconfig -o /boot/grub2/grub.cfg` (menu settings) |
| journal in `/run/log/journal` (lost at reboot) | `/var/log/journal` exists, or `Storage=persistent` |

- On RHEL 10 each kernel has a Boot Loader Specification entry in `/boot/loader/entries/`; grubby edits those, and a
  kernel update copies the current default arguments to the new kernel.

## Traps

- `rd.break` reset without `touch /.autorelabel`: `/etc/shadow` gets a wrong label and every login fails.
- Forgot `chroot /sysroot`: you changed the password of the initramfs, not of the system.
- Forgot `mount -o remount,rw /sysroot`: `passwd` fails with "Authentication token manipulation error".
- `isolate` is not `set-default`: the system boots back into the old target.
- Editing `/boot/grub2/grub.cfg` by hand: overwritten at the next `grub2-mkconfig` or kernel update.
- Kernel arguments in `GRUB_CMDLINE_LINUX` alone do not reach the existing BLS entries: use `grubby --update-kernel=ALL`.
- A bad `/etc/fstab` line sends the next boot to emergency mode: `findmnt --verify` + `mount -a` before rebooting.
- Emergency shell: `/` is read-only - remount it rw before editing anything.
- `journalctl -b -1` says the boot does not exist: the journal is not persistent yet.
- Booting with `enforcing=0` or `selinux=0` to "get in" and leaving it: SELinux must be enforcing at the end.

## Where to look

- Man pages: `bootup(7)`, `systemd.special(7)` (targets), `systemd.kernel-command-line(7)`, `dracut.cmdline(7)` (`rd.break`),
  `grubby(8)`, `journalctl(1)`, `journald.conf(5)`, `systemd-analyze(1)`, `logger(1)`, `rsyslog.conf(5)`.
- Files: `/etc/default/grub`, `/boot/loader/entries/`, `/boot/grub2/grub.cfg`, `/etc/systemd/journald.conf.d/`, `/var/log/journal/`, `/etc/rsyslog.d/`.
- Glossary: [[grub]], [[kernel-command-line]], [[initramfs]], [[target]], [[default-target]], [[rescue-target]], [[emergency-target]], [[journal]], [[persistent-journal]], [[fstab]].
- Commands: [[cmd:systemctl]], [[cmd:journalctl]], [[cmd:grubby]], [[cmd:grub2-mkconfig]], [[cmd:findmnt]], [[cmd:logger]], [[cmd:systemd-analyze]].
- Lessons: [A method for troubleshooting](/learn/troubleshooting-method), [Logs and a persistent journal](/learn/logs-journal),
  [Boot targets and recovery](/learn/boot-troubleshooting), [Kernel arguments and the boot loader](/learn/bootloader).

::lab[TRB-03]

::lab[LOG-01]

::lab[TRB-01]

::lab[TRB-04]

::lab[BOOT-05]

::lab[INT-16]

::lab[BOOT-02]
