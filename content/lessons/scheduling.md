---
id: scheduling
title: at, cron and systemd timers
module: services
minutes: 45
level: foundation
summary: Schedule one-off jobs with at, recurring jobs with user and system crontabs, and calendar or boot-relative jobs with systemd timer units - and verify each one without waiting for it to run.
objectives: [DEPLOY-01]
skills: [scheduling]
commands: [crontab, at, systemctl, systemd-analyze, logger]
labs: [SCHED-01, SCHED-02, SYS-03]
terms: [unit, enabled-unit, systemd, journal]
related: [systemd-services, scripting-automation, logs-journal]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "crontab(5) manual page", url: "https://man7.org/linux/man-pages/man5/crontab.5.html" }
  - { title: "at(1) manual page", url: "https://man7.org/linux/man-pages/man1/at.1p.html" }
  - { title: "systemd.timer(5) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html" }
  - { title: "systemd.time(7) - calendar events", url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.time.html" }
---

## Introduction

Administrators automate what must happen at a certain time: rotate a report every night, clean a temporary directory
weekly, restart something once after a maintenance window. RHEL offers three schedulers, and the exam names all three:
*Schedule tasks using at, cron and systemd timer units*. `at` runs a job once; cron repeats a job on a time pattern;
systemd timers do both, with logging, dependencies and catch-up after downtime. The skill is choosing the right one,
writing the time specification correctly, and proving it is scheduled without waiting for the clock.

## Objectives

After this lesson you can:

- Queue, list, inspect and remove one-time jobs with `at`, `atq`, `at -c` and `atrm` (EX200: *Schedule tasks using at*).
- Write user crontabs with `crontab -e` and `crontab -u`, and system jobs in `/etc/cron.d/` (*cron*).
- Create a service and timer unit pair with `OnCalendar=` or `OnBootSec=`, enable it, and check its next run (*systemd timer units*).
- Control who may use cron and at.

## Theory

### One-time jobs with at

`at` reads commands from standard input (or interactively, ending with Ctrl+D) and runs them once, as the user who
queued them, through the `atd` service:

```console
$ echo '/usr/local/bin/backup-etc' | at 23:30
job 4 at Sun Oct  4 23:30:00 2026
$ at now + 2 hours <<< 'touch /tmp/reminder'
$ at 09:00 tomorrow -f /root/job.sh        # read the commands from a file
$ atq                                       # list: number, time, queue, user
$ at -c 4 | tail -3                         # show what job 4 will run
$ atrm 4                                    # remove it
```

Time formats include `HH:MM`, `noon`, `midnight`, `teatime`, `now + N minutes|hours|days`, and dates such as
`10:00 2026-12-24`. The job inherits the current directory and most of the environment. `batch` queues a job that runs
when the load average drops. Output is mailed to the user if local mail is configured; otherwise redirect it.

A queued job belongs to the user who created it and runs with that user's rights. `atq` shows the user in the last
column; root sees everybody's jobs, other users only their own. `atd` must be enabled (`systemctl enable --now atd`),
otherwise jobs are queued but never run. Who may use `at` is decided by the access-control files described under *Access control* below.

### Recurring jobs with cron

`crond` checks every minute for jobs in:

- **user crontabs** - edited with `crontab -e`, stored in `/var/spool/cron/USER` (never edit that file directly);
- **system crontabs** - `/etc/crontab` and files in `/etc/cron.d/`, which have an extra **user** field;
- **periodic directories** - scripts in `/etc/cron.hourly/`, `/etc/cron.daily/`, `/etc/cron.weekly/`,
  `/etc/cron.monthly/`, run by anacron so that missed daily jobs still run after downtime.

A crontab line has five time fields followed by the command:

```text
# ┌ minute (0-59)
# │  ┌ hour (0-23)
# │  │ ┌ day of month (1-31)
# │  │ │ ┌ month (1-12 or jan-dec)
# │  │ │ │ ┌ day of week (0-7, 0 and 7 = Sunday, or sun-sat)
  30 2 * * *     /usr/local/bin/backup-etc
  */10 * * * *   /usr/local/bin/poll        # every 10 minutes
  0 8-17 * * 1-5 /usr/local/bin/report      # on the hour, 08-17, Monday-Friday
  15 3 1 * *     /usr/local/bin/monthly     # 03:15 on the 1st of each month
```

`*` means every value, `a-b` a range, `a,b` a list and `*/n` a step. When both day-of-month and day-of-week are
restricted, the job runs when **either** matches. As root, `crontab -u maria -e` edits maria's crontab and
`crontab -u maria -l` shows it. A `/etc/cron.d/` file has the form `30 2 * * * root /usr/local/bin/backup-etc`.

cron runs commands with a minimal environment (`PATH=/usr/bin:/bin`, the home directory as working directory), so use
absolute paths. `%` is special in crontab lines (it means newline) and must be escaped as `\%`, a classic trap when
using `date +%F` in a crontab.

### Access control

`/etc/cron.allow` and `/etc/cron.deny` control who can use `crontab`; `/etc/at.allow` and `/etc/at.deny` do the same
for `at`. If the allow file exists, only users listed in it may schedule jobs; otherwise everyone except those in the
deny file may. Root is always allowed.

| File exists | Who may schedule |
|---|---|
| `*.allow` | only the users listed in it (and root) |
| no `*.allow`, `*.deny` exists | everyone except the users listed in `*.deny` |
| neither | only root (the `at` documentation) - the default files shipped by RHEL 10, and the exact refusal message an unlisted user gets, *need real-VM verification* |

The same rules apply to `crontab` (`/etc/cron.allow`, `/etc/cron.deny`) and to `at` (`/etc/at.allow`, `/etc/at.deny`). Test with `su - USER -c 'crontab -l'`.

### systemd timers

The same job, once as a cron line and once as a timer, so that you can translate between them:

| Wish | cron (`crontab -e`) | systemd timer |
|---|---|---|
| Every day at 02:30 | `30 2 * * * /usr/local/bin/backup.sh` | `OnCalendar=*-*-* 02:30:00` |
| Weekdays at 08:00 | `0 8 * * 1-5 /usr/local/bin/report.sh` | `OnCalendar=Mon..Fri 08:00` |
| Every 15 minutes | `*/15 * * * * /usr/local/bin/poll.sh` | `OnCalendar=*:0/15` |
| Run a missed job after downtime | not possible (use anacron) | `Persistent=true` |
| Where the output goes | mail or a redirect you write | the journal: `journalctl -u backup.service` |
| Prove the schedule | `crontab -l`, `/var/log/cron` | `systemd-analyze calendar 'Mon..Fri 08:00'`, `systemctl list-timers` |


A timer unit `NAME.timer` activates a unit - by default the service `NAME.service` - at times you define. Two files
under `/etc/systemd/system/`:

```ini
# /etc/systemd/system/cleanup-tmp.service
[Unit]
Description=Remove old files from /var/tmp/app

[Service]
Type=oneshot
ExecStart=/usr/bin/find /var/tmp/app -type f -mtime +7 -delete
```

```ini
# /etc/systemd/system/cleanup-tmp.timer
[Unit]
Description=Daily cleanup of /var/tmp/app

[Timer]
OnCalendar=*-*-* 03:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

Then `systemctl daemon-reload` and `systemctl enable --now cleanup-tmp.timer` - you enable and start the **timer**,
not the service. Key options:

- `OnCalendar=` a calendar expression: `daily`, `weekly`, `Mon..Fri 08:00`, `*-*-01 03:15`, `*:0/15` (every 15
  minutes). Check any expression with `systemd-analyze calendar 'EXPR'`.
- `OnBootSec=15min` runs relative to boot; `OnUnitActiveSec=1h` repeats relative to the last activation.
- `Persistent=true` runs a missed job at the next boot (like anacron).
- `RandomizedDelaySec=` spreads jobs over time.

`systemctl list-timers` shows every timer with its next and last run. Output of the service goes to the journal:
`journalctl -u cleanup-tmp.service`. To test the job without waiting, start the service directly:
`systemctl start cleanup-tmp.service`.

### Which one to use

| Need | Tool |
|---|---|
| Run once, later | `at` |
| Simple repeating schedule, per user | `crontab -e` |
| System job with logging, dependencies, catch-up | systemd timer |
| Daily job on a machine that is often off | timer with `Persistent=true`, or `/etc/cron.daily/` (anacron) |

If a task names the tool, use that tool - a cron job does not satisfy a request for a timer unit. Graders inspect
the place each tool stores its jobs: the user's crontab, the at queue, or the timer unit and its enablement. A job
that does the right thing from the wrong scheduler, or from the right scheduler as the wrong user, is marked wrong.
Timers can also be per-user (`systemctl --user` with units in `~/.config/systemd/user/`), but unless a task says so,
create system timers as root.

## Visualize

```flow
title: Timer unit from zero to scheduled
steps:
  - { title: "Service", text: "NAME.service with Type=oneshot and ExecStart=" }
  - { title: "Timer", text: "NAME.timer with OnCalendar= and WantedBy=timers.target" }
  - { title: "Load", text: "systemctl daemon-reload" }
  - { title: "Enable", text: "systemctl enable --now NAME.timer" }
  - { title: "Verify", text: "systemctl list-timers NAME.timer ; systemctl start NAME.service once" }
```

```layers
title: Where scheduled jobs live
layers:
  - { title: "/var/spool/at/", text: "queued one-time jobs (atd)" }
  - { title: "/var/spool/cron/USER", text: "user crontabs - edit with crontab -e" }
  - { title: "/etc/crontab, /etc/cron.d/", text: "system crontabs with a user field" }
  - { title: "/etc/cron.{hourly,daily,weekly,monthly}/", text: "scripts run by anacron" }
  - { title: "/etc/systemd/system/*.timer", text: "timer units and the services they start" }
```

## Commands

| Task | Command |
|---|---|
| One-time job | `echo 'CMD' \| at 23:30`, `at now + 2 hours` |
| List / inspect / remove at jobs | `atq`, `at -c N`, `atrm N` |
| Edit / list a user's crontab | [[cmd:crontab]] `crontab -e`, `crontab -l -u maria` |
| Edit another user's crontab | `crontab -u maria -e` |
| List timers | [[cmd:systemctl]] `systemctl list-timers --all` |
| Enable a timer | `systemctl enable --now NAME.timer` |
| Check a calendar expression | [[cmd:systemd-analyze]] `systemd-analyze calendar 'Mon..Fri 08:15'` |
| Run the job once now | `systemctl start NAME.service` |
| Log from a job | [[cmd:logger]] `logger -t backup "done"` |

```console
# crontab -u maria -l
15 8 * * 1-5 /usr/bin/logger -t maria-check "workday check"
# systemctl list-timers cleanup-tmp.timer
NEXT                        LEFT     LAST PASSED UNIT              ACTIVATES
Mon 2026-10-05 03:00:00 UTC 16h left -    -      cleanup-tmp.timer cleanup-tmp.service
# atq
5	Sun Oct  4 13:15:00 2026 a root
```

## Annotated Output

```annotated
command: systemd-analyze calendar 'Mon..Fri 08:15'
output: |
    Original form: Mon..Fri 08:15
  Normalized form: Mon..Fri *-*-* 08:15:00
      Next elapse: Mon 2026-10-05 08:15:00 UTC
         From now: 21h left
notes:
  - { line: 1, text: "What you typed. If the expression is invalid, systemd-analyze says so here and the timer would refuse to load." }
  - { line: 2, text: "The full form: weekday range, any year-month-day, time with seconds. This is what `systemctl show NAME.timer` reports." }
  - { line: 3, text: "The next time it would fire - the quickest proof that the schedule means what the task asks." }
```

## Verify

- at: `atq` lists the job and `at -c N | tail` shows the command; `systemctl is-active atd`.
- cron: `crontab -l -u USER` shows the exact line; `systemctl is-enabled crond`.
- Timer: `systemctl is-enabled NAME.timer` and `is-active` (`active (waiting)`), `systemctl list-timers` shows the next run.
- Run the job once by hand (the command, or `systemctl start NAME.service`) and check its effect and `journalctl -u NAME.service`.

## Common Mistakes

> [!MISTAKE]
> Enabling the service instead of the timer: `systemctl enable cleanup-tmp.service` does nothing useful for a
> oneshot job without an `[Install]` section, and the schedule never starts. Enable and start `NAME.timer`.

- **Field order in cron**: minute comes first. `8 15 * * *` is 15:08, not 08:15.
- **Unescaped `%`** in a crontab command: everything after it becomes standard input.
- **Editing `/var/spool/cron/USER` directly**: use `crontab -e` or `crontab -u USER -e`.
- **Adding a user field in a user crontab** (or forgetting it in `/etc/cron.d/`).
- **Forgetting `daemon-reload`** after creating or editing unit files.
- **atd or crond not running**: jobs are queued but nothing runs them.

## Why Did This Fail?

```diagnose
symptom: "systemctl enable --now report.timer prints: Failed to start report.timer: Unit report.timer has a bad unit file setting."
steps:
  - { check: "What does systemd say?", run: "systemctl status report.timer; journalctl -u report.timer -n 5", look_for: "Failed to parse calendar specification" }
  - { check: "Test the expression", run: "systemd-analyze calendar \"$(systemctl show -p TimersCalendar --value report.timer)\"", look_for: "an error such as 'Failed to parse'" }
cause: "OnCalendar= contains an invalid expression, for example cron syntax such as '30 2 * * *'."
fix: "Write a systemd calendar expression (OnCalendar=*-*-* 02:30:00), test it with systemd-analyze calendar, then daemon-reload and enable --now."
```

## Exam Focus

> [!EXAM]
> Use exactly the tool, user and time the task gives. For cron, read the time twice (minute, then hour) and check with
> `crontab -l -u USER`. For a timer, enable the `.timer` and check `systemctl list-timers`. Scheduled jobs and enabled
> timers survive reboots; make sure crond, atd and the timer are enabled.

- A task saying "as user maria" means maria's crontab, not root's crontab with `su`.
- If asked for a job "every 5 minutes", that is `*/5 * * * *` or `OnCalendar=*:0/5`.

## Lab

Schedule a recurring job for a user, queue a one-time job, and build a timer unit for a nightly cleanup.

::lab[SCHED-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[SYS-03]

## Quiz

::quiz

## Summary

- `at` runs once (`atq`, `at -c`, `atrm`), cron repeats (`crontab -e`, five time fields), timers do both with logging.
- User crontabs have no user field; `/etc/crontab` and `/etc/cron.d/` do.
- A timer needs a service, `OnCalendar=`/`OnBootSec=`, `WantedBy=timers.target`, `daemon-reload` and `enable --now NAME.timer`.
- `systemd-analyze calendar` and `systemctl list-timers` prove the schedule; `cron.allow`/`at.allow` restrict users.

## Cheat Sheet

```bash
echo 'CMD' | at 23:30 ; at now + 2 hours ; atq ; at -c N ; atrm N
crontab -e ; crontab -l ; crontab -u maria -e ; crontab -u maria -l ; crontab -r
# m h dom mon dow command      */5 * * * *    0 8-17 * * 1-5    30 2 1 * *
/etc/cron.d/job:  30 2 * * * root /usr/local/bin/backup-etc
# NAME.timer: [Timer] OnCalendar=*-*-* 03:00:00  Persistent=true  [Install] WantedBy=timers.target
systemctl daemon-reload ; systemctl enable --now NAME.timer ; systemctl list-timers
systemd-analyze calendar 'Mon..Fri 08:15' ; systemctl start NAME.service ; journalctl -u NAME.service
```
