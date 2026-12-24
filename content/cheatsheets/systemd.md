---
id: systemd
title: systemd and running systems
summary: Processes, signals and nice values, systemd units and targets, tuned profiles, cron, at and timers, and chrony - what to type, how to check it, and what survives a reboot.
order: 4
modules: [services]
objectives: [RUN-01, RUN-04, RUN-05, RUN-06, RUN-09, DEPLOY-01, DEPLOY-02, DEPLOY-03, DEPLOY-04, NET-03]
commands: [systemctl, journalctl, ps, top, pgrep, kill, nice, uptime, free, tuned-adm, crontab, systemd-analyze, chronyc, timedatectl, date]
---

## Do it

### Find heavy processes

| Task | Command |
|---|---|
| Top CPU consumers | `ps -eo pid,user,ni,%cpu,%mem,comm --sort=-%cpu \| head` |
| Top memory consumers | `ps -eo pid,user,rss,%mem,comm --sort=-%mem \| head` |
| Interactive view | `top` (`P` cpu, `M` memory, `k` kill, `r` renice, `u` user, `q` quit) |
| One snapshot for a file | `top -b -n 1 > /root/top.txt` |
| Load vs number of CPUs, memory | `uptime; nproc; free -h` |
| PIDs by name / by user | `pgrep -a httpd; pgrep -l -u maria` |

### Signals

| Task | Command |
|---|---|
| Ask nicely (SIGTERM, 15) | `kill 4321` |
| Force (SIGKILL, 9), last resort | `kill -9 4321` |
| Reload configuration (SIGHUP) | `kill -HUP 4321` |
| By exact name / all of a user's processes | `pkill -x stress-ng; pkill -u maria` |
| List signal names | `kill -l` |

### Priority (nice -20 ... 19, default 0, higher = nicer)

| Task | Command |
|---|---|
| Start with a nice value | `nice -n 10 tar -czf /root/home.tar.gz /home &` |
| Change a running process | `renice -n 15 -p 4321` |
| All processes of a user | `renice -n 5 -u maria` |
| Raise priority (negative: root only) | `renice -n -5 -p 4321` |
| Read it back | `ps -o pid,ni,pri,comm -p 4321` |

### Services (units)

| Task | Command |
|---|---|
| Running now AND at every boot | `systemctl enable --now httpd` |
| Stopped now AND not at boot | `systemctl disable --now kdump` |
| Start / stop / restart / reload | `systemctl restart chronyd; systemctl reload sshd` |
| State in one word (scripts, checks) | `systemctl is-active httpd; systemctl is-enabled httpd` |
| Full status with last log lines | `systemctl status httpd` |
| Forbid starting it at all / allow again | `systemctl mask --now kdump; systemctl unmask kdump` |
| What failed / clear the failed state | `systemctl --failed; systemctl reset-failed httpd` |
| Running services / installed unit files | `systemctl list-units --type=service --state=running; systemctl list-unit-files --type=service` |
| Read the unit and its drop-ins | `systemctl cat httpd` |
| Override settings (drop-in) | `systemctl edit httpd` (writes `/etc/systemd/system/httpd.service.d/override.conf`) |
| Reload unit files after editing | `systemctl daemon-reload` |
| Who listens on which port | `ss -tlnp` |

### Targets

| Task | Command |
|---|---|
| Default boot target | `systemctl get-default` |
| Text mode / graphical at every boot | `systemctl set-default multi-user.target; systemctl set-default graphical.target` |
| Switch now, without reboot | `systemctl isolate multi-user.target` |
| Reboot / power off | `systemctl reboot; systemctl poweroff` |

### Tuning profiles (tuned)

| Task | Command |
|---|---|
| Service running and enabled | `systemctl enable --now tuned` |
| Available / active / recommended | `tuned-adm list; tuned-adm active; tuned-adm recommend` |
| Apply a profile | `tuned-adm profile virtual-guest` |
| Apply the recommended profile | `tuned-adm profile "$(tuned-adm recommend)"` |
| Is the system tuned as the profile says | `tuned-adm verify` |

### cron

| Task | Command |
|---|---|
| Edit / list a user's crontab (as root) | `crontab -u maria -e; crontab -u maria -l` |
| Your own crontab | `crontab -e; crontab -l` |
| System job with a user field | `echo '30 2 * * * root /usr/local/bin/backup-etc' > /etc/cron.d/backup-etc` |
| Allow / deny users | `/etc/cron.allow`, `/etc/cron.deny` |

| Field | min | hour | day of month | month | day of week (0/7 = Sun) |
|---|---|---|---|---|---|
| Every 5 minutes | `*/5` | `*` | `*` | `*` | `*` |
| 08:00-17:00 on the hour, Mon-Fri | `0` | `8-17` | `*` | `*` | `1-5` |
| 02:30 on the 1st of each month | `30` | `2` | `1` | `*` | `*` |
| 23:45 every Sunday | `45` | `23` | `*` | `*` | `0` |

### at (one-off jobs)

| Task | Command |
|---|---|
| Package and daemon | `dnf install -y at; systemctl enable --now atd` |
| Run once at a time / relative | `echo '/usr/local/bin/report.sh' \| at 23:30; echo 'df -h > /root/df.txt' \| at now + 2 hours` |
| List / show / remove | `atq; at -c 3; atrm 3` |

### systemd timers

```bash
cat > /etc/systemd/system/backup-etc.service <<'EOF'
[Unit]
Description=Back up /etc

[Service]
Type=oneshot
ExecStart=/usr/local/bin/backup-etc
EOF
cat > /etc/systemd/system/backup-etc.timer <<'EOF'
[Unit]
Description=Back up /etc every day at 02:30

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now backup-etc.timer        # enable the TIMER, not the service
systemd-analyze calendar 'Mon..Fri *-*-* 08:15:00'   # check an OnCalendar expression
```

