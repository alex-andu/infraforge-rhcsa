---
id: boot-troubleshooting
title: Boot targets, rescue and emergency mode, root password recovery
module: troubleshooting
minutes: 50
level: intermediate
summary: Reboot and shut down cleanly, choose the target a server boots into, interrupt the boot to reach rescue or emergency mode, recover from a broken /etc/fstab and reset a lost root password without disabling SELinux.
objectives: [RUN-01, RUN-02, RUN-03, DEPLOY-03, STOR-05, RUN-07]
skills: [boot, fstab, logs]
commands: [systemctl, journalctl, findmnt, mount, blkid, grubby, dracut]
labs: [TRB-01, TRB-04, BOOT-03, BOOT-04, BOOT-05]
terms: [target, default-target, rescue-target, emergency-target, grub, kernel-command-line, initramfs, fstab, persistent-journal]
related: [systemd-services, persistent-mounts-swap, selinux-fundamentals]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "systemd.special(7) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.special.html" }
  - { title: "dracut.cmdline(7) manual page", url: "https://man7.org/linux/man-pages/man7/dracut.cmdline.7.html" }
  - { title: "bootup(7) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/bootup.html" }
---

## Introduction

Most of the time a server boots without anyone watching. The moments when someone *does* watch are the ones that
matter: the server does not come back after a reboot, it stops at a prompt asking for a root password "for
maintenance", or nobody remembers the root password at all. In all three cases SSH is gone and you are working on the
console, with a few minutes to make the right decision.

This lesson walks through what happens between power-on and a login prompt, how to choose which
[[target]] systemd starts, how to interrupt the boot at the [[grub|GRUB]] menu to reach a minimal environment, and the
two recoveries every administrator must be able to do from memory: repairing a broken [[fstab|/etc/fstab]] from
[[emergency-target|emergency mode]], and resetting a lost root password while keeping SELinux enforcing.

## Objectives

After this lesson you can:

- Reboot and shut down a system normally, now or at a scheduled time (EX200: *Boot, reboot, and shut down a system normally*).
- Switch to a different target at runtime and choose a target for a single boot from the GRUB menu (EX200: *Boot systems into different targets manually*).
- Make a target the default for every boot (EX200: *Configure systems to boot into a specific target automatically*).
- Interrupt the boot process to gain access to a system whose root password is unknown (EX200: *Interrupt the boot process in order to gain access to a system*).
- Recover a system that stops in emergency mode because of an /etc/fstab entry, and read the journal of the failed boot.

## Theory

### From power-on to login

The boot of a RHEL system on a virtual machine or server runs through a fixed chain. The firmware (UEFI or BIOS)
loads the boot loader, **GRUB 2**. GRUB shows a menu of boot entries, each of which names a kernel, an
[[initramfs]] and a [[kernel-command-line|kernel command line]]. The kernel starts, unpacks the initramfs - a small
root file system built by dracut that contains just enough drivers and tools to find the real root file system - and
runs systemd from it. In the initramfs, systemd finds and mounts the real root file system on `/sysroot`, then
switches root to it and starts the systemd of the installed system. That systemd reads the units on disk and starts
everything needed to reach the **default target**.

Each link in this chain has its own recovery entry point. You can change the kernel command line at the GRUB menu
for one boot. You can stop inside the initramfs, before the real root file system is in use. And you can ask systemd
to start a smaller target than usual.

### Targets

A [[target]] is a systemd unit that groups other units into a state of the system. The ones you need:

| Target | What runs | Typical use |
|---|---|---|
| `graphical.target` | everything in multi-user plus the display manager | workstations |
| `multi-user.target` | all services, networking, text logins | servers (the usual default) |
| `rescue.target` | local file systems mounted, basic system, no network services | single-user maintenance |
| `emergency.target` | only the root file system, nothing else started | repairing the boot itself |

