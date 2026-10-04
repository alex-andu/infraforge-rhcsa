---
id: tuning
title: Tuning profiles with tuned
module: services
minutes: 30
level: foundation
summary: Use the tuned daemon and tuned-adm to list, recommend, apply and verify tuning profiles, keep the choice across reboots, and understand what a profile changes and where custom profiles live.
objectives: [RUN-06]
skills: [tuning]
commands: [tuned-adm, systemctl]
labs: [TUNE-01]
terms: [systemd, enabled-unit, unit]
related: [processes, systemd-services]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "tuned-adm(8) manual page", url: "https://man7.org/linux/man-pages/man8/tuned-adm.8.html" }
  - { title: "tuned.conf(5) manual page", url: "https://man7.org/linux/man-pages/man5/tuned.conf.5.html" }
  - { title: "TuneD project", url: "https://tuned-project.org/" }
---

## Introduction

A database server, a laptop and a virtual machine want different kernel settings: how aggressively the CPU saves
power, how the disk scheduler orders requests, how readily memory is swapped. Setting dozens of `sysctl` values and
device options by hand is error-prone, so RHEL ships **tuned**, a daemon that applies a named collection of settings -
a *profile* - and keeps it applied. The exam objective is short (*Manage tuning profiles*), and the commands are few,
but the details that cost points are persistence and the state of the tuned service itself.

## Objectives

After this lesson you can:

- Check that the tuned service is running and enabled.
- List the available profiles, see the active one and the recommended one (EX200: *Manage tuning profiles*).
- Apply a profile so that it persists across reboots, and verify that its settings are in effect.
- Recognise where profiles are stored and how a custom profile builds on an existing one.

## Theory

### The daemon and the tool

`tuned` is a systemd service (`tuned.service`). At start-up it reads the profile name saved in
`/etc/tuned/active_profile` and applies it. `tuned-adm` is the command-line client that talks to the daemon:

```console
# systemctl is-active tuned; systemctl is-enabled tuned
active
enabled
# tuned-adm active
Current active profile: virtual-guest
# tuned-adm recommend
virtual-guest
```

If the service is stopped, `tuned-adm active` reports that no daemon is running, and nothing you select is applied.
If the service is disabled, your profile is saved but not applied after the next reboot. So a complete answer to
"apply profile X" is: tuned enabled and running, and X active.

### Profiles

A profile is a directory containing `tuned.conf`. Profiles shipped with the package live in `/usr/lib/tuned/` (on
recent releases `/usr/lib/tuned/profiles/`); your own go in `/etc/tuned/` (or `/etc/tuned/profiles/`), where a
profile with the same name overrides the shipped one. Common profiles:

| Profile | Intent |
|---|---|
| `balanced` | Compromise between performance and power saving (desktops, laptops) |
| `powersave` | Maximum power saving, at the cost of latency |
| `throughput-performance` | Servers that need throughput: CPU governor performance, disk read-ahead |
| `latency-performance` | Low latency at the cost of power |
| `network-latency`, `network-throughput` | Further network-specific tuning |
| `virtual-guest` | Throughput profile adapted to virtual machines |
| `virtual-host` | Hypervisors running many guests |

`tuned-adm list` shows all of them with a one-line description and the active one at the end. `tuned-adm recommend`
inspects the system (virtualisation, hardware) and prints the profile it would choose - on a KVM guest that is
`virtual-guest`.

### Applying and verifying

`tuned-adm profile NAME` switches immediately and writes NAME to `/etc/tuned/active_profile`, so it persists as long
as the service is enabled. Several profiles can be merged: `tuned-adm profile virtual-guest powersave` applies both,
the later one winning where they conflict. `tuned-adm profile_info NAME` shows the description and settings.

`tuned-adm verify` compares the current system with the profile and reports whether everything is applied; details go
to `/var/log/tuned/tuned.log`. `tuned-adm off` stops tuning altogether (the service keeps running but applies
nothing) - rarely what a task wants.

