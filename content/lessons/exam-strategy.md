---
id: exam-strategy
title: Exam strategy and the final verification pass
module: exam-prep
minutes: 35
level: intermediate
summary: How to approach a performance-based RHCSA exam - read and order the tasks, protect access and persistence, use the documentation installed on the system, verify every task, survive the reboot, and manage time.
objectives: [RUN-01, RUN-02]
skills: [boot, documentation, systemd]
commands: [systemctl, man, findmnt, grubby, firewall-cmd]
labs: [EXAM-01, INT-01, INT-02, INT-03, INT-04, INT-05, EXAM-02, INT-06, INT-07, INT-08, INT-09, INT-10, INT-11, INT-12, INT-13, INT-14]
terms: [default-target, fstab, runtime-config, persistent-journal]
related: [documentation, troubleshooting-method, boot-troubleshooting, persistent-mounts-swap]
sources:
  - { title: "EX200 exam page (RHEL 10): objectives, format and policies", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat certification exam policies", url: "https://www.redhat.com/en/services/certification/rhcsa" }
---

## Introduction

The RHCSA exam is performance-based: you receive real systems and a list of tasks, and afterwards a grader inspects
the **state** of those systems - usually after rebooting them. There are no multiple-choice questions, and nobody looks
at the commands you typed. That changes how you should work. A correct command that does not survive a reboot is
worth nothing; a task that breaks network access can cost you every task that follows. This lesson collects the habits
that turn knowledge into points. It does not describe exam content beyond the published objectives, and InfraForge
never uses leaked or remembered exam questions.

## Objectives

After this lesson you can:

- Read the whole task list first and order the work by dependencies and risk.
- Protect your access to the systems and recover quickly if you lose it.
- Apply each change persistently and verify it with the right command, not by assumption.
- Run a final verification pass, including a controlled reboot (EX200: *Boot, reboot, and shut down a system normally*).
- Find answers in man pages and `/usr/share/doc` without internet access.

## Theory

### What the grader sees

Graders check outcomes: a user exists with the right UID, a file system is mounted at boot by UUID, a service is
enabled and running, a port is open in the permanent firewall configuration. The official page states it plainly:
*configurations must persist after reboot without intervention*. So every task has two parts - make it work now, and
make sure the reboot does not undo it. The checks in InfraForge labs work the same way, which is why most labs offer
**Check with reboot**.

### Before you type: read everything

Read all tasks once before starting. Note:

- **Dependencies**: a repository must exist before you install packages; a user before you set their crontab; a volume
  group before its logical volumes; network settings before anything that uses the network.
- **Risky tasks**: anything that can lock you out (network changes, sshd settings, firewall, root password, boot loader,
  `/etc/fstab`). Do them carefully, verify immediately, and keep a second way in (the console).
- **Exact values**: names, UIDs, sizes, paths, ports, permissions, time zones. Copy them; do not retype from memory.
- **Which machine**: tasks often name a specific host.

A reasonable order: access and network first, then repositories and packages, users and groups, storage, services,
SELinux and firewall, scheduled jobs, and the rest. If a task looks long, do the quick ones first and come back.

### Protect access and the boot

- Keep the console open where one is available; test SSH changes from a second session before closing the first.
- Change `/etc/fstab` only with UUIDs or labels you copied from `blkid`, then run `findmnt --verify` and `mount -a`.
  A bad fstab line is the most common way to end up in emergency mode after the final reboot.
- After boot loader changes, read `grubby --info=DEFAULT` before rebooting.
- Never disable SELinux, never stop firewalld to "make it work" - the tasks expect them on, and other tasks depend on
  them.

### Persistence, task by task

| Change | Runtime only | Persistent form |
|---|---|---|
| Service | `systemctl start` | `systemctl enable --now` |
| Firewall | `firewall-cmd --add-…` | `--permanent` + `--reload` (or `--runtime-to-permanent`) |
| SELinux boolean | `setsebool name on` | `setsebool -P name on` |
| SELinux label | `chcon` | `semanage fcontext` + `restorecon` |
| SELinux mode | `setenforce` | `/etc/selinux/config` |
| Mount / swap | `mount`, `swapon` | `/etc/fstab` + `systemctl daemon-reload` |
| Network | `ip addr add` | `nmcli con mod` + `nmcli con up` |
| Kernel argument | GRUB editor | `grubby --update-kernel=ALL --args` |
| Target | `systemctl isolate` | `systemctl set-default` |
| Journal | (volatile by default) | `Storage=persistent` or `/var/log/journal` |
| Tuning | - | `tuned-adm profile` with tuned enabled |
| Time source | - | `/etc/chrony.conf` + restart and enable chronyd |

### Verify every task

After each task, prove it with a command that reads the state - the same idea as the grader:

```console
# id maria ; getent group devs
# systemctl is-enabled httpd ; systemctl is-active httpd
# firewall-cmd --permanent --list-all
# findmnt --verify ; findmnt /data
# ls -Z /srv/web ; getsebool httpd_enable_homedirs
# crontab -l -u maria ; systemctl list-timers
# grubby --info=ALL | grep args ; tuned-adm active ; chronyc sources
```

### Use the documentation on the system

There is no internet, but every RHEL system carries its manuals. `man -k keyword` (rebuild with `mandb` if it finds
nothing), the EXAMPLES section of a man page, `man 5 fstab` for file formats, `/usr/share/doc/PACKAGE/` for sample
configurations, and `--help` for quick syntax. `nmcli` has `man nmcli-examples`; `semanage` has
`man semanage-fcontext` with ready-to-copy examples. Looking things up is faster than guessing and fixing.

### The final verification pass

Reserve time at the end - at least fifteen minutes - and:

1. Re-read every task and run its verification command again.
2. Check that nothing you did later broke something earlier (for example a firewall change for one service hiding another).
3. Run `findmnt --verify` and `systemctl --failed`.
4. Reboot each system **cleanly** (`systemctl reboot`) and repeat the checks after it comes back.

Rebooting once in the middle of the exam, after the risky storage and boot tasks, finds persistence mistakes while you
still have time to fix them.

### Time management

Do not get stuck: if a task resists for more than a few minutes, write down where you are and move on. Partial
progress on several tasks is worth more than perfection on one. Keep a short list of what you changed on paper or in a
file - it is your undo plan and your verification checklist.

## Visualize

```flow
title: A practical exam session
steps:
  - { title: "Read", text: "all tasks; mark dependencies, risky tasks, exact values" }
  - { title: "Access first", text: "network, root access, repositories" }
  - { title: "Work and verify", text: "one task at a time, persistent form, verification command" }
  - { title: "Mid-way reboot", text: "after storage, boot loader and network tasks" }
  - { title: "Final pass", text: "re-verify all, systemctl --failed, findmnt --verify, reboot, verify again" }
```

```layers
title: Why tasks are lost
layers:
  - { title: "Not persistent", text: "worked until the grader rebooted" }
  - { title: "Not exact", text: "wrong name, size, UID, path or port" }
  - { title: "Broken by a later task", text: "firewall, SELinux or fstab changes affecting others" }
  - { title: "Not attempted", text: "time spent on one stubborn task" }
```

## Commands

| Task | Command |
|---|---|
| Failed units | [[cmd:systemctl]] `systemctl --failed` |
| Check fstab before reboot | [[cmd:findmnt]] `findmnt --verify`, `mount -a` |
| Permanent firewall state | [[cmd:firewall-cmd]] `firewall-cmd --permanent --list-all` |
| Boot entry to be used | [[cmd:grubby]] `grubby --info=DEFAULT` |
| Clean reboot | `systemctl reboot` |
| Find documentation | [[cmd:man]] `man -k fstab`, `ls /usr/share/doc/` |

```console
# systemctl --failed
  UNIT LOAD ACTIVE SUB DESCRIPTION
0 loaded units listed.
# findmnt --verify
Success, no errors or warnings detected
# systemctl reboot
```

## Annotated Output

```annotated
command: findmnt --verify
output: |
  /data
     [E] unreachable source: UUID=8e1f4c2a-1b7d-4e55-9c0a-3f2d6b1e7a90
  /backup
     [W] cannot detect on-disk filesystem type
  1 parse errors, 1 error, 1 warning
notes:
  - { line: 2, text: "An error: no device has this UUID - a typo, or the UUID of the wrong device. This entry would stop the boot in emergency mode." }
  - { line: 4, text: "A warning: the device exists but carries no recognisable file system yet (mkfs missing?)." }
  - { line: 5, text: "Anything other than 'Success' means: fix it now, not after the grader's reboot." }
```

## Verify

- Every task has been checked with a state-reading command (not by memory).
- `systemctl --failed` is empty (or only lists units unrelated to your tasks), `findmnt --verify` succeeds.
- After a clean reboot, all checks still pass.

## Common Mistakes

> [!MISTAKE]
> Rebooting for the first time at the very end. If an fstab entry or kernel argument is wrong, you discover it with no
> time left - or the system does not come back at all. Reboot once in the middle, after the risky tasks.

- **Runtime-only changes**: `start` without `enable`, firewall rules without `--permanent`, `setsebool` without `-P`.
- **Retyping values** instead of copying them from the task.
- **Fixing by disabling**: SELinux off, firewall stopped, permissions 777.
- **Losing access**: network or sshd changes without a tested second path.
- **Working on the wrong host**: check the prompt or `hostname` before each task.

## Why Did This Fail?

```diagnose
symptom: "All tasks were verified, but after the final reboot the system stops at 'You are in emergency mode'."
steps:
  - { check: "What failed?", run: "journalctl -xb | grep -iE 'fail|timed out' | head", look_for: "a mount unit or a device that timed out" }
  - { check: "Which fstab line?", run: "findmnt --verify; cat /etc/fstab", look_for: "an unreachable UUID or a typo in a mount point or type" }
cause: "A persistent mount entry was never tested with mount -a / findmnt --verify before rebooting."
fix: "In emergency mode: mount -o remount,rw /, correct /etc/fstab, systemctl daemon-reload, mount -a, then reboot. Next time, verify before rebooting."
```

## Exam Focus

> [!EXAM]
> Persistence is part of every task. Read all tasks first, do risky ones carefully with immediate verification, reboot
> once mid-way, and end with a full verification pass and a clean reboot.

- When unsure of syntax, the man page EXAMPLES section is quicker than trial and error.

## Lab

Start with a guided walk-through of the method on a small assignment:

::lab[EXAM-01]

Then an integrated drill: several small tasks across modules, graded after a reboot, so that persistence and verification
become a habit.

::lab[INT-01]

Four more integrated labs, each a realistic assignment that crosses several chapters:

::lab[INT-02]

::lab[INT-03]

::lab[INT-04]

::lab[INT-05]

Finally, find what a colleague's practice run would lose at the grading reboot:

::lab[EXAM-02]

## Quiz

::quiz

## Summary

- The grader inspects state, usually after a reboot; persistence is part of every task.
- Read all tasks first; order by dependencies and risk; protect access.
- Use the persistent form of every change and verify it with a state-reading command.
- Use local documentation; manage time; reboot mid-way and at the end, then verify again.

## Cheat Sheet

```bash
systemctl enable --now SVC ; firewall-cmd --permanent --add-service=X ; firewall-cmd --reload
setsebool -P BOOL on ; semanage fcontext -a -t TYPE 'PATH(/.*)?' ; restorecon -Rv PATH
blkid ; vim /etc/fstab ; systemctl daemon-reload ; findmnt --verify ; mount -a
systemctl set-default multi-user.target ; grubby --info=DEFAULT ; tuned-adm active ; chronyc sources
systemctl --failed ; man -k WORD ; ls /usr/share/doc/PKG ; systemctl reboot
```
