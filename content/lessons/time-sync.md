---
id: time-sync
title: Time synchronisation with chrony
module: services
minutes: 35
level: foundation
summary: Configure a RHEL system as an NTP client with chronyd, point it at the servers a task specifies, set the time zone, and prove synchronisation with chronyc and timedatectl.
objectives: [DEPLOY-04]
skills: [time]
commands: [chronyc, timedatectl, systemctl, date]
labs: [TIME-01, TIME-02]
terms: [systemd, enabled-unit, firewalld-service, ntp, chronyd, stratum, rtc]
related: [systemd-services, scheduling, logs-journal]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "chrony.conf(5) manual page", url: "https://chrony-project.org/doc/latest/chrony.conf.html" }
  - { title: "chronyc(1) manual page", url: "https://chrony-project.org/doc/latest/chronyc.html" }
  - { title: "timedatectl(1) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/timedatectl.html" }
---

## Introduction

Kerberos tickets, TLS certificates, log correlation, scheduled jobs and file timestamps on shared storage all assume
that clocks agree. RHEL keeps time with **chronyd**, an NTP implementation that adjusts the clock gradually and copes
well with virtual machines and intermittent networks. The exam objective - *Configure time service clients* - means:
make this machine take its time from the server(s) given in the task, persistently, and show that it does.

## Objectives

After this lesson you can:

- Explain how chronyd, the system clock, the hardware clock and the time zone relate.
- Configure NTP sources with `server` and `pool` lines in `/etc/chrony.conf` (EX200: *Configure time service clients*).
- Restart and enable chronyd, and verify sources and synchronisation with `chronyc sources`, `chronyc tracking` and `timedatectl`.
- Set the time zone persistently.

## Theory

### Clocks and zones

The kernel keeps the **system clock** in UTC. The **hardware clock** (RTC) keeps time while the machine is off and is
normally also UTC. The **time zone** (`/etc/localtime`, a link into `/usr/share/zoneinfo/`) only changes how times
are displayed; changing the zone never changes the actual clock. That is why logs from servers in different zones still
line up when compared in UTC.

`timedatectl` shows all of this in one place:

```console
$ timedatectl
               Local time: Sun 2026-10-04 13:15:02 EEST
           Universal time: Sun 2026-10-04 10:15:02 UTC
                 RTC time: Sun 2026-10-04 10:15:02
                Time zone: Europe/Bucharest (EEST, +0300)
System clock synchronized: yes
              NTP service: active
          RTC in local TZ: no
```

`timedatectl set-timezone Europe/Bucharest` changes the zone persistently; `timedatectl list-timezones` lists valid
names. `timedatectl set-ntp true` enables and starts chronyd.

### chronyd and chrony.conf

chronyd reads `/etc/chrony.conf` (and files included from it). The lines that matter for a client:

```text
# Use public servers from the pool.ntp.org project.
pool 2.rhel.pool.ntp.org iburst
# or specific servers:
server ntp1.example.com iburst
server 192.0.2.10 iburst prefer

driftfile /var/lib/chrony/drift
makestep 1.0 3
rtcsync
```

- `server NAME|IP` names one NTP server; `pool NAME` names a DNS name that resolves to several servers.
- `iburst` sends a quick burst of requests at start-up so the first synchronisation takes seconds instead of minutes.
- `prefer` favours one source when several are good.
- `makestep 1.0 3` allows chronyd to *step* the clock (jump) if it is off by more than one second during the first
  three updates; afterwards it only *slews* (speeds up or slows down slightly) so that time never runs backwards.
- `rtcsync` copies the system time to the RTC periodically.

When a task says "use classroom.example.com as the time source", replace or comment out the default `pool` line and
add `server classroom.example.com iburst`. Then restart chronyd - it does not reread its configuration on its own -
and make sure it is enabled:

```console
# vim /etc/chrony.conf
# systemctl restart chronyd
# systemctl enable chronyd
```

The NTP client needs no firewall change (outgoing traffic is allowed). A machine acting as an NTP **server** needs
`allow` lines in chrony.conf and the `ntp` service open in firewalld - useful to know, though the objective is the
client side.

### Reading chronyc

`chronyc sources -v` lists the configured sources with a two-character state prefix:

| Prefix | Meaning |
|---|---|
| `^*` | the source chronyd is currently synchronised to |
| `^+` | acceptable source, combined with the selected one |
| `^-` | acceptable but not combined |
| `^?` | unreachable or not yet validated |
| `^x` | considered a false ticker (disagrees with others) |