There are two selection modes. In **auto** mode tuned uses its recommendation; once you choose a profile explicitly,
the mode becomes **manual** and your choice sticks. `tuned-adm auto_profile` returns to automatic selection, and
`/etc/tuned/profile_mode` records which mode is in force.

### What a profile changes

A profile's `tuned.conf` is an INI file with sections for *plugins*:

```ini
[main]
summary=Example: throughput tuning plus a lower swappiness
include=throughput-performance

[sysctl]
vm.swappiness=10

[disk]
readahead=>4096
```

`include=` inherits a whole profile and then overrides individual values. Plugins exist for `cpu` (governor, energy
bias), `disk` (scheduler, read-ahead), `sysctl`, `vm` (transparent huge pages), `net`, `bootloader` (kernel
arguments) and more. Some plugins are *dynamic*: they adjust settings as load changes, if dynamic tuning is enabled in
`/etc/tuned/tuned-main.conf`.

To create a custom profile, make a directory under `/etc/tuned/` with a `tuned.conf`, then select it like any other
profile. The exam objective asks you to *manage* profiles; writing one is useful knowledge, not usually required.

### Choosing a profile for a workload

When a task names the profile, use exactly that name. When it describes a situation instead, map the description to
the intent of the profiles: "a file server that must move as much data as possible" points to
`throughput-performance`; "a trading application where response time matters more than power" to
`latency-performance`; "a laptop on battery" to `powersave`; "a virtual machine" to `virtual-guest`; "the hypervisor
itself" to `virtual-host`. If the wording is "the recommended profile" or "the default profile for this system", the
answer is whatever `tuned-adm recommend` prints, even if you would personally choose differently.

Before and after a change you can observe the effect on a few settings that profiles commonly touch:
`cat /sys/kernel/mm/transparent_hugepage/enabled`, `sysctl vm.swappiness vm.dirty_ratio`, and on physical hardware
`cpupower frequency-info` for the CPU governor. On virtual machines many CPU and power settings are controlled by the
hypervisor, so the visible difference between profiles is smaller - another reason to rely on `tuned-adm verify`.

### tuned and other tuning tools

Settings applied by tuned can be overridden by later `sysctl` files or manual changes, and vice versa. Keep one owner
for each setting: if a task asks for a specific profile, do not also edit `/etc/sysctl.d/` for the same values.
Process-level priority (`nice`, `renice`) is separate: tuned affects the whole system, niceness individual processes.

## Visualize

```flow
title: Apply a tuning profile that survives a reboot
steps:
  - { title: "Service", text: "systemctl enable --now tuned" }
  - { title: "Choose", text: "tuned-adm recommend / tuned-adm list" }
  - { title: "Apply", text: "tuned-adm profile NAME (saved to /etc/tuned/active_profile)" }
  - { title: "Verify", text: "tuned-adm active ; tuned-adm verify" }
  - { title: "Persist", text: "after a reboot, tuned reads active_profile again" }
```

```layers
title: Where a profile comes from
layers:
  - { title: "/etc/tuned/active_profile", text: "the name tuned applies at start-up" }
  - { title: "/etc/tuned/NAME/tuned.conf", text: "custom profile, overrides a shipped one of the same name" }
  - { title: "/usr/lib/tuned/NAME/tuned.conf", text: "profiles shipped with the tuned package" }
  - { title: "plugins", text: "cpu, disk, sysctl, vm, net, bootloader … apply the settings" }
```

## Commands

| Task | Command |
|---|---|
| Service state | `systemctl is-active tuned; systemctl is-enabled tuned` |
| Start and enable | [[cmd:systemctl]] `systemctl enable --now tuned` |
| List profiles | [[cmd:tuned-adm]] `tuned-adm list` |
| Active profile | `tuned-adm active` |
| Recommended profile | `tuned-adm recommend` |
| Apply a profile | `tuned-adm profile throughput-performance` |
| Verify settings | `tuned-adm verify` |
| Profile details | `tuned-adm profile_info virtual-guest` |
| Back to automatic | `tuned-adm auto_profile` |