Other timer forms: `OnBootSec=15min`, `OnUnitActiveSec=1h`, `OnCalendar=hourly`, `OnCalendar=Sat *-*-* 23:00:00`.

### Time (chrony)

| Task | Command |
|---|---|
| Status, time zone, NTP on/off | `timedatectl` |
| Set the time zone | `timedatectl list-timezones \| grep Bucharest; timedatectl set-timezone Europe/Bucharest` |
| Use a given server | in `/etc/chrony.conf`: `server ntp.lab.example iburst` (comment out the `pool` line if told to use only that server) |
| Apply | `systemctl enable chronyd; systemctl restart chronyd` |
| Turn NTP synchronisation on | `timedatectl set-ntp true` |
| Step the clock now if far off | `chronyc makestep` |

## Verify

| Check | Command | Look for |
|---|---|---|
| Service now and at boot | `systemctl is-active httpd; systemctl is-enabled httpd` | `active` and `enabled` |
| Why a unit failed | `systemctl status httpd; journalctl -u httpd -b` | the first error line, not the last |
| Boot target | `systemctl get-default` | `multi-user.target` (or what was asked) |
| Nice value | `ps -o pid,ni,comm -p 4321` | `NI` column |
| Process is gone | `pgrep -a stress-ng` | no output |
| Tuning | `tuned-adm active; tuned-adm verify` | `Current active profile: virtual-guest`, verification succeeded |
| crontab | `crontab -u maria -l` | the exact line, five time fields |
| at job | `atq` | job number, date, queue `a`, user |
| Timer | `systemctl list-timers backup-etc.timer` | `NEXT` in the future, `ACTIVATES backup-etc.service` |
| Job ran | `journalctl -u backup-etc.service` (timer) or `journalctl -u crond \| grep CMD` (cron) | a recent run without errors |
| Time sync | `chronyc sources -v; timedatectl` | `^*` in front of your server; `System clock synchronized: yes`, `NTP service: active` |

## Make it persistent

| Runtime only (lost at reboot) | Persistent |
|---|---|
| `systemctl start` | `systemctl enable` (symlink in `/etc/systemd/system/*.wants/`) |
| `systemctl isolate TARGET` | `systemctl set-default TARGET` |
| `kill`, `renice` on a PID | `Nice=` in a drop-in (`systemctl edit UNIT`), then restart |
| `tuned-adm profile` with tuned disabled | `tuned-adm profile` + `systemctl enable tuned` (profile kept in `/etc/tuned/active_profile`) |
| `chronyc` changes | `/etc/chrony.conf` + `systemctl enable chronyd` |
| `date -s` | NTP via chrony; time zone via `timedatectl set-timezone` (`/etc/localtime`) |

- crontabs live in `/var/spool/cron/USER`, system jobs in `/etc/cron.d/`; at jobs in `/var/spool/at/` - all on disk.
- A timer runs only if the **timer** is enabled; `Persistent=true` catches up a run missed while the machine was off.
- Units you write or override belong in `/etc/systemd/system/`; `/usr/lib/systemd/system/` belongs to packages.

## Traps

- `systemctl start` without `enable`: perfect until the reboot, then the task is lost. Use `enable --now`.
- `systemctl enable backup.service` for a timer job: the service has no `[Install]`, the timer never starts. Enable the `.timer`.
- Editing a unit under `/usr/lib/systemd/system/`: an update overwrites it. Use `systemctl edit`.
- Changed a unit file and forgot `systemctl daemon-reload`: systemd still runs the old version (it warns in `status`).
- `Unit ... is masked`: `start` and `enable` fail until `systemctl unmask`.
- `kill -9` first: no cleanup, stale locks. Send SIGTERM, wait, then SIGKILL.
- cron runs with a minimal `PATH` and no terminal: use absolute paths; escape `%` as `\%` in crontab lines.
- `/etc/cron.d/` lines need the user field; `crontab -r` deletes the whole crontab without asking.
- `isolate` is not `set-default`, and vice versa: one is now, the other is at boot.
- chrony shows `^?` (unreachable) for the server: check the name in `/etc/chrony.conf` and that `chronyd` was restarted.

## Where to look

- Man pages: `systemctl(1)`, `systemd.unit(5)`, `systemd.service(5)`, `systemd.timer(5)`, `systemd.time(7)` (OnCalendar syntax),
  `crontab(5)` (field format), `at(1)`, `ps(1)`, `kill(1)`, `nice(1)`, `renice(1)`, `tuned-adm(8)`, `chrony.conf(5)`, `chronyc(1)`.
- Files: `/etc/systemd/system/`, `/etc/crontab` (field reminder in comments), `/etc/cron.d/`, `/etc/tuned/`, `/etc/chrony.conf`.
- Glossary: [[systemd]], [[unit]], [[target]], [[default-target]], [[enabled-unit]], [[masked-unit]], [[drop-in]].
- Commands: [[cmd:systemctl]], [[cmd:ps]], [[cmd:top]], [[cmd:kill]], [[cmd:nice]], [[cmd:tuned-adm]], [[cmd:crontab]], [[cmd:systemd-analyze]], [[cmd:chronyc]], [[cmd:timedatectl]].
- Lessons: [Processes](/learn/processes), [systemd services](/learn/systemd-services), [Tuning](/learn/tuning),
  [Scheduling](/learn/scheduling), [Time synchronisation](/learn/time-sync).

::lab[PROC-02]

::lab[PROC-01]

::lab[SYS-02]

::lab[SCHED-01]

::lab[TIME-02]

::lab[SYS-03]
