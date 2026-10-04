---
id: troubleshooting-method
title: A method for troubleshooting
module: troubleshooting
minutes: 40
level: intermediate
summary: A repeatable way to diagnose a broken service - define the symptom, collect evidence layer by layer from the service to the network, form one hypothesis at a time, fix the root cause persistently, and verify from the user's side.
objectives: [RUN-07, RUN-09, FS-05]
skills: [logs, systemd, permissions]
commands: [systemctl, journalctl, ss, curl, firewall-cmd, ls, ausearch]
labs: [TRB-02, TRB-03]
terms: [journal, unit, permission-bits, avc, firewalld]
related: [logs-journal, systemd-services, permissions, selinux-troubleshooting, boot-troubleshooting]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "systemctl(1) manual page", url: "https://www.freedesktop.org/software/systemd/man/latest/systemctl.html" }
---

## Introduction

Most broken systems are broken in boring ways: a typo in a configuration file, a file with the wrong mode or SELinux
label, a firewall that does not allow the port, a service that was started but not enabled. What makes them hard is
that the symptom - "the web site does not work" - says nothing about which of these it is. Guessing and changing
several things at once wastes time and creates new problems. This lesson gives you a method: a fixed order of checks
that follows the path of a request, so that the evidence tells you where the fault is. Every later troubleshooting lab
in this course follows it.

## Objectives

After this lesson you can:

- Turn a vague report into a precise, testable symptom.
- Check a service layer by layer - unit, process, configuration, listening socket, permissions, SELinux, firewall, client.
- Read the evidence each layer produces (EX200: *Locate and interpret system log files and journals*, *Diagnose and correct file permission problems*).
- Fix root causes persistently and verify from the client's point of view, including after a reboot.

## Theory

### 1. Define the symptom

Reproduce the problem yourself and write down exactly what happens: which command, from which machine, what output.
"`curl http://servera/` from serverb times out" points at the network path; "returns 403 Forbidden" means the request
reached the web server, which refused to serve the file; "connection refused" means nothing is listening (or a
firewall actively rejects it). The precise symptom often eliminates half of the possible causes before you log in.

### 2. Walk the layers, bottom to top

For a network service the request passes through these layers. Check them in order and stop at the first one that is
wrong - but remember that there may be more than one fault.

| Layer | Question | Evidence |
|---|---|---|
| Unit | Is the service running and enabled? | `systemctl status UNIT`, `is-active`, `is-enabled` |
| Logs | Why did it stop or fail? | `journalctl -u UNIT -b`, application logs in `/var/log/…` |
| Configuration | Is the configuration valid? | the program's own test: `httpd -t`, `sshd -t`, `nginx -t`, `visudo -c` |
| Socket | Is it listening on the expected address and port? | `ss -ltnp` |
| Permissions | Can the service's user read its files? | `ls -l`, `namei -l PATH`, `id USER` |
| SELinux | Does the policy allow it? | `ls -Z`, `ausearch -m AVC -ts recent`, `sealert` |
| Firewall | Is the port allowed in the right zone? | `firewall-cmd --list-all` |
| Client | Does it work from where the user is? | `curl -v`, `ssh -v`, `getent hosts` |

`systemctl status` is always first: it shows whether the unit is loaded, enabled, active, its main PID, the exit code
and the last log lines - often the whole answer in five lines.

### 3. One hypothesis, one change, one test

