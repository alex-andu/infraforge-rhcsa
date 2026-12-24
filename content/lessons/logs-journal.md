---
id: logs-journal
title: Logs and a persistent journal
module: troubleshooting
minutes: 45
level: foundation
summary: Find and filter messages in the systemd journal and in the rsyslog files under /var/log, write your own messages with logger, route a facility to its own file, and make the journal persistent across reboots.
objectives: [RUN-07, RUN-08]
skills: [logs]
commands: [journalctl, logger, systemctl, tail, logrotate]
labs: [LOG-01, LOG-02, INT-16, TRB-03]
terms: [journal, persistent-journal, systemd, unit]
related: [troubleshooting-method, boot-troubleshooting, scheduling]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "journalctl(1) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/journalctl.html" }
  - { title: "journald.conf(5) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/journald.conf.html" }
  - { title: "rsyslog.conf(5) manual page", url: "https://man7.org/linux/man-pages/man5/rsyslog.conf.5.html" }
---

## Introduction

When something fails, the explanation is almost always already written down - in the journal or a log file. The
difference between guessing and knowing is the ability to find the one relevant line among thousands: by unit, by
time, by priority, by boot. The exam names two objectives here: *locate and interpret system log files and journals*
and *preserve system journals*. The first is a skill you will use in nearly every troubleshooting task; the second is a
small configuration change that is easy to get wrong.

## Objectives

After this lesson you can:

- Explain how systemd-journald and rsyslog collect messages, and where each stores them.
- Filter the journal by unit, identifier, priority, time and boot (EX200: *Locate and interpret system log files and journals*).
- Read the classic files in `/var/log` and route messages by facility and priority with rsyslog.
- Make the journal persistent so that previous boots remain available (*Preserve system journals*).

## Theory

### Two logging systems, working together

**systemd-journald** collects everything: kernel messages, early boot, the standard output and error of every
service, syslog messages and structured fields such as `_SYSTEMD_UNIT` and `_PID`. It stores them in a binary,
indexed journal that you read with `journalctl`.

**rsyslog** receives messages from journald and writes them as text files under `/var/log` according to rules in
`/etc/rsyslog.conf` and `/etc/rsyslog.d/*.conf`. On RHEL the important files are:

| File | Content |
|---|---|
| `/var/log/messages` | most system messages (info and above, except mail, authpriv, cron) |
| `/var/log/secure` | authentication and authorization: SSH logins, sudo, su |
| `/var/log/cron` | cron and anacron activity |
| `/var/log/maillog` | mail system |
| `/var/log/boot.log` | boot-time service messages |
| `/var/log/audit/audit.log` | written by auditd (SELinux denials) - not by rsyslog |
| `/var/log/httpd/`, `/var/log/tuned/` … | logs written by applications themselves |

`logrotate` (run daily by a timer) renames and compresses old files, so `messages-20261004` is an older week.

### Where the message is: a map

| Question | Command | Why there |
|---|---|---|
| Why did this service fail? | `journalctl -u UNIT -b -o cat --no-pager` | systemd stores everything the service printed |
| What happened just before the reboot? | `journalctl -b -1 -e` | needs a persistent journal |
| Who logged in or used sudo? | `journalctl -t sudo`, `/var/log/secure` | authentication messages |
| What did the kernel say (disks, drivers)? | `journalctl -k` | same as `dmesg`, but searchable by boot |
| What was denied by SELinux? | `ausearch -m AVC -ts recent` | AVC messages also appear in the journal |
| Is there noise hiding the cause? | `journalctl -p err -b` | filters by priority |

**Worked example.** `systemctl status orders-gateway` says `status=1/FAILURE`. A status below 200 means the program
ran and stopped by itself, so its own output is the answer: `journalctl -u orders-gateway -b -o cat` prints
`FATAL: data_dir /srv/orders-data does not exist`. You create the directory and start again; a new message appears
(`cannot read token file ... Permission denied`) because the program checks its prerequisites one at a time. Layered
failures are normal: after every fix, restart and read the journal again before concluding.

### Reading the journal

`journalctl` with no arguments shows everything, oldest first, in a pager. The filters you need:

```console
# journalctl -u sshd                      # one unit
# journalctl -u httpd -b                  # one unit, current boot
# journalctl -b -1 -p err                 # previous boot, priority err and worse
# journalctl --since "2026-10-04 08:00" --until "1 hour ago"
# journalctl --since today -t sudo        # by identifier (the syslog tag)
# journalctl -f                           # follow, like tail -f
# journalctl -e                           # jump to the end
# journalctl -k                           # kernel messages (like dmesg)
# journalctl _PID=1234                    # any journal field
# journalctl -n 20 --no-pager -o cat      # last 20, message text only
```

Priorities, from most to least severe: `emerg` (0), `alert` (1), `crit` (2), `err` (3), `warning` (4), `notice` (5),
`info` (6), `debug` (7). `-p err` means err *and more severe*; `-p warning..err` selects a range. Output formats
(`-o short`, `short-iso`, `verbose`, `json`, `cat`) change what is printed; `-o verbose` shows every field, which tells
you what else you can filter on. `journalctl -x` adds explanations for some messages.

`systemctl status UNIT` shows the last lines of the unit's journal - usually the fastest first look.

### Facilities, priorities and rsyslog rules

Every syslog message has a **facility** (its source: `kern`, `user`, `mail`, `daemon`, `auth`, `authpriv`, `cron`,
`local0` … `local7`) and a **priority**. An rsyslog rule is a selector and an action:

```text
*.info;mail.none;authpriv.none;cron.none    /var/log/messages
authpriv.*                                  /var/log/secure
local5.info                                 /var/log/payroll.log
```

`local5.info` means facility local5 at priority info *or higher*; `.none` excludes a facility; `*` means all. Put your
own rules in a file such as `/etc/rsyslog.d/payroll.conf` and restart rsyslog (`systemctl restart rsyslog`). Test with
`logger -p local5.info "test"` and `tail /var/log/payroll.log`.

`logger -t TAG -p FACILITY.PRIORITY MESSAGE` writes a message from the shell or a script; it appears in the journal
(`journalctl -t TAG`) and in whichever files rsyslog routes it to.

### Reading text logs efficiently

The text files are plain lines with a timestamp, host, program and message, so the tools from the essential-tools
module apply: `tail -n 50 /var/log/messages`, `tail -f /var/log/secure` while you reproduce a login problem,
`grep -i 'error\|fail' /var/log/messages | tail`, and `less +G` to open a large file at the end. Older rotated files
may be compressed; `zgrep` and `zless` read them directly. Only root can read most files in `/var/log`, and members of
the group that owns a file (for example `adm` or `wheel` on some systems) only where its mode allows.

### Rotating log files with logrotate

Text logs grow forever unless something rotates them. `logrotate` is started daily by `logrotate.timer` and reads
`/etc/logrotate.conf` and every file in `/etc/logrotate.d/`. A rule names the log and lists directives:

```text
/var/log/orders/app.log {
    weekly
    rotate 4
    compress
    missingok
    notifempty
}
```

`weekly`/`daily`/`monthly` or `size 10M` decide when, `rotate N` how many old files to keep, `compress` gzips them,
`missingok` ignores a missing log and `notifempty` skips empty files. Programs that keep the file open need
`copytruncate` or a `postrotate` script that makes them reopen it. Always test: `logrotate -d FILE` (dry run) and
`logrotate -f FILE` (force one rotation).

### Limiting the journal

The journal's disk use is capped by `SystemMaxUse=` (persistent journal) and `RuntimeMaxUse=` (memory) in
`/etc/systemd/journald.conf` or a drop-in under `/etc/systemd/journald.conf.d/`. Restart `systemd-journald` to apply it
and check with `journalctl --disk-usage`. `journalctl --vacuum-size=200M` or `--vacuum-time=2weeks` deletes old
entries once.

### Persistent journal

By default on RHEL the journal is stored in `/run/log/journal` - in memory - and is lost at every reboot (the text
files in `/var/log` survive because rsyslog writes them to disk). This is controlled by `Storage=` in
`/etc/systemd/journald.conf` (or a drop-in in `/etc/systemd/journald.conf.d/`):

| Storage= | Behaviour |
|---|---|
| `volatile` | only `/run/log/journal` (memory) |
| `persistent` | `/var/log/journal`, creating the directory if needed |
| `auto` (default) | persistent **if** `/var/log/journal` exists, otherwise volatile |
| `none` | keep nothing |

