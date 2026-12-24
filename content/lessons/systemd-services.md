---
id: systemd-services
title: systemd services, targets and the journal
module: services
minutes: 50
level: foundation
summary: Control services now and at boot, read unit state precisely, find why a service fails from its status and journal, and choose the target the system boots into.
objectives: [DEPLOY-02, RUN-09, NET-03, DEPLOY-03, RUN-01, RUN-02, RUN-07]
skills: [systemd, boot, logs]
commands: [systemctl, journalctl, ss, ps, chmod, shutdown]
labs: [SYS-01, SYS-02, SYS-03, SYS-04]
terms: [systemd, unit, target, default-target, enabled-unit, masked-unit, journal, persistent-journal, exit-203, rescue-target, emergency-target]
related: [boot-troubleshooting, selinux-troubleshooting]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "systemctl(1) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/systemctl.html" }
  - { title: "systemd.exec(5): process exit codes", url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html" }
---

## Introduction

On RHEL, almost everything that runs in the background - web servers, SSH, time synchronisation, the firewall,
NetworkManager itself - is a service managed by **[[systemd]]**. systemd also decides what happens at boot: which
file systems are mounted, which services start, and which overall state ([[target]]) the machine reaches.

Two words dominate every service requirement: *running* and *at boot*. They are independent. A service can run now
and not start after a reboot, or be configured to start at boot and not be running. The exam checks both, after a
reboot. This lesson teaches the model behind `systemctl`, how to read its output exactly, how to find the real reason
a service fails, and how to choose and switch targets.

## Objectives

After this lesson you can:

- Start, stop, restart and reload services, and configure them to start at boot (EX200: *Start and stop services and configure services to start automatically at boot*; *Start, stop, and check the status of network services*; *Configure network services to start automatically at boot*).
- Read `systemctl status` and distinguish active, inactive, failed, enabled, disabled, static and masked.
- Find why a service fails using its status line, exit code and journal (EX200: *Locate and interpret system log files and journals*).
- Show and change the default target, and switch targets manually (EX200: *Configure systems to boot into a specific target automatically*; *Boot systems into different targets manually*).
- Reboot and shut down cleanly (EX200: *Boot, reboot, and shut down a system normally*).

## Theory

### Units

systemd manages **[[unit|units]]**, each described by a unit file. The type is the suffix:

- `.service` - a process to run and supervise (httpd.service, sshd.service)
- `.target` - a group of units representing a system state (multi-user.target)
- `.mount` and `.swap` - generated from /etc/fstab at boot
- `.timer` - a schedule that activates another unit
- `.socket`, `.path`, `.device` and others

Unit files come from three places, highest priority first: `/etc/systemd/system` (the administrator's), `/run/systemd/system`
(runtime), `/usr/lib/systemd/system` (installed by packages). Never edit vendor files in `/usr/lib` - an update
overwrites them. To change a unit, use `systemctl edit UNIT`, which creates a drop-in
`/etc/systemd/system/UNIT.d/override.conf` with only the settings you change. After editing unit files by hand, run
`systemctl daemon-reload`.

You can usually omit `.service`: `systemctl status httpd` means `httpd.service`.

### Two independent states: active and enabled

The **active state** answers "is it running now?":

- `active (running)` - the main process is running.
- `active (exited)` - a one-shot unit that ran successfully and is considered active (common for configuration tasks).
- `inactive (dead)` - not running.
- `failed` - it ran and failed (non-zero exit, crash, timeout), or could not start.
- `activating` / `deactivating` - in transition.

The **enablement state** answers "will it start at boot?":

- `enabled` - `systemctl enable` created a symlink in the `.wants` directory of the target named in the unit's
  `[Install]` section (usually `multi-user.target`). See [[enabled-unit]].
- `disabled` - no such symlink.
- `static` - the unit has no `[Install]` section; it cannot be enabled and is started only as a dependency of something else.
- `masked` - linked to `/dev/null`; it cannot be started at all, not even by hand ([[masked-unit]]).

`systemctl start` changes only the active state. `systemctl enable` changes only the boot behaviour.
`systemctl enable --now` does both - the normal way to satisfy "running now and at boot". `disable --now` reverses
both.

### systemctl subcommands by family

`systemctl` has dozens of subcommands. Group them by what they change and you only need to remember the families.

| Family | Subcommands | Changes | Survives a reboot? |
|---|---|---|---|
| Runtime | `start`, `stop`, `restart`, `reload`, `reload-or-restart` | the running processes | no |
| Boot | `enable`, `disable`, `mask`, `unmask` (and `--now`) | symlinks in /etc/systemd/system | yes |
| State | `status`, `is-active`, `is-enabled`, `is-failed`, `show` | nothing (read only) | - |
| Unit file | `cat`, `edit`, `daemon-reload`, `reset-failed` | what systemd has loaded in memory | `edit` writes a drop-in, which survives |
| Overview | `list-units`, `list-unit-files`, `list-dependencies`, `--failed` | nothing (read only) | - |
| Target | `get-default`, `set-default`, `isolate`, `rescue`, `emergency` | the boot target (`set-default`) or the running system | `set-default` only |
| Power | `reboot`, `poweroff`, `halt` | the machine | - |

Worked example, "make `chronyd` run now and after reboots": the task has a runtime half and a boot half, so one command
from each family, or `enable --now`; the proof is two State commands: `systemctl is-active chronyd` and
`systemctl is-enabled chronyd`.

### Reading unit states

A unit has several state words, and each answers a different question.

| Word | Where you see it | Meaning |
|---|---|---|
| `loaded` / `not-found` / `masked` | `LOAD` column, `Loaded:` line | was the unit file found and read |
| `active (running)` | `Active:` | a process is running |
| `active (exited)` | `Active:` | a one-shot program finished successfully and the unit counts as up |
| `inactive (dead)` | `Active:` | not running; includes units that never ran |
| `failed` | `Active:` | it ran and failed, or could not start; `systemctl --failed` lists these |
| `activating (auto-restart)` | `Active:` | it failed, `Restart=` is set and systemd will try again; read the journal now |
| `enabled` / `disabled` | `Loaded:`, `is-enabled` | start at boot or not |
| `static` | `list-unit-files` | no `[Install]` section; only started as a dependency |
| `masked` | `list-unit-files` | cannot be started at all |

The column `SUB` in `list-units` is the finer state of the type: `running`, `exited`, `dead` for services,
`listening` for sockets, `mounted` for mounts. A combination that looks odd is often a clue: `enabled` + `inactive`
means "survived a reboot, but not started yet"; `disabled` + `active` means "will vanish at the next reboot".

### restart, reload and dependencies

`restart` stops and starts the service (new process, connections dropped). `reload` asks the running process to
re-read its configuration without stopping (only for services that support it, such as httpd and sshd);
`reload-or-restart` picks whichever is available.

Units declare relationships: `Wants=`/`Requires=` pull other units in, and `After=`/`Before=` only order them. Starting
a service may therefore start others. `systemctl list-dependencies UNIT` shows the tree.

### Why a service fails

`systemctl status UNIT` prints the last log lines and, for failed services, a `Process:` or `Main PID:` line with
`code=exited, status=N`. Statuses up to 199 are the program's own exit code (`status=1/FAILURE` means the program
started and reported an error - read its log). Statuses from 200 are **systemd's**: the program never really ran.
The most common:

- [[exit-203|203/EXEC]] - the ExecStart program could not be executed: missing file, no execute permission, a bad
  `#!` interpreter line, or SELinux denied the execution.
- 217/USER - the `User=` in the unit does not exist.
- 200/CHDIR - the `WorkingDirectory=` does not exist.

The full explanation is in the [[journal]]: `journalctl -u UNIT -b` shows only that unit's messages since boot.
Read the first error, not the last line: later messages are often consequences. Fix the **cause** (the permission,
the missing file, the configuration error) rather than rewriting the unit to hide it.

If a service fails repeatedly, systemd may refuse new start attempts ("start request repeated too quickly");
`systemctl reset-failed UNIT` clears that counter after you have fixed the cause.

### Targets and the boot

A target is a named state that pulls in a set of units. The ones that matter:

- `multi-user.target` - full system, text console, all network services. Standard for servers.
- `graphical.target` - multi-user plus a graphical login.
- [[rescue-target|rescue.target]] - single-user maintenance: local file systems, no network services, root password required.
- [[emergency-target|emergency.target]] - the minimum: root file system read-only, almost nothing started. systemd falls back to it when boot fails, for example on a broken fstab entry.

The [[default-target]] is the symlink `/etc/systemd/system/default.target`. `systemctl get-default` reads it,
`systemctl set-default multi-user.target` changes it for every future boot. To switch the **running** system,
use `systemctl isolate multi-user.target` (only targets that allow isolation, which includes the four above). To
choose a target for **one** boot, add `systemd.unit=rescue.target` to the kernel command line in the GRUB menu (press
`e` on the entry, append to the `linux` line, boot with Ctrl+X).

### Rebooting and shutting down

`systemctl reboot` and `systemctl poweroff` stop all units in order and restart or power off the machine. `shutdown -r
now`, `shutdown -h +10` (in ten minutes) and `reboot` are compatible front-ends to the same mechanism. Avoid hard
resets: services may lose data, and on the exam a clean reboot is the honest test that your configuration persists.

[[cmd:shutdown]] is the one to use when users are logged in or when the time matters: `shutdown -r +15 "Kernel
update"` warns everyone and reboots in fifteen minutes, and `shutdown -c` cancels a pending job. A scheduled job
leaves a marker under `/run/systemd/shutdown/`, so after a plan changes, look for a pending shutdown before assuming
the machine will stay up. Without `-r`, `shutdown` powers the machine off, which on a remote server means you cannot
start it again. The key combination Ctrl+Alt+Del on a console starts `ctrl-alt-del.target`; masking that target
(`systemctl mask ctrl-alt-del.target`) stops accidental reboots from a KVM keyboard and leaves `systemctl reboot`
working.

### Network services and ports

A "network service" is still just a service. After enabling it, confirm it actually listens: [[cmd:ss]] `-tlnp`
shows listening TCP sockets with the owning process. Whether other machines can connect is a separate question
answered by the firewall ([firewalld lesson](/learn/firewalld)) and, for non-standard ports, SELinux port labels.

## Visualize

```layers
title: Two independent questions for every service
layers:
  - { title: "Active state - now", text: "start / stop / restart → active (running) | inactive (dead) | failed" }
  - { title: "Enablement - at boot", text: "enable / disable → symlink in multi-user.target.wants/ or not" }
  - { title: "enable --now", text: "answers both at once" }
  - { title: "mask", text: "blocks every start, manual or automatic" }
```

```flow
title: Diagnosing a failed service
steps:
  - { title: "systemctl status", text: "failed? code and status=?" }
  - { title: "status ≥ 200?", text: "systemd could not run it (203 exec, 217 user...)" }
  - { title: "journalctl -u UNIT -b", text: "first error message" }
  - { title: "Fix the cause", text: "permission, path, config, SELinux" }
  - { title: "enable --now", text: "then is-active / is-enabled" }
```

## Commands

| Task | Command |
|---|---|
| Running now and at boot | [[cmd:systemctl]] `systemctl enable --now httpd` |
| Stop now and at boot | `systemctl disable --now cups` |
| Status, one word each | `systemctl is-active httpd; systemctl is-enabled httpd` |
| Everything that failed | `systemctl --failed` |
| Change a unit safely | `systemctl edit httpd` (creates a drop-in) |
| Unit's log since boot | [[cmd:journalctl]] `journalctl -u httpd -b` |
| Errors since boot | `journalctl -p err -b` |
| Default target | `systemctl get-default`, `systemctl set-default multi-user.target` |
| Switch target now | `systemctl isolate rescue.target` |
| Listening ports | [[cmd:ss]] `ss -tlnp` |

```console
# systemctl status inventory-agent
× inventory-agent.service - Inventory agent (InfraForge lab)
     Loaded: loaded (/etc/systemd/system/inventory-agent.service; disabled; preset: disabled)
     Active: failed (Result: exit-code) since Sun 2026-10-04 10:05:01 UTC; 3s ago
    Process: 1234 ExecStart=/usr/local/bin/inventory-agent (code=exited, status=203/EXEC)
# journalctl -u inventory-agent -b --no-pager | tail -2
Oct 04 10:05:01 servera systemd[1]: inventory-agent.service: Unable to locate executable '/usr/local/bin/inventory-agent': Permission denied
Oct 04 10:05:01 servera systemd[1]: inventory-agent.service: Failed at step EXEC spawning /usr/local/bin/inventory-agent: Permission denied
# ls -l /usr/local/bin/inventory-agent
-rw-r--r--. 1 root root 150 Oct  4 10:00 /usr/local/bin/inventory-agent
# chmod 755 /usr/local/bin/inventory-agent
# systemctl enable --now inventory-agent
# systemctl is-active inventory-agent
active
```

## Annotated Output

```annotated
command: systemctl status httpd
output: |
  ● httpd.service - The Apache HTTP Server
       Loaded: loaded (/usr/lib/systemd/system/httpd.service; enabled; preset: disabled)
       Active: active (running) since Sun 2026-10-04 10:12:44 UTC; 5min ago
     Main PID: 1702 (httpd)
       Status: "Total requests: 0; Idle/Busy workers 100/0;Requests/sec: 0; Bytes served/sec:   0 B/sec"
        Tasks: 177 (limit: 10744)
       CGroup: /system.slice/httpd.service
               ├─1702 /usr/sbin/httpd -DFOREGROUND
               └─1703 /usr/sbin/httpd -DFOREGROUND
notes:
  - { line: 1, text: "The dot is green when active, white when inactive, a red × when failed." }
  - { line: 2, text: "Unit file path, then **enabled** (boot behaviour). `preset` is only the distribution's suggestion - it does not matter for your configuration." }
  - { line: 3, text: "**active (running)** is the current state, with the time it started." }
  - { line: 4, text: "The main process. For failed units this line (or a Process: line) shows code= and status=." }
  - { line: 7, text: "The control group: every process belonging to the service." }
```

## Verify

- `systemctl is-active UNIT` prints `active`; `systemctl is-enabled UNIT` prints `enabled`.
- `systemctl get-default` prints the requested target.
- For network services: `ss -tlnp | grep PORT` shows the expected process listening.
- The definitive test is a reboot. In InfraForge labs, **Check with reboot** restarts the VM and re-runs every persistent check; on the exam, reboot before you finish.

## Common Mistakes

> [!MISTAKE]
> `systemctl start` without `enable` passes every check until the reboot - and then the service is gone.

- **Enabling but not starting.** `enable` alone does not start the service now; use `--now`.
- **Confusing `isolate` and `set-default`.** isolate switches now; set-default changes future boots.
- **Editing files in `/usr/lib/systemd/system`.** Use `systemctl edit` or copy to `/etc/systemd/system`; then `daemon-reload`.
- **Reading only the last journal line.** The first error explains the rest.
- **Masking instead of disabling.** A masked unit cannot be started by hand or as a dependency.
- **Disabling SELinux or changing the unit to work around a 203/EXEC** instead of fixing the file's permission or label.

## Why Did This Fail?

```diagnose
symptom: "systemctl start app fails; status shows code=exited, status=203/EXEC."
steps:
  - { check: "Does the program exist and is it executable?", run: "ls -l /usr/local/bin/app", look_for: "x bits, correct path" }
  - { check: "Does a script have a valid interpreter line?", run: "head -1 /usr/local/bin/app", look_for: "#!/bin/bash (an existing interpreter)" }
  - { check: "What did systemd say?", run: "journalctl -u app -b", look_for: "Permission denied / No such file or directory" }
  - { check: "Was it SELinux?", run: "ausearch -m AVC -ts recent", look_for: "denied { execute } for the program" }
cause: "systemd could not execute ExecStart - here the file had no execute permission."
fix: "chmod 755 the program (or restorecon / fix the path), then systemctl enable --now app."
```

```diagnose
symptom: "After a reboot, a service that worked yesterday is not running."
steps:
  - { check: "Is it enabled?", run: "systemctl is-enabled app", look_for: "disabled" }
  - { check: "Did it fail at boot?", run: "journalctl -u app -b", look_for: "errors during startup" }
cause: "It was started with systemctl start but never enabled (or it failed at boot because a dependency was missing)."
fix: "systemctl enable --now app; if it failed, fix the cause found in the journal."
```

## Exam Focus

> [!EXAM]
> For every service the task mentions, end with `systemctl enable --now SERVICE` and check `is-active` and
> `is-enabled`. Before finishing the exam, reboot and look at `systemctl --failed`.

- "Boots into a text-mode target by default" → `systemctl set-default multi-user.target`.
- Unknown service name? `systemctl list-unit-files | grep -i keyword`.
- `journalctl -u UNIT -b` is the first stop for any service that will not start.

## Lab

Enable a web server, repair a service that fails with 203/EXEC, and change the default target - then prove it with a
reboot.

::lab[SYS-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[SYS-02]

::lab[SYS-03]

## Quiz

::quiz

## Summary

- systemd manages units; services are `.service` units and system states are `.target` units.
- Active (now) and enabled (at boot) are independent; `enable --now` sets both.
- Administrator changes go in `/etc/systemd/system` (or `systemctl edit`), followed by `daemon-reload`.
- Exit statuses of 200 and above come from systemd; 203/EXEC means the program could not be executed.
- `journalctl -u UNIT -b` gives the reason; fix the cause, not the unit.
- `get-default`/`set-default` control the boot target; `isolate` switches now; `systemd.unit=` on the kernel line chooses one boot.

## Cheat Sheet

```bash
systemctl enable --now SERVICE        # running now + at boot
systemctl disable --now SERVICE       # stopped now + not at boot
systemctl restart|reload SERVICE
systemctl status SERVICE              # Loaded: ...; enabled|disabled  Active: ...
systemctl is-active SERVICE; systemctl is-enabled SERVICE
systemctl --failed; systemctl reset-failed SERVICE
systemctl list-unit-files --type=service
systemctl edit SERVICE; systemctl daemon-reload
systemctl mask|unmask SERVICE
journalctl -u SERVICE -b              # this unit, this boot
journalctl -p err -b; journalctl -f
systemctl get-default
systemctl set-default multi-user.target
systemctl isolate rescue.target       # switch now
systemctl reboot; systemctl poweroff
ss -tlnp                              # who listens where
```