From the evidence, form the most specific hypothesis you can ("httpd fails because line 3 of zz-tuning.conf contains
a misspelled directive"), make the smallest change that tests it, and re-test the symptom. If nothing changed, undo
your change before trying the next idea. Changing five things at once may fix the problem without you knowing which
change did it - or break something else that the grader also checks.

### 4. Fix the cause, not the symptom

Some changes make a symptom disappear while making the system worse:

| Tempting "fix" | What it hides | Real fix |
|---|---|---|
| `setenforce 0` / disabling SELinux | a wrong label, port type or boolean | `restorecon`, `semanage fcontext/port`, `setsebool -P` |
| `chmod 777` | a wrong owner or a too-strict mode | the minimum mode and the right owner |
| `systemctl stop firewalld` | a missing service or port | `firewall-cmd --permanent --add-…` and `--reload` |
| Restarting until it works | a race or a configuration error | read the journal |

Also make the fix persistent: `--permanent` for firewalld, `-P` for booleans, `enable` for services, `semanage` rules
instead of `chcon`, and configuration files instead of runtime commands.

### 5. Verify like the user, and like the grader

Repeat the original test from the original place (`curl` from the client machine). Then check persistence: would a
reboot undo anything? `systemctl is-enabled`, `firewall-cmd --permanent --list-all`, `semanage … -l -C`. When in doubt,
reboot and test again - the exam grader will.

### Reading permission problems

A process can open a file only if every directory on the path grants it search (`x`) permission and the file grants
the needed read or write permission to the process's user or group. `namei -l /var/www/html/index.html` lists every
component with its owner and mode, which makes a missing `x` on a directory or a `600` on a file obvious. Remember who
the process runs as: httpd workers run as `apache`, so a file readable only by root returns 403 even though it looks
fine when you `cat` it as root. SELinux is checked after Unix permissions; both must allow the access.

## Visualize

```flow
title: The troubleshooting loop
steps:
  - { title: "Symptom", text: "reproduce it and write it down precisely" }
  - { title: "Evidence", text: "walk the layers: unit, logs, config, socket, permissions, SELinux, firewall, client" }
  - { title: "Hypothesis", text: "the most specific explanation the evidence supports" }
  - { title: "Change", text: "one minimal, persistent change" }
  - { title: "Test", text: "repeat the original test; undo if it did not help; continue until every symptom is gone" }
```

```layers
title: Path of a web request
layers:
  - { title: "Client", text: "name resolution, curl / browser" }
  - { title: "Firewall", text: "firewalld zone allows the service or port" }
  - { title: "Socket", text: "httpd listens on the port (ss -ltnp)" }
  - { title: "Service", text: "httpd running with a valid configuration" }
  - { title: "Access control", text: "Unix permissions for user apache, then SELinux type httpd_sys_content_t" }
  - { title: "File", text: "/var/www/html/index.html" }
```

## Commands

| Task | Command |
|---|---|
| Unit state and last log lines | [[cmd:systemctl]] `systemctl status httpd` |
| Full unit log this boot | [[cmd:journalctl]] `journalctl -u httpd -b --no-pager` |
| Validate configuration | `httpd -t`, `sshd -t`, `visudo -c` |
| Listening sockets | [[cmd:ss]] `ss -ltnp` |
| Path permissions | `namei -l /var/www/html/index.html`, [[cmd:ls]] `ls -l` |
| SELinux denials | [[cmd:ausearch]] `ausearch -m AVC -ts recent` |
| Firewall | [[cmd:firewall-cmd]] `firewall-cmd --list-all` |
| Client test | [[cmd:curl]] `curl -v http://servera/` |

```console
# systemctl status httpd --no-pager | head -6
× httpd.service - The Apache HTTP Server
     Loaded: loaded (/usr/lib/systemd/system/httpd.service; enabled; preset: disabled)
     Active: failed (Result: exit-code) since Sun 2026-10-04 10:02:11 UTC; 3min ago
    Process: 1702 ExecStart=/usr/sbin/httpd $OPTIONS -DFOREGROUND (code=exited, status=1/FAILURE)
# httpd -t
AH00526: Syntax error on line 3 of /etc/httpd/conf.d/zz-tuning.conf:
Invalid command 'KeepAliveTimout', perhaps misspelled or defined by a module not included in the server configuration
```

## Annotated Output

```annotated
command: namei -l /var/www/html/index.html
output: |
  f: /var/www/html/index.html
  dr-xr-xr-x root root /
  drwxr-xr-x root root var
  drwxr-xr-x root root www
  drwxr-xr-x root root html
  -rw------- root root index.html
notes:
  - { line: 1, text: "namei walks the path one component at a time - exactly what the kernel does when httpd opens the file." }
  - { line: 5, text: "Every directory grants `x` to others, so user apache can reach the file." }
  - { line: 6, text: "Mode 600 owned by root: apache cannot read it, so httpd answers 403. `chmod 644` fixes it; 777 would be wrong." }
```

## Verify

- The original symptom is gone when tested from the original client.
- `systemctl is-active` and `is-enabled` for every service involved.
- Permanent configuration matches runtime: `firewall-cmd --permanent --list-services`, `semanage fcontext -l -C`.
- No new errors: `journalctl -u UNIT -b -p warning`, `ausearch -m AVC -ts recent`.

## Common Mistakes

> [!MISTAKE]
> Stopping after the first fix. Real incidents - and exam tasks - often contain two or three independent faults. After
> each fix, repeat the original test; you are done only when it fully succeeds from the client.

- **Changing configuration before reading the logs**: the journal usually names the file and line.
- **Testing only on the server** (`curl localhost`): the firewall is not involved there.
- **Weakening security to make it work**: `setenforce 0`, `chmod 777`, `systemctl stop firewalld`.
- **Runtime-only fixes**: a service started but not enabled, a firewall rule without `--permanent`.
- **Forgetting the service's user**: root can read everything; the daemon cannot.

## Why Did This Fail?

```diagnose
symptom: "After fixing a syntax error, httpd runs and curl http://localhost/ works on servera, but users on serverb still cannot open the site."
steps:
  - { check: "Does the request reach servera?", run: "curl -v http://servera/   # from serverb", look_for: "'No route to host' or a timeout instead of an HTTP status" }
  - { check: "What does the firewall allow?", run: "firewall-cmd --list-all", look_for: "services: without http" }
cause: "The local test bypasses the firewall; the http service is not allowed in the default zone."
fix: "firewall-cmd --permanent --add-service=http; firewall-cmd --reload; test again from serverb."
```

## Exam Focus

> [!EXAM]
> When a task says "fix the service", it means: running, enabled, reachable from where the task tests it, and still so
> after a reboot - with SELinux enforcing and the firewall running. Follow the layers, and test from the client.

- Read error messages literally: file names, line numbers, "Permission denied" vs "No such file".
- Keep a short list of what you changed; it is your undo plan.

## Lab

A web server that "worked yesterday" fails in three different ways. Find each fault from evidence and fix it
properly.

::lab[TRB-02]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[TRB-03]

## Quiz

::quiz

## Summary

- Define the symptom precisely and reproduce it from the user's side.
- Walk the layers: unit, logs, configuration, socket, permissions, SELinux, firewall, client.
- One hypothesis, one minimal change, one test; undo what did not help.
- Fix causes persistently - never by disabling SELinux, opening permissions wide or stopping the firewall.
- Verify from the client and think about the reboot.

## Cheat Sheet

```bash
systemctl status UNIT ; journalctl -u UNIT -b --no-pager | tail -30
httpd -t ; sshd -t ; visudo -c ; rsyslogd -N1
ss -ltnp ; namei -l /path/to/file ; ls -l ; ls -Z ; id apache
ausearch -m AVC -ts recent ; sealert -a /var/log/audit/audit.log
firewall-cmd --list-all ; firewall-cmd --permanent --list-all
curl -v http://HOST/   # from the client
systemctl is-enabled UNIT ; reboot ; test again
```