So there are two correct ways to make the journal persistent: create `/var/log/journal`
(`mkdir -p /var/log/journal`, then `systemd-tmpfiles --create --prefix /var/log/journal` to set ownership and ACLs),
or set `Storage=persistent`. Either way, restart journald (`systemctl restart systemd-journald`) or move the current
data with `journalctl --flush`. Afterwards `journalctl --list-boots` grows by one entry per boot, and `journalctl -b -1`
shows the previous boot.

Size limits (`SystemMaxUse=`, `SystemKeepFree=`) default to a fraction of the file system; `journalctl --disk-usage`
shows the current size and `journalctl --vacuum-time=2weeks` trims old entries.

## Visualize

```flow
title: Where a message goes
steps:
  - { title: "Source", text: "kernel, service stdout/stderr, logger, syslog()" }
  - { title: "systemd-journald", text: "indexed journal: /run/log/journal (volatile) or /var/log/journal (persistent)" }
  - { title: "rsyslog", text: "rules by facility.priority → /var/log/messages, secure, cron, custom files" }
  - { title: "logrotate", text: "rotates and compresses the text files" }
```

```layers
title: Filters you can combine in journalctl
layers:
  - { title: "Which boot", text: "-b, -b -1, --list-boots" }
  - { title: "Which time", text: "--since, --until" }
  - { title: "Which source", text: "-u UNIT, -t IDENTIFIER, -k, _PID=, _UID=" }
  - { title: "How severe", text: "-p err, -p warning..err" }
  - { title: "How shown", text: "-o short-iso | verbose | cat, -n N, -f, --no-pager" }
```

## Commands

| Task | Command |
|---|---|
| Messages of a unit this boot | [[cmd:journalctl]] `journalctl -u httpd -b` |
| Errors of the previous boot | `journalctl -b -1 -p err` |
| Time window | `journalctl --since "09:00" --until "09:30"` |
| By identifier | `journalctl -t sudo` |
| Follow live | `journalctl -f`, [[cmd:tail]] `tail -f /var/log/messages` |
| Write a test message | [[cmd:logger]] `logger -t test -p local5.info hello` |
| Boots on record | `journalctl --list-boots` |
| Make persistent | `mkdir -p /var/log/journal` or `Storage=persistent`, then `systemctl restart systemd-journald` |
| Restart rsyslog after a rule change | [[cmd:systemctl]] `systemctl restart rsyslog` |

```console
# journalctl -u sshd --since today -p warning --no-pager
Oct 04 09:12:40 servera sshd[2081]: Failed password for maria from 10.20.0.31 port 51544 ssh2
# grep 'Failed password' /var/log/secure | tail -1
Oct  4 09:12:40 servera sshd[2081]: Failed password for maria from 10.20.0.31 port 51544 ssh2
# journalctl --list-boots
IDX BOOT ID                          FIRST ENTRY                 LAST ENTRY
 -1 7f3c0e2a91b04c3e8f1d6b2a5c9e0d11 Sat 2026-10-03 08:01:12 UTC Sat 2026-10-03 22:15:40 UTC
  0 c2b8a4d6e1f7493a9b0c5d3e2f1a7b88 Sun 2026-10-04 08:00:58 UTC Sun 2026-10-04 10:15:02 UTC
```

## Annotated Output

```annotated
command: journalctl -u httpd -b -o short-iso --no-pager | tail -4
output: |
  2026-10-04T10:02:11+00:00 servera systemd[1]: Starting httpd.service - The Apache HTTP Server...
  2026-10-04T10:02:11+00:00 servera httpd[1702]: AH00526: Syntax error on line 12 of /etc/httpd/conf.d/app.conf:
  2026-10-04T10:02:11+00:00 servera httpd[1702]: Invalid command 'DocumentRot', perhaps misspelled or defined by a module not included in the server configuration
  2026-10-04T10:02:11+00:00 servera systemd[1]: httpd.service: Failed with result 'exit-code'.
notes:
  - { line: 1, text: "systemd's own message about the unit - written by PID 1 on behalf of the service." }
  - { line: 2, text: "The program's message: exact file and line number. This is the line to read first." }
  - { line: 3, text: "The cause: a typo in a directive name. `httpd -t` would report the same without starting the service." }
  - { line: 4, text: "systemd's summary. 'exit-code' means the program exited with an error, as opposed to a signal, timeout or 203/EXEC." }
```