The [[default-target|default target]] is a symbolic link, `/etc/systemd/system/default.target`, that points to one of
these. `systemctl get-default` reads it and `systemctl set-default multi-user.target` rewrites it - that is the whole
of "booting into a specific target automatically".

To change the state of a running system without rebooting, `systemctl isolate multi-user.target` starts the target
and stops everything not required by it. Only targets that allow it (`AllowIsolate=yes`, which all four above have)
can be isolated. Isolating `rescue.target` over SSH cuts your own connection, because sshd is stopped: do it on the
console.

### Rescue and emergency mode

Both modes ask for the root password before giving you a shell: *Give root password for maintenance (or press
Control-D to continue)*. The difference is how much of the system they start.

- [[rescue-target|Rescue mode]] mounts all local file systems from fstab and starts basic services, so most tools work.
- [[emergency-target|Emergency mode]] starts almost nothing. The root file system is mounted, but it may still be
  read-only and the other fstab entries are not mounted. You must remount `/` read-write before you can edit anything.

You reach either one in two ways. You ask for it: at the GRUB menu, add `systemd.unit=rescue.target` or
`systemd.unit=emergency.target` to the kernel command line for that boot. Or systemd sends you there: when a unit
that the boot cannot do without fails - most often a mount from /etc/fstab whose UUID, type or mount point is wrong -
`local-fs.target` fails and systemd starts `emergency.target` instead of continuing. That is why the persistent-mounts
lesson insists on `findmnt --verify` before every reboot.

If the root account is locked (no password set, which is common on cloud images), these modes cannot open a shell
and print *Cannot open access to console, the root account is locked*. Then the only way in is to stop the boot
earlier, before systemd asks for a password.

### Interrupting the boot to reset the root password

The classic method stops inside the initramfs with the `rd.break` kernel argument. dracut then opens a shell just
before switching to the real root file system; the real root is mounted read-only at `/sysroot`, and no password is
asked. You remount `/sysroot` read-write, `chroot` into it so that `passwd` changes the real `/etc/shadow`, and set the
new password.

One step is easy to forget and has consequences: SELinux. Nothing loads the SELinux policy in the initramfs shell,
so the new `/etc/shadow` that `passwd` writes gets no correct label. On the next boot, with SELinux enforcing, the
login programs are not allowed to read a file with the wrong context and *no one* can log in - not even with the new
password. Creating the empty file `/.autorelabel` tells the next boot to relabel the whole file system, which fixes
the context. The relabel takes a while and reboots the system once by itself. Never "solve" this by setting
`selinux=0` or `enforcing=0` permanently; that turns a five-minute task into a security incident.

`rd.break` is the procedure Red Hat has documented for RHEL 8 and 9. An alternative that works independently of the
initramfs is `init=/bin/bash`: the kernel starts a shell as process 1 on the real root file system, mounted read-only.
You remount `/` read-write, run `passwd`, create `/.autorelabel` and continue the boot with `exec /sbin/init`. Check
the RHEL 10 documentation for your minor release and rehearse both on the lab template, through the VM console, so
that the exam is not the first time you see the GRUB editor.

### Which stop point for which failure

The boot has several places where you can stop, and each fits a different problem. Choosing the right one is most of
the skill.

| Symptom | Stop point | Why it fits |
|---|---|---|
| A service or mount misbehaves, but the system boots | `rescue.target` (or just fix it from a normal login) | Local file systems are mounted and the basics run |
| Boot ends in emergency mode after an fstab or `local-fs` failure | `emergency.target` shell, `mount -o remount,rw /`, fix the file | Only the root file system is there; edit and reboot |
| Root password lost, root account usable | `rd.break` | The shell runs before the real root is started, and you edit `/sysroot` |
| The system will not even reach systemd (missing driver, damaged initramfs) | Rescue media: boot from the installer ISO's rescue mode, then chroot | Nothing on the installed disk can be trusted yet |
| Wrong kernel arguments make the boot hang | Edit the entry in the GRUB menu (`e`) for one boot, then fix it permanently with `grubby` | The change is one-off and safe |