The `Reach` column is an octal register of the last eight polls: `377` means all eight answered. Right after a
restart it climbs from `1` to `3`, `7`, `17` … so wait a few polls (or check again after `iburst`'s quick burst).

The other columns of the same table, using one line as an example:

```text
MS Name/IP address         Stratum Poll Reach LastRx Last sample
^* 172.25.10.12                  8   6   377    41   +12us[ +25us] +/-  230us
```

| Column | Meaning |
|---|---|
| `MS` | **M**ode (`^` server, `=` peer, `#` local clock) and **S**tate (the symbol from the table above) |
| `Stratum` | distance from a reference clock; this server serves its own clock at stratum 8 |
| `Poll` | log2 of the polling interval: 6 means every 2^6 = 64 seconds |
| `Reach` | octal history of the last eight polls; `0` means none were answered |
| `LastRx` | seconds since the last good answer; a value that keeps growing means polls are lost |
| `Last sample` | offset between local and server time, with the error bound after `+/-` |

Which symptom means which layer:

| Symptom | Layer | First command |
|---|---|---|
| `chronyc: Cannot talk to daemon` | chronyd is not running | `systemctl status chronyd` |
| source `^?`, `Reach 0`, stays that way | name, route, firewall or wrong server | `getent hosts NAME`, `ping`, `chronyc -n sources` |
| source `^?`, `Reach` rising 1, 3, 7 | normal, validating | wait 30 seconds |
| `timedatectl`: `NTP service: inactive` | the client was switched off | `timedatectl set-ntp true` |
| `timedatectl`: `RTC in local TZ: yes` | hardware clock in local time | `timedatectl set-local-rtc 0` |
| time correct but wrong zone shown | zone, not clock | `timedatectl set-timezone ZONE` |

`chronyc tracking` summarises the selected source, the stratum, and the current offset ("System time : 0.000012 seconds
fast of NTP time"). `chronyc makestep` forces an immediate step - handy after a big manual time change.

### Several sources and name resolution

A client normally lists two or more servers so that one failure does not leave it without time; with three or more,
chronyd can also out-vote a server that reports a wrong time. When a task names a host name rather than an IP
address, the name must resolve on the client (`getent hosts NAME`), through DNS or `/etc/hosts`. chronyd resolves
names when it starts and retries later if resolution fails, so a fixed `/etc/hosts` entry also needs a chronyd restart
to take effect quickly.

### The hardware clock

At boot the kernel initialises the system clock from the RTC, and chronyd then corrects it. With `rtcsync` the kernel
copies the corrected time back to the RTC every eleven minutes. `hwclock --show` reads the RTC directly, and
`timedatectl set-local-rtc 0` keeps it in UTC - the right choice on servers. Keeping the RTC in local time is only
for machines that also boot Windows, and it causes trouble at every daylight-saving change.

### When synchronisation does not happen

Work from the bottom up: is chronyd running (`systemctl status chronyd`)? Does the source resolve and answer
(`chronyc sources`, `Reach` not 0)? Is something blocking UDP port 123 on the server side? Is another time daemon
running? On virtual machines, also check that the hypervisor is not fighting chronyd by setting the clock itself.

## Visualize

```flow
title: Point a client at a new time server
steps:
  - { title: "Edit", text: "/etc/chrony.conf: remove the pool line, add server NAME iburst" }
  - { title: "Apply", text: "systemctl restart chronyd ; systemctl enable chronyd" }
  - { title: "Watch", text: "chronyc sources -v → ^* NAME, Reach rising to 377" }
  - { title: "Confirm", text: "timedatectl → System clock synchronized: yes" }
```

```layers
title: Time on a RHEL system
layers:
  - { title: "Time zone", text: "/etc/localtime - display only (timedatectl set-timezone)" }
  - { title: "System clock", text: "kernel time in UTC, disciplined by chronyd" }
  - { title: "chronyd", text: "polls NTP sources from /etc/chrony.conf, slews or steps the clock" }
  - { title: "Hardware clock (RTC)", text: "keeps time while powered off; rtcsync keeps it aligned" }
```

## Commands

| Task | Command |
|---|---|
| Overview | [[cmd:timedatectl]] `timedatectl` |
| Set the time zone | `timedatectl set-timezone Europe/Bucharest` |
| Enable NTP (chronyd) | `timedatectl set-ntp true` or `systemctl enable --now chronyd` |
| Configure sources | `/etc/chrony.conf`: `server NAME iburst` |
| Apply configuration | [[cmd:systemctl]] `systemctl restart chronyd` |
| Sources and their state | [[cmd:chronyc]] `chronyc sources -v` |
| Offset and selected source | `chronyc tracking` |
| Display the date | [[cmd:date]] `date`, `date -u` |

```console
# grep -E '^(server|pool)' /etc/chrony.conf
server 172.25.10.12 iburst
# systemctl restart chronyd ; sleep 10 ; chronyc sources
MS Name/IP address         Stratum Poll Reach LastRx Last sample
===============================================================================
^* 172.25.10.12                  8   6    17     5   +12us[  +40us] +/-  210us
```

## Annotated Output

```annotated
command: chronyc tracking
output: |
  Reference ID    : AC190A0C (172.25.10.12)
  Stratum         : 9
  System time     : 0.000012048 seconds fast of NTP time
  Last offset     : +0.000008131 seconds
  Leap status     : Normal
notes:
  - { line: 1, text: "The selected source. `Reference ID : 7F7F0101 ()` or `00000000` means chronyd is not synchronised to anything." }
  - { line: 2, text: "One more than the server's stratum (the lab server serves its local clock at stratum 8)." }
  - { line: 3, text: "The remaining difference that chronyd is slewing away - microseconds is healthy." }
  - { line: 5, text: "`Not synchronised` here means no usable source yet." }
```

## Verify

- `grep -E '^(server|pool)' /etc/chrony.conf` shows exactly the requested source(s).
- `systemctl is-active chronyd` and `systemctl is-enabled chronyd` both succeed.
- `chronyc sources` shows the source with `^*` (or at least `^+`/`^-`) and a non-zero `Reach`.
- `timedatectl` shows the requested time zone and `System clock synchronized: yes`.

## Common Mistakes

> [!MISTAKE]
> Editing chrony.conf and not restarting chronyd. `chronyc sources` keeps showing the old pool, and the configuration
> only takes effect at the next boot - after the grader already looked.

- **Leaving the default `pool` line** when the task says to use a specific server only.
- **Changing the clock with `date -s`** instead of fixing the source: chronyd will step or slew it again.
- **Setting the zone by editing files** in `/etc/` by hand instead of `timedatectl set-timezone`.
- **Judging immediately after restart**: a `^?` source with `Reach 0` for the first few seconds is normal; wait for a poll.
- **Typos in the server name**: `chronyc sources` then shows `^?` forever - compare with the task text character by character.

## Why Did This Fail?

```diagnose
symptom: "chronyc sources shows the requested server with ^? and Reach 0 even a minute after restarting chronyd."
steps:
  - { check: "Does the name resolve?", run: "getent hosts classroom.example.com", look_for: "an address - nothing means a DNS or /etc/hosts problem" }
  - { check: "Is the server reachable on NTP?", run: "chronyc -n sources; journalctl -u chronyd -n 20", look_for: "Could not resolve, or no response from the server" }
  - { check: "Is the configuration what you think?", run: "grep -E '^(server|pool)' /etc/chrony.conf", look_for: "a typo or a leftover line" }
cause: "The server name is wrong or does not resolve, or the server does not answer NTP (server-side firewall or allow rules)."
fix: "Correct the server line, fix name resolution if needed, restart chronyd and watch Reach increase."
```

## Exam Focus

> [!EXAM]
> Configure the exact server from the task in `/etc/chrony.conf`, restart **and** enable chronyd, then show `^*` in
> `chronyc sources`. If the task also mentions a time zone, set it with `timedatectl set-timezone`.

- Both settings are persistent by nature; the grader checks the configuration file and the service state after reboot.

## Lab

Point a server at the lab's own NTP server, remove the default pool, and fix its time zone.

::lab[TIME-01]

Then a troubleshooting lab where the clock is wrong for several reasons at once:

::lab[TIME-02]

## Quiz

::quiz

## Summary

- The clock runs in UTC; the time zone only changes display (`timedatectl set-timezone`).
- `/etc/chrony.conf`: `server NAME iburst` or `pool NAME iburst`; restart and enable chronyd after changes.
- `chronyc sources` (`^*` selected, `Reach` 377 healthy) and `chronyc tracking` show synchronisation.
- `timedatectl` summarises zone, NTP service and "System clock synchronized".

## Cheat Sheet

```bash
timedatectl ; timedatectl list-timezones | grep Bucharest ; timedatectl set-timezone Europe/Bucharest
vim /etc/chrony.conf        # server ntp.example.com iburst   (comment the default pool line)
systemctl restart chronyd ; systemctl enable chronyd ; timedatectl set-ntp true
chronyc sources -v ; chronyc tracking ; chronyc makestep
grep -E '^(server|pool)' /etc/chrony.conf ; journalctl -u chronyd -n 20
```