## Verify

- Persistent journal: `ls /var/log/journal/$(cat /etc/machine-id)/` shows `system.journal`, and after a reboot
  `journalctl --list-boots` lists more than one boot.
- `journalctl --header | grep -i 'file path'` shows where the current journal is written.
- A custom rsyslog rule: `logger -p FAC.PRIO test` appears in the target file; `rsyslogd -N1` validates the configuration.

## Common Mistakes

> [!MISTAKE]
> Creating `/var/log/journal` (or setting `Storage=persistent`) and not restarting journald. Nothing is written there
> until journald restarts or `journalctl --flush` runs, so the current boot is lost at the next reboot.

- **Setting `Storage=volatile`** by mistake, or leaving `#Storage=` commented and expecting persistence without the directory.
- **Looking only at `/var/log/messages`**: early boot and unit stdout are in the journal; authentication goes to `/var/log/secure`.
- **Reading `-p err` as "only err"**: it includes crit, alert and emerg too.
- **Forgetting to restart rsyslog** after adding a rule, or a typo in the facility name (`local5` vs `local 5`).
- **Filtering by unit for messages written by `logger`**: those have an identifier (`-t`), not a unit.

## Why Did This Fail?

```diagnose
symptom: "After a reboot, journalctl -b -1 says: Specifying boot ID or boot offset has no effect, no persistent journal was found."
steps:
  - { check: "Where is the journal stored?", run: "ls -d /var/log/journal /run/log/journal; grep -r '^Storage' /etc/systemd/journald.conf /etc/systemd/journald.conf.d/ 2>/dev/null", look_for: "no /var/log/journal and Storage= unset (auto) or volatile" }
  - { check: "What does journald report?", run: "journalctl --header | grep -i 'file path'", look_for: "/run/log/journal/… (memory)" }
cause: "The journal is volatile: with Storage=auto and no /var/log/journal directory, everything was kept in /run and lost at shutdown."
fix: "Set Storage=persistent (or mkdir -p /var/log/journal), systemctl restart systemd-journald, then confirm system.journal under /var/log/journal and check --list-boots after the next reboot."
```

## Exam Focus

> [!EXAM]
> "Preserve the journal" = persistent storage that survives the grader's reboot: `Storage=persistent` or
> `/var/log/journal`, then restart systemd-journald and look for files under `/var/log/journal`.

- In every troubleshooting task, read `systemctl status UNIT` and `journalctl -u UNIT -b` before changing anything.
- Authentication problems: `/var/log/secure` and `journalctl -t sshd`; SELinux: `ausearch -m AVC`.

## Lab

Extract evidence from the journal, route an application's facility to its own log file, and make the journal survive
reboots.

::lab[LOG-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[TRB-03]

An exam-style incident where the cause is only in the journal and one fix reveals the next failure:

::lab[INT-16]

## Quiz

::quiz

## Summary

- journald collects everything into an indexed journal; rsyslog writes text files under `/var/log`.
- `journalctl -u`, `-t`, `-p`, `-b`, `--since/--until`, `-f`, `-k`, `-o` combine freely.
- rsyslog rules are `facility.priority  action`; restart rsyslog after changes; test with `logger`.
- Persistence: `Storage=persistent` or `/var/log/journal`, then restart journald; check `--list-boots`.

## Cheat Sheet

```bash
journalctl -u UNIT -b ; journalctl -b -1 -p err ; journalctl -t TAG ; journalctl -k ; journalctl -f
journalctl --since "2026-10-04 08:00" --until "1 hour ago" ; journalctl -n 20 -o cat --no-pager
journalctl --list-boots ; journalctl --disk-usage ; journalctl --vacuum-time=2weeks ; journalctl --flush
mkdir -p /etc/systemd/journald.conf.d ; printf '[Journal]\nStorage=persistent\n' > /etc/systemd/journald.conf.d/persist.conf
systemctl restart systemd-journald ; ls /var/log/journal/
echo 'local5.info /var/log/payroll.log' > /etc/rsyslog.d/payroll.conf ; systemctl restart rsyslog ; rsyslogd -N1
logger -t TAG -p local5.info "message" ; tail /var/log/messages /var/log/secure
```
