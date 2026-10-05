---
id: systemd-paths
title: systemd paths and units
summary: Where systemd looks for unit files and in which order, drop-ins and overrides, user units, targets and their wants directories, timers, where enable and mask leave their symlinks, and the inspection commands.
order: 50
group: system
---

systemd reads [[unit|units]] from several directories, and the same file name in a higher-priority directory
**replaces** the lower one, while a [[drop-in]] directory only **adds to** it. Knowing these paths explains what
`systemctl enable`, `mask` and `edit` actually do, and where a unit you write must live to survive. The day-to-day
commands are in the [systemd cheat sheet](/cheatsheets/systemd).

## Search path and precedence (system units)

| Priority | Directory | Who writes it | Survives reboot |
|---|---|---|---|
| 1 (highest) | `/etc/systemd/system/` | **you**: your units, overrides, enable and mask symlinks | yes |
| 2 | `/run/systemd/system/` | runtime units (`systemctl --runtime`, tools) | no |
| 3 | `/run/systemd/generator/` | generators, at every boot (for example mount units built from `/etc/fstab`) | rebuilt at boot |
| 4 | `/usr/local/lib/systemd/system/` | locally installed software | yes |
| 5 (lowest) | `/usr/lib/systemd/system/` | **packages** (RPM): never edit, an update overwrites it | yes |

The exact list for your machine: `systemd-analyze unit-paths`. Which file is used and what overrides it:
`systemctl cat UNIT` (prints the path of every piece) and `systemd-delta` (lists `[OVERRIDDEN]`, `[EXTENDED]`,
`[MASKED]` units).

> [!TIP]
> `/etc/fstab` lines become units such as `mnt-data.mount` through a generator. That is why you run
> `systemctl daemon-reload` after editing `/etc/fstab`, and why `systemctl status mnt-data.mount` works.

## Changing a packaged unit

| Goal | Command | Result on disk |
|---|---|---|
| Add or change a few settings (preferred) | `systemctl edit httpd` | `/etc/systemd/system/httpd.service.d/override.conf` |
| Replace the whole unit | `systemctl edit --full httpd` | `/etc/systemd/system/httpd.service` (a full copy) |
| Drop-in by hand | write `/etc/systemd/system/httpd.service.d/10-limits.conf`, then `systemctl daemon-reload` | the file you wrote |
| Undo every local change | `systemctl revert httpd` | removes the `/etc` copies and drop-ins |
| Apply | `systemctl restart httpd` (`systemctl edit` already reloads unit files) | |

Drop-in rules:

- A drop-in needs its section header: `[Service]` before `Restart=on-failure`.
- Files in `UNIT.d/` are read in lexical order; later files win for single-value settings.
- List settings (`ExecStart=`, `Environment=`...) are **appended**. To replace `ExecStart`, clear it first: an empty
  `ExecStart=` line, then the new one.

## Where enable, disable and mask leave traces

| Command | What it creates or removes |
|---|---|
| `systemctl enable httpd` | symlink `/etc/systemd/system/multi-user.target.wants/httpd.service` → `/usr/lib/systemd/system/httpd.service` (the target comes from `WantedBy=` in `[Install]`) |
| `systemctl enable backup-etc.timer` | symlink in `/etc/systemd/system/timers.target.wants/` |
| `systemctl disable httpd` | removes those symlinks |
| `systemctl mask kdump` | symlink `/etc/systemd/system/kdump.service` → `/dev/null` (cannot start, even manually) |
| `systemctl unmask kdump` | removes the `/dev/null` symlink |
| `systemctl set-default multi-user.target` | symlink `/etc/systemd/system/default.target` → `multi-user.target` |
| Packaged dependencies | `/usr/lib/systemd/system/TARGET.wants/` (not changed by `disable`) |

> [!WARNING]
> `systemctl is-enabled` answers `static` for units without an `[Install]` section (they are started by something
> else) and `masked` for masked ones. A unit that is **enabled but not started** is not running now:
> `enable --now` does both.

## Targets

| Target | Purpose | Old runlevel |
|---|---|---|
| `poweroff.target` | shut down | 0 |
| `rescue.target` | single user, root password, local file systems mounted | 1 |
| `multi-user.target` | normal server boot, text logins, network | 3 |
| `graphical.target` | `multi-user.target` plus a display manager | 5 |
| `reboot.target` | reboot | 6 |
| `emergency.target` | root shell, root file system read-only, almost nothing started | - |
| `timers.target`, `sockets.target`, `network-online.target` | grouping points other units hook into | - |

| Look-up | Command |
|---|---|
| Default target | `systemctl get-default` |
| What a target pulls in | `systemctl list-dependencies multi-user.target` |
| What needs a unit (reverse) | `systemctl list-dependencies --reverse nfs-server.service` |
| Switch now | `systemctl isolate multi-user.target` |
| One boot only | add `systemd.unit=rescue.target` to the kernel line in GRUB |

## Timers

| Item | Where / how |
|---|---|
| Your timer and its service | `/etc/systemd/system/NAME.timer` + `NAME.service` (same base name, or `Unit=` in `[Timer]`) |
| Enable | `systemctl enable --now NAME.timer` (enable the **timer**, not the service) |
| All timers, next run | `systemctl list-timers --all` |
| Check a calendar expression | `systemd-analyze calendar 'Mon..Fri *-*-* 08:15:00'` |
| Packaged timers | `/usr/lib/systemd/system/*.timer` (for example `logrotate.timer`, `dnf-makecache.timer`) |

## User units

| Item | Where / how |
|---|---|
| A user's own units | `~/.config/systemd/user/` |
| For all users, by the admin | `/etc/systemd/user/` |
| Packaged | `/usr/lib/systemd/user/` |
| Manage them (as that user, in a real login session) | `systemctl --user daemon-reload; systemctl --user enable --now NAME` |
| Keep them running without a login, start them at boot | `loginctl enable-linger USER` (check: `ls /var/lib/systemd/linger/`) |

> [!NOTE]
> `systemctl --user` needs that user's session bus: log in as the user (`ssh maria@servera`) rather than using
> `su - maria`, which often fails with *Failed to connect to bus*.

## Inspect and analyse

| You want | Command |
|---|---|
| The unit file and all drop-ins, with paths | `systemctl cat sshd` |
| One property | `systemctl show -p FragmentPath,DropInPaths,Restart sshd` |
| Effective value of a setting | `systemctl show -p ExecStart httpd` |
| State, last log lines | `systemctl status httpd` |
| Installed unit files and their enable state | `systemctl list-unit-files --type=service` |
| Loaded units by state | `systemctl list-units --state=failed` |
| Check a unit file for errors | `systemd-analyze verify /etc/systemd/system/backup-etc.service` |
| Slowest units at boot | `systemd-analyze blame` |
| Chain that delayed boot | `systemd-analyze critical-chain` |
| Effective systemd config files | `systemd-analyze cat-config systemd/system.conf` |

Commands: [[cmd:systemctl]], [[cmd:systemd-analyze]], [[cmd:journalctl]]. Lesson:
[systemd services](/learn/systemd-services); logs of a unit: [Important logs](/reference/logs).

::lab[SYS-01]

::lab[SYS-03]
