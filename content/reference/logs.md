---
id: logs
title: Important logs and how to read them
summary: journalctl recipes by unit, boot, priority, time and field, the files under /var/log and what each is good for, which ones need rsyslog, and how to make the journal persistent.
order: 40
group: system
---

RHEL 10 has two logging layers: **systemd-journald** collects everything into the binary [[journal]] that you read
with `journalctl`, and **rsyslog** (when installed and running) copies messages into text files under `/var/log`.
Some daemons also write their own files (auditd, dnf, httpd). The full explanation is in the lesson
[Logs and a persistent journal](/learn/logs-journal); this page is the lookup.

## journalctl recipes

| You want | Command |
|---|---|
| One service, this boot | `journalctl -u httpd -b` |
| Several units at once | `journalctl -u nfs-server -u rpcbind -b` |
| The last 50 lines, no pager | `journalctl -u sshd -n 50 --no-pager` |
| Errors and worse, this boot | `journalctl -b -p err` |
| Warnings up to errors only | `journalctl -p warning..err` |
| The previous boot | `journalctl -b -1` (list boots: `journalctl --list-boots`) |
| A time window | `journalctl --since "2026-10-04 09:00" --until "2026-10-04 09:30"` |
| Relative times | `journalctl --since "1 hour ago"`, `--since today`, `--since yesterday` |
| Kernel messages (like `dmesg`) | `journalctl -k` (this boot), `journalctl -k -b -1` |
| Follow live | `journalctl -f`, `journalctl -u httpd -f` |
| Jump to the end in the pager | `journalctl -e`, `journalctl -u httpd -e` |
| Explanations for known messages | `journalctl -xe`, `journalctl -xb -u httpd` |
| By syslog identifier (the tag) | `journalctl -t sudo`, `journalctl -t backup-script` |
| By executable or PID | `journalctl /usr/sbin/sshd`, `journalctl _PID=1234` |
| By user | `journalctl _UID=1001` |
| All fields of each entry | `journalctl -u httpd -n 3 -o verbose` |
| Message text only / ISO times | `journalctl -o cat`, `journalctl -o short-iso` |
| Search the text | `journalctl -b -g 'Permission denied'` (`--grep`, a regular expression) |
| Save to a file | `journalctl -u chronyd -b --no-pager > /root/chronyd.log` |
| Disk usage / shrink | `journalctl --disk-usage`, `journalctl --vacuum-time=7d` |
| Write a test message | `logger -p user.warning -t labtest "disk check failed"` |

Priorities, most severe first: `emerg` 0, `alert` 1, `crit` 2, `err` 3, `warning` 4, `notice` 5, `info` 6,
`debug` 7. `-p err` means err **and more severe**.

> [!TIP]
> When a service fails to start, read `journalctl -u UNIT -b` from the **first** error upwards in time, not the
> last line: the last lines are usually systemd reporting the failure, the cause is above them.

## Files under /var/log

| File | Written by | Good for | Needs rsyslog |
|---|---|---|---|
| `/var/log/messages` | rsyslog | General system messages (info and above, except authpriv, mail, cron) | yes |
| `/var/log/secure` | rsyslog | SSH logins, failed passwords, `sudo` and `su` use | yes |
| `/var/log/cron` | rsyslog | cron and anacron runs (`CMD (...)` lines) | yes |
| `/var/log/maillog` | rsyslog | Mail server | yes |
| `/var/log/spooler` | rsyslog | News and UUCP (normally empty) | yes |
| `/var/log/boot.log` | plymouth / boot scripts | Service start lines of the last boot | no, but may be missing; use `journalctl -b` |
| `/var/log/audit/audit.log` | auditd | SELinux denials (`type=AVC`), logins, audit rules | no |
| `/var/log/dnf.log`, `dnf.rpm.log`, `dnf.librepo.log`, `hawkey.log` | dnf | What was installed, removed, downloaded; repository errors | no |
| `/var/log/anaconda/` | the installer | How the system was installed | no |
| `/var/log/httpd/access_log`, `error_log` | httpd | Web requests and errors (`AH00...` codes) | no |
| `/var/log/tuned/tuned.log` | tuned | Profile changes and errors | no |
| `/var/log/sssd/` | sssd | Central identity lookups | no |

Check whether the rsyslog files will be there: `rpm -q rsyslog; systemctl is-active rsyslog`. When rsyslog is
missing, every message is still in the journal; use `journalctl -t sshd` or `journalctl -u crond` instead of the
text files.

> [!WARNING]
> SELinux denials are in the **audit** log, not in `/var/log/messages` and not reliably in a plain
> `journalctl -u UNIT`. Search them with `ausearch -m AVC -ts recent` (or `ts today`); with
> `setroubleshoot-server` installed, `journalctl -t setroubleshoot` gives the readable summary and the
> `sealert -l ID` command to run.

Old rotated copies (`messages-20261004`, `secure-20260927.gz` ...) are made weekly by `logrotate`
(`/etc/logrotate.conf`, `/etc/logrotate.d/`). Use `zgrep` for the compressed ones.

## Quick text-log recipes

| You want | Command |
|---|---|
| Failed SSH passwords | `grep 'Failed password' /var/log/secure` |
| sudo use by one user | `grep 'sudo.*maria' /var/log/secure` |
| Did cron run my job? | `grep backup-etc /var/log/cron` |
| AVC denials for one program, readable times | `ausearch -m AVC -c httpd -i` |
| What dnf did today | `dnf history`, `grep -i installed /var/log/dnf.rpm.log` |
| Last lines, following | `tail -f /var/log/messages` |

## Make the journal persistent

By default (`Storage=auto`) the journal is written to `/var/log/journal/` **if that directory exists**, otherwise
to `/run/log/journal/`, which is lost at every reboot.

| Method | Commands |
|---|---|
| Create the directory | `mkdir -p /var/log/journal; systemd-tmpfiles --create --prefix /var/log/journal; systemctl restart systemd-journald` |
| Set it explicitly (drop-in) | `mkdir -p /etc/systemd/journald.conf.d`, write `[Journal]` and `Storage=persistent` to `/etc/systemd/journald.conf.d/persistent.conf`, then `systemctl restart systemd-journald` |

| Verify | Look for |
|---|---|
| `ls /var/log/journal/` | a directory named after the machine ID |
| `journalctl --header \| grep 'File path'` | paths under `/var/log/journal/` |
| `journalctl --list-boots` (after a reboot) | more than one boot (index `-1`, `0`) |
| `systemd-analyze cat-config systemd/journald.conf` | your `Storage=persistent` line and where it comes from |

> [!MISTAKE]
> Setting `Storage=volatile` or `none` by copying a line from a search result, or editing the file and never
> restarting `systemd-journald`. The setting takes effect only after the restart; check with `--header`.

Cheat sheet: [Boot, recovery and logs](/cheatsheets/boot-logs).

::lab[LOG-01]