Two repairs belong to the rescue-media case. A damaged or missing initramfs is rebuilt for a given kernel with
`dracut --force /boot/initramfs-KVER.img KVER` (inside the chroot). A boot loader that no longer starts is
reinstalled with `grub2-install` on BIOS systems or restored by reinstalling the `grub2-efi` and `shim` packages on UEFI
systems. These steps need installation media attached to the machine, which the lab environment does not offer;
exact paths and package names should be confirmed on a real RHEL 10 system before relying on them in an exam.

### Reading the journal of a failed boot

When you arrive after the fact - the server rebooted at night and something did not come up - you want the logs of
the previous boot. `journalctl --list-boots` shows the boots the journal knows about, and `journalctl -b -1` shows the
one before the current one. By default the journal on RHEL lives in `/run/log/journal`, which is in memory and is lost
at every reboot; only a [[persistent-journal|persistent journal]] keeps earlier boots. If `--list-boots` shows a
single entry, that is the reason.

### Making kernel arguments permanent

A change typed at the GRUB menu lasts for one boot. A permanent change goes through `grubby`, which edits the boot
entries for you: `grubby --update-kernel=ALL --args="console=ttyS0"` adds an argument to every installed kernel and
`grubby --info=DEFAULT` shows what the default entry will use. You rarely need this in recovery; it is covered in the
boot loader lesson and marked here so that you know a one-time edit is not the same as a fix.

## Visualize

```flow
title: From power-on to login
steps:
  - { title: "Firmware", text: "UEFI or BIOS loads the boot loader" }
  - { title: "GRUB 2", text: "menu; press e to edit one entry for one boot" }
  - { title: "Kernel + initramfs", text: "rd.break stops here, real root at /sysroot" }
  - { title: "systemd", text: "switch root, read units, systemd.unit= overrides the target" }
  - { title: "default.target", text: "multi-user.target on a server, then login" }
```

```layers
title: Targets from smallest to largest
layers:
  - { title: "emergency.target", text: "root file system only, maybe read-only; root password" }
  - { title: "rescue.target", text: "local file systems, basic system; root password" }
  - { title: "multi-user.target", text: "all services, network, text logins" }
  - { title: "graphical.target", text: "multi-user plus a graphical login" }
```

## Commands

| Task | Command |
|---|---|
| Reboot / power off now | [[cmd:systemctl]] `systemctl reboot`, `systemctl poweroff` |
| Reboot in 10 minutes, with a message | `shutdown -r +10 "kernel update"`, cancel with `shutdown -c` |
| Show / set the default target | `systemctl get-default`, `systemctl set-default multi-user.target` |
| Change the target now | `systemctl isolate rescue.target` (console only) |
| One boot into a target | GRUB: `e`, append `systemd.unit=rescue.target` to the `linux` line, Ctrl+X |
| Leave emergency or rescue mode | `systemctl default` (or `exit`) |
| Root read-write in emergency mode | [[cmd:mount]] `mount -o remount,rw /` |
| Check fstab | [[cmd:findmnt]] `findmnt --verify`, [[cmd:blkid]] `blkid` |
| Earlier boots | [[cmd:journalctl]] `journalctl --list-boots`, `journalctl -b -1 -p err` |
| What failed this boot | `systemctl --failed`, `journalctl -xb` |
| Kernel arguments of the default entry | [[cmd:grubby]] `grubby --info=DEFAULT` |

```console
# systemctl get-default
graphical.target
# systemctl set-default multi-user.target
Removed '/etc/systemd/system/default.target'.
Created symlink '/etc/systemd/system/default.target' → '/usr/lib/systemd/system/multi-user.target'.
# systemctl get-default
multi-user.target
# shutdown -r +10 "kernel update"
Reboot scheduled for Sun 2026-10-04 22:40:00 CEST, use 'shutdown -c' to cancel.
# shutdown -c
```