```console
# tuned-adm list | tail -4
- virtual-guest               - Optimize for running inside a virtual guest
- virtual-host                - Optimize for running KVM guests
Current active profile: powersave
# tuned-adm profile virtual-guest
# tuned-adm active
Current active profile: virtual-guest
# cat /etc/tuned/active_profile
virtual-guest
# tuned-adm verify
Verification succeeded, current system settings match the preset profile.
```

## Annotated Output

```annotated
command: tuned-adm active
output: |
  Cannot talk to TuneD daemon via DBus. Is TuneD daemon running?
  Current active profile: powersave
  Profile mode: manual
notes:
  - { line: 1, text: "The daemon is not running, so nothing is being applied right now - start it with `systemctl enable --now tuned`." }
  - { line: 2, text: "This is only the name saved in `/etc/tuned/active_profile`, not proof that the settings are in effect." }
  - { line: 3, text: "Manual mode: someone selected the profile explicitly; tuned will not switch to its recommendation." }
```

## Verify

- `systemctl is-active tuned` → `active`, and `systemctl is-enabled tuned` → `enabled`.
- `tuned-adm active` shows the requested profile without a daemon error.
- `cat /etc/tuned/active_profile` holds the same name (that is what is applied at boot).
- `tuned-adm verify` succeeds.

## Common Mistakes

> [!MISTAKE]
> Selecting the profile while tuned is stopped or disabled. The name is saved, but the settings are not applied now or
> after the reboot. Always `systemctl enable --now tuned` first.

- **Typing a profile name from memory**: use `tuned-adm list` and copy it exactly.
- **Answering "the recommended profile" with your own preference**: the task means the output of `tuned-adm recommend`.
- **Running `tuned-adm off`** to "reset" before choosing: unnecessary, and it leaves the system untuned if you stop there.
- **Editing files under `/usr/lib/tuned/`**: package updates overwrite them; copy to `/etc/tuned/` instead.

## Why Did This Fail?

```diagnose
symptom: "You applied throughput-performance, but after the reboot the grader reports the active profile as balanced (or none)."
steps:
  - { check: "Is the service enabled?", run: "systemctl is-enabled tuned", look_for: "disabled" }
  - { check: "What name is saved?", run: "cat /etc/tuned/active_profile; cat /etc/tuned/profile_mode", look_for: "the requested name and manual mode" }
cause: "tuned was disabled, so nothing applied the profile at boot; or the profile was set while the mode was auto and later replaced."
fix: "systemctl enable --now tuned; tuned-adm profile throughput-performance; tuned-adm active; then reboot and check again."
```

## Exam Focus

> [!EXAM]
> "Set the recommended profile" means: `tuned-adm recommend`, then `tuned-adm profile` with that exact name, with
> tuned enabled and running. Confirm with `tuned-adm active` - and remember the grader checks after a reboot.

- If `tuned-adm` reports that it cannot talk to the daemon, fix the service before anything else.

## Lab

Repair a system whose tuning service was switched off, record its state, and apply the recommended profile so that it
survives a reboot.

::lab[TUNE-01]

## Quiz

::quiz

## Summary

- tuned applies profiles; tuned-adm controls it. The service must be enabled and active.
- `tuned-adm list`, `active`, `recommend`, `profile NAME`, `verify`.
- The selected name is stored in `/etc/tuned/active_profile` and reapplied at boot.
- Shipped profiles live in `/usr/lib/tuned/`, custom ones in `/etc/tuned/` and can `include=` another.
- tuned tunes the system; nice/renice tune individual processes.

## Cheat Sheet

```bash
systemctl enable --now tuned
tuned-adm list ; tuned-adm active ; tuned-adm recommend
tuned-adm profile "$(tuned-adm recommend)"
tuned-adm profile throughput-performance ; tuned-adm verify
tuned-adm profile_info NAME ; tuned-adm auto_profile ; tuned-adm off
cat /etc/tuned/active_profile /etc/tuned/profile_mode
ls /usr/lib/tuned/ /etc/tuned/        # shipped vs custom profiles
```
