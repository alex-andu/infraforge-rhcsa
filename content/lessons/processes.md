---
id: processes
title: Processes, signals and priorities
module: services
minutes: 40
level: foundation
summary: Find the processes that consume CPU and memory with ps and top, end them with the right signal using kill and pkill, and change scheduling priority with nice and renice.
objectives: [RUN-04, RUN-05]
skills: [processes]
commands: [ps, top, pgrep, kill, nice, uptime, free]
labs: [PROC-01, SYS-02]
terms: [exit-status, tty]
related: [systemd-services, tuning, shell-basics]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "ps(1) manual page", url: "https://man7.org/linux/man-pages/man1/ps.1.html" }
  - { title: "signal(7) manual page", url: "https://man7.org/linux/man-pages/man7/signal.7.html" }
  - { title: "sched(7) manual page - nice values", url: "https://man7.org/linux/man-pages/man7/sched.7.html" }
---

## Introduction

Every running program is a process with an ID, an owner, a parent and a share of CPU time and memory. When a server
feels slow, the administrator's first job is to find which process is responsible, decide whether it is legitimate,
and then either stop it or make it yield to more important work. The exam objectives say exactly that: *identify
CPU/memory intensive processes and kill processes* and *adjust process scheduling*. This lesson gives you the tools and,
more importantly, the order in which to use them, so you do not kill the wrong thing.

## Objectives

After this lesson you can:

- List processes with their owner, CPU and memory use, and sort them (EX200: *Identify CPU/memory intensive processes*).
- Use `top` interactively and in batch mode, and read load averages.
- Send signals with `kill`, `pkill` and `killall`, and choose between SIGTERM and SIGKILL (*kill processes*).
- Start programs with a chosen niceness and change the niceness of running processes (*Adjust process scheduling*).
- Run, suspend and resume jobs in the shell's background.

## Theory

### What a process is

A process is a running instance of a program. The kernel tracks, for each one:

- **PID** (process ID) and **PPID** (its parent's PID). systemd is PID 1, the ancestor of everything.
- **User** (UID) - permissions are checked against it.
- **State**: `R` running or runnable, `S` sleeping (waiting for an event), `D` uninterruptible sleep (usually I/O),
  `T` stopped, `Z` zombie (ended, waiting for its parent to collect the status).
- **Niceness** (`NI`, -20 to 19) and the resulting priority (`PRI`).
- **CPU** and **memory** use: `%CPU`, `%MEM`, `RSS` (resident memory in KiB) and `VSZ` (virtual size).

Services are processes started by systemd, and their life cycle belongs to systemd: if you kill a service's process,
systemd may restart it (`Restart=`), so manage services with `systemctl`. Use `kill` for ad-hoc processes and
runaway programs.

### Finding the heavy process

`ps` takes a snapshot. Two common styles and a custom one:

```console
$ ps aux | head -3                 # BSD style: USER PID %CPU %MEM VSZ RSS TTY STAT START TIME COMMAND
$ ps -ef | head -3                 # UNIX style: UID PID PPID C STIME TTY TIME CMD
$ ps -eo pid,user,ni,%cpu,%mem,comm --sort=-%cpu | head -5
```

The third form is the one to remember: you choose the columns and the sort key (`-%cpu` for highest CPU first,
`-%mem` or `-rss` for memory). `ps -u maria`, `ps -C sshd` and `pgrep -a name` narrow the list.

`top` refreshes every three seconds. The header shows uptime and **load averages** (the average number of runnable
processes over 1, 5 and 15 minutes - compare with the CPU count from `nproc`), task states, CPU split (`us` user, `sy`
system, `ni` niced, `id` idle, `wa` I/O wait) and memory. Interactive keys: `P` sort by CPU, `M` by memory, `u` filter
by user, `k` send a signal, `r` renice, `1` per-CPU view, `q` quit. `top -b -n 1` prints one snapshot for scripts.

Memory pressure shows in `free -h`: look at `available` rather than `free`, because Linux uses spare memory as cache.

### Signals

A signal is a small notification to a process. The ones you will use:

| Number | Name | Default effect | Use |
|---|---|---|---|
| 1 | SIGHUP | terminate | many daemons reload their configuration instead |
| 2 | SIGINT | terminate | what Ctrl+C sends |
| 9 | SIGKILL | kill, cannot be caught | last resort: no clean-up |
| 15 | SIGTERM | terminate | the default of `kill`: ask politely |
| 18 / 19 | SIGCONT / SIGSTOP | resume / pause | pause a process without ending it |

Always try SIGTERM first; the program can flush files and remove locks. If it is still there after a few seconds,
use SIGKILL. A process in state `D` cannot be killed until its I/O completes; a zombie is already dead and disappears
when its parent collects it (or when the parent ends).

```console
# kill 2210                 # SIGTERM to one PID
# kill -9 2210              # SIGKILL, same as kill -KILL 2210
# pkill -u guest            # every process of user guest
# pkill -x reportgen        # every process named exactly reportgen
# killall reportgen         # by name, package psmisc
# kill -l                   # list signal names and numbers
```

`pkill` and `pgrep` share the same matching options, so run `pgrep -a PATTERN` first to see exactly what will be hit.
Normal users can signal only their own processes; root can signal any.

### Scheduling priority: nice and renice

The Linux scheduler shares CPU time between runnable processes. Niceness biases that share: **-20** is the least
nice (most CPU), **19** the nicest (yields to everything else); the default is **0**. Niceness matters only when CPUs
are busy - an idle machine gives every process what it asks for.

- `nice -n 10 command` starts a command with niceness 10 (plain `nice command` uses 10).
- `renice -n 5 -p PID` changes a running process; `renice -n 5 -u maria` changes all of maria's processes.
- Normal users can only *increase* niceness (be nicer); only root can lower it or set negative values.

The `NI` column of `ps -o pid,ni,comm` and `top` shows the value; `PRI` in top is 20 + NI for normal processes.

### Jobs in the shell

A command followed by `&` runs in the background of your shell. `jobs` lists them, `fg %1` brings job 1 to the
foreground, `Ctrl+Z` stops the foreground job and `bg` resumes it in the background. Background jobs receive SIGHUP
when you log out; start long jobs with `nohup command &` or, better, as a systemd unit or a scheduled job.

## Visualize

```flow
title: From "the server is slow" to a fix
steps:
  - { title: "Measure", text: "uptime, top (P / M), free -h" }
  - { title: "Identify", text: "ps -eo pid,user,ni,%cpu,%mem,comm --sort=-%cpu | head" }
  - { title: "Decide", text: "legitimate but greedy → renice; runaway or unwanted → kill" }
  - { title: "Act", text: "renice -n 10 -p PID  |  kill PID, then kill -9 if needed" }
  - { title: "Confirm", text: "pgrep -a NAME, ps -o pid,ni,comm -p PID, top again" }
```

```layers
title: The process tree
layers:
  - { title: "systemd (PID 1)", text: "starts services and user sessions" }
  - { title: "sshd, login sessions", text: "a shell per login, on a TTY or pseudo-terminal" }
  - { title: "bash", text: "parent of the commands you run; tracks jobs" }
  - { title: "your commands", text: "inherit user, niceness and environment from the shell" }
```

## Commands

| Task | Command |
|---|---|
| Top CPU consumers | [[cmd:ps]] `ps -eo pid,user,%cpu,%mem,comm --sort=-%cpu \| head` |
| Top memory consumers | `ps -eo pid,user,rss,%mem,comm --sort=-rss \| head` |
| Live view | [[cmd:top]] `top`, then `P` / `M`; `top -b -n 1` for one snapshot |
| Find by name or user | [[cmd:pgrep]] `pgrep -a sshd`, `pgrep -l -u maria` |
| End a process | [[cmd:kill]] `kill PID`, `kill -9 PID`, `pkill -x NAME`, `pkill -u USER` |
| Start with a niceness | [[cmd:nice]] `nice -n 15 /usr/local/bin/batchjob 3600 &` |
| Change a niceness | `renice -n 10 -p PID` |
| Load and memory | [[cmd:uptime]] `uptime`, [[cmd:free]] `free -h`, `nproc` |

```console
# ps -eo pid,user,ni,%cpu,%mem,comm --sort=-%cpu | head -4
    PID USER      NI %CPU %MEM COMMAND
   2210 maria      0 99.1  0.0 reportgen
   1688 root       0  0.4  1.1 tuned
    912 root       0  0.1  0.2 sshd
# renice -n 10 -p 2210
2210 (process ID) old priority 0, new priority 10
# kill 2210 ; sleep 2 ; pgrep -a reportgen || echo gone
gone
```

## Annotated Output

```annotated
command: top -b -n 1 | head -9
output: |
  top - 10:15:02 up  2:04,  1 user,  load average: 1.97, 1.20, 0.61
  Tasks: 162 total,   2 running, 160 sleeping,   0 stopped,   0 zombie
  %Cpu(s): 49.8 us,  0.4 sy,  0.0 ni, 49.6 id,  0.0 wa,  0.0 hi,  0.2 si,  0.0 st
  MiB Mem :   3654.2 total,   2710.4 free,    521.3 used,    612.0 buff/cache
  MiB Swap:   2048.0 total,   2048.0 free,      0.0 used.   3132.9 avail Mem

      PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
     2210 maria     20   0    8292   1908   1780 R  99.7   0.1   2:04.55 reportgen
     1688 root      20   0  452376  41656  20112 S   0.3   1.1   0:01.12 tuned
notes:
  - { line: 1, text: "Load rising from 0.61 (15 min) to 1.97 (1 min): something started recently. On a 2-CPU VM that is one CPU fully busy." }
  - { line: 3, text: "`us` 49.8 with `id` 49.6: one of two CPUs is saturated by user-space work, not by I/O (`wa` is 0)." }
  - { line: 5, text: "`avail Mem` is what new programs can use without swapping - the number that matters." }
  - { line: 8, text: "State `R` and 99.7 %CPU: the hog. Owner maria, niceness 0, priority 20." }
```

## Verify

- After killing: `pgrep -a NAME` prints nothing (exit status 1), or `ps -p PID` shows no row.
- After renicing: `ps -o pid,ni,comm -p PID` shows the new `NI`.
- For a process started with nice: `ps -o ni= -C NAME`.
- For per-user cleanup: `pgrep -u USER` prints nothing.

## Common Mistakes

> [!MISTAKE]
> Killing a service's main process instead of using `systemctl stop`: systemd restarts it (or marks it failed), and
> the next reboot starts it again. Services are managed through their units.

- **Starting with `kill -9`**: the program cannot clean up, leaving lock files or half-written data.
- **`ps aux | grep name`** matches the grep itself; use `pgrep -a name`.
- **Confusing NI and PRI** in top: tasks ask for a *niceness* value; check the `NI` column.
- **Expecting a normal user to lower niceness**: only root can make a process less nice.
- **`pkill pattern` without `-x`**: matches every name *containing* the pattern.

## Why Did This Fail?

```diagnose
symptom: "You ran kill on the busy process, but a few seconds later the same program is consuming CPU again with a new PID."
steps:
  - { check: "Who is the parent?", run: "ps -o pid,ppid,user,comm -C reportgen", look_for: "a PPID of 1 or of a service process" }
  - { check: "Is it part of a unit?", run: "systemctl status <PID>", look_for: "the unit name and Restart= behaviour" }
cause: "The process belongs to a systemd service (or is restarted by a parent or a timer), so killing it only triggers a restart."
fix: "Stop and, if required, disable the unit: systemctl disable --now UNIT. Kill only ad-hoc processes."
```

## Exam Focus

> [!EXAM]
> Read whether the task wants the process **terminated** or **re-prioritised**, and to what niceness. Confirm the
> result with `pgrep` or `ps -o ni=`. Remember that processes do not survive a reboot - a grader checking a running
> process checks it before rebooting.

- "Identify the process using the most memory and save its PID" → `ps --sort=-%mem` and write only the number.
- "Run X with a niceness of 12" → `nice -n 12 X &`, not `renice` afterwards.

## Lab

Track down a runaway program, clean up a user's leftover processes, and re-prioritise two jobs.

::lab[PROC-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[SYS-02]

## Quiz

::quiz

## Summary

- `ps -eo …--sort=-%cpu` and `top` (P, M) find the heavy processes; `uptime` and `free -h` give context.
- SIGTERM (15) first, SIGKILL (9) last; `pkill`/`pgrep` match by name, user and more.
- Niceness -20…19; `nice -n N cmd` to start, `renice -n N -p PID` to change; only root lowers it.
- Services belong to systemd: manage them with `systemctl`, not `kill`.
- Background jobs: `&`, `jobs`, `fg`, `bg`, `Ctrl+Z`, `nohup`.

## Cheat Sheet

```bash
ps -eo pid,user,ni,%cpu,%mem,comm --sort=-%cpu | head      # or --sort=-%mem / -rss
top        # P cpu, M mem, k kill, r renice, u user, 1 per-cpu, q quit ; top -b -n 1
pgrep -a NAME ; pgrep -l -u USER ; pidof NAME
kill PID ; kill -15 PID ; kill -9 PID ; pkill -x NAME ; pkill -u USER ; killall NAME ; kill -l
nice -n 10 CMD & ; renice -n 5 -p PID ; renice -n 5 -u USER ; ps -o pid,ni,comm -p PID
uptime ; nproc ; free -h ; jobs ; fg %1 ; bg ; nohup CMD &
```