The root password reset, with `rd.break`, step by step. At the GRUB menu, select the entry, press `e`, move to the
line that starts with `linux`, append ` rd.break` at its end and press **Ctrl+X**:

```console
switch_root:/# mount -o remount,rw /sysroot
switch_root:/# chroot /sysroot
sh-5.2# passwd root
New password:
Retype new password:
passwd: all authentication tokens updated successfully.
sh-5.2# touch /.autorelabel
sh-5.2# exit
switch_root:/# exit
```

The first `exit` leaves the chroot and the second one continues the boot. The system relabels the file systems,
reboots once by itself and then accepts the new password.

## Annotated Output

```annotated
command: (console after a reboot)
output: |
  [FAILED] Failed to mount srv-records.mount - /srv/records.
  [DEPEND] Dependency failed for local-fs.target - Local File Systems.
  You are in emergency mode. After logging in, type "journalctl -xb" to view
  system logs, "systemctl reboot" to reboot, "systemctl default" or "exit"
  to boot into default mode.
  Give root password for maintenance
  (or press Control-D to continue):
notes:
  - { line: 1, text: "The unit name is the mount point with / turned into -. This line tells you which fstab entry to look at." }
  - { line: 2, text: "local-fs.target requires every local mount, so one failure fails the target and systemd switches to emergency.target." }
  - { line: 3, text: "journalctl -xb shows the exact reason: no such UUID, wrong file system type, missing mount point." }
  - { match: "systemctl default", text: "After the fix, this continues to the default target without a reboot." }
  - { match: "Control-D", text: "Continuing without a fix only brings you back here. Log in with the root password." }
```

## Verify

- `systemctl get-default` prints the target the task asks for, and `ls -l /etc/systemd/system/default.target` points to it.
- After a recovery, `systemctl --failed` lists no units and `findmnt --verify` reports no errors.
- After a password reset, you can log in as root with the new password and `getenforce` still prints `Enforcing`.
- `ls -Z /etc/shadow` shows the type `shadow_t`.
- Reboot once more (in labs: **Check with reboot**). A recovery is only finished when the *next* boot is clean.

## Common Mistakes

> [!MISTAKE]
> Forgetting `touch /.autorelabel` after `passwd` in the `rd.break` shell. The password is changed, but
> `/etc/shadow` has the wrong SELinux context and every login fails. Boot again with `rd.break`, create the file and
> let the relabel run.

> [!MISTAKE]
> Running `passwd` before `chroot /sysroot`. That changes the password inside the initramfs, which is thrown away a
> second later. The prompt `sh-5.2#` after chroot is your sign that you are in the real system.

> [!MISTAKE]
> Editing /etc/fstab in emergency mode and getting *Read-only file system*. Remount first:
> `mount -o remount,rw /`.

- Using `systemctl isolate` to make a target permanent. It only changes the current boot; `set-default` changes the
  default.
- Isolating `rescue.target` over SSH and losing the connection to a remote server.
- Typing `systemd.unit=rescue.target` on a line other than the one that starts with `linux`; it has no effect there.
- Disabling SELinux to "fix" logins after a password reset. Relabel instead.
- Expecting `journalctl -b -1` to work without a persistent journal.

## Why Did This Fail?

```diagnose
symptom: "After resetting the root password with rd.break, the new password is rejected at the console and over SSH."
steps:
  - { check: "Is SELinux enforcing?", run: "boot with rd.break again, chroot /sysroot, cat /etc/selinux/config", look_for: "SELINUX=enforcing" }
  - { check: "Was a relabel requested?", run: "ls -l /.autorelabel", look_for: "No such file - the relabel never ran" }
  - { check: "Context of the shadow file (after login)", run: "ls -Z /etc/shadow", look_for: "a type other than shadow_t" }
cause: "passwd in the chroot wrote a new /etc/shadow without an SELinux label; login programs are denied reading it."
fix: "Boot with rd.break, mount -o remount,rw /sysroot, chroot /sysroot, touch /.autorelabel, exit twice and let the relabel finish."
```

```diagnose
symptom: "The server stops at 'Give root password for maintenance' after every reboot."
steps:
  - { check: "Which unit failed?", run: "journalctl -xb -p err", look_for: "Failed to mount <unit>.mount" }
  - { check: "Is the fstab entry valid?", run: "findmnt --verify --verbose", look_for: "[E] lines: unreachable source, wrong type, missing target" }
  - { check: "What does the disk really contain?", run: "blkid", look_for: "the UUID and TYPE the entry should use" }
cause: "An /etc/fstab line refers to a UUID that does not exist, a wrong file system type or a missing mount point, so local-fs.target fails."
fix: "mount -o remount,rw /, correct or remove the line, mkdir the mount point if needed, systemctl daemon-reload, mount -a, findmnt --verify, then systemctl default."
```

## Exam Focus

> [!EXAM]
> Expect to start with no root password, or with a system that does not boot cleanly. Practise the `rd.break` reset
> until it takes you under three minutes, including `touch /.autorelabel`, and practise the fstab recovery with the
> console only.

- Know how to reach the GRUB menu on the console: press a key (Esc or an arrow key) while the menu is shown; on some
  systems the menu is hidden and appears when you hold Shift (BIOS) or press Esc (UEFI) during start-up.
- Any task that names a target "by default" or "at boot" means `systemctl set-default`.
- After every recovery, reboot once and confirm the system reaches the default target without help. Exam tasks are
  graded after a reboot.

> [!BEYOND]
> A GRUB password (`grub2-setpassword`) stops anyone from editing boot entries at the console; with it set,
> `rd.break` needs that password first. Production servers often use it. It is not part of the EX200 objectives.

## Lab

Fix an /etc/fstab entry that would send the server into emergency mode, and prove the next boot is clean.

::lab[TRB-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[TRB-04]

The same recovery as an exam task, with constraints (other accounts untouched, no debugging setting left behind):

::lab[BOOT-05]

## Quiz

::quiz

## Summary

- The chain is firmware → GRUB → kernel and initramfs → systemd → default target. Each step has a recovery entry point.
- `systemctl set-default` chooses the target for every boot; `isolate` changes the running system; `systemd.unit=` on the GRUB `linux` line changes one boot.
- Rescue mode mounts local file systems; emergency mode only provides the root file system, possibly read-only. Both need the root password.
- A broken fstab entry fails `local-fs.target` and lands in emergency mode: remount `/` read-write, fix the line, `daemon-reload`, `mount -a`, `systemctl default`.
- To reset the root password: `rd.break`, `mount -o remount,rw /sysroot`, `chroot /sysroot`, `passwd`, `touch /.autorelabel`, `exit`, `exit`.
- Never disable SELinux to work around a recovery. `journalctl -b -1` needs a persistent journal.

## Cheat Sheet

```bash
systemctl reboot | systemctl poweroff         # normal reboot / power off
shutdown -r +10 "msg" ; shutdown -c           # scheduled reboot, cancel it
systemctl get-default                         # current default target
systemctl set-default multi-user.target       # boot into it every time
systemctl isolate rescue.target               # switch now (console only)
# GRUB: e -> end of 'linux' line -> systemd.unit=emergency.target -> Ctrl+X
mount -o remount,rw /                         # emergency mode: make / writable
findmnt --verify; systemctl daemon-reload; mount -a; systemctl default
# root password: GRUB e -> 'linux' line + rd.break -> Ctrl+X, then:
mount -o remount,rw /sysroot; chroot /sysroot; passwd root; touch /.autorelabel; exit; exit
journalctl --list-boots; journalctl -b -1 -p err   # previous boot (persistent journal)
systemctl --failed; journalctl -xb                 # what failed in this boot
```
