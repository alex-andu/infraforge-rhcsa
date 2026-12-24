---
id: selinux-troubleshooting
title: SELinux troubleshooting - denials, ports and labels
module: selinux
minutes: 50
level: advanced
summary: A repeatable method to prove that SELinux causes a failure, read AVC denials, and choose the right persistent fix - a file-context rule, a port label or a boolean - while SELinux stays enforcing.
objectives: [SEC-05, SEC-06, SEC-07, SEC-08, SEC-04, RUN-07]
skills: [selinux, logs, systemd]
commands: [ausearch, sealert, semanage, matchpathcon, restorecon, setsebool, journalctl, systemctl, curl, ss]
labs: [SEL-TRB-01, SEL-04, SEL-01, SEL-03]
terms: [avc, audit-log, port-label, selinux-boolean, permissive-mode, dac, fcontext-rule, domain]
related: [selinux-fundamentals, systemd-services, firewalld]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "semanage-port(8) manual page", url: "https://man7.org/linux/man-pages/man8/semanage-port.8.html" }
  - { title: "ausearch(8) manual page", url: "https://man7.org/linux/man-pages/man8/ausearch.8.html" }
---

## Introduction

When a confined service fails with SELinux enforcing, the symptoms rarely say "SELinux". A web server refuses to
start with "Permission denied" while binding a port. A page returns 403 although the file is world-readable. A
service cannot reach a database although the firewall is open. The temptation is to run `setenforce 0`, see the
problem disappear, and leave it there.

This lesson replaces that reflex with a method. You will confirm whether SELinux is involved from evidence, read the
AVC record that names exactly what was denied, map it to one of three standard fixes, apply the fix persistently,
and prove the service works with SELinux enforcing. The same method solves the vast majority of real-world and exam
SELinux problems.

## Objectives

After this lesson you can:

- Locate SELinux denials in the audit log and the journal and read their fields (EX200: *List and identify SELinux file and process context*; *Locate and interpret system log files and journals*).
- Decide whether a denial needs a file-context rule, a port label or a boolean.
- Label a non-standard port for a service (EX200: *Manage SELinux port labels*).
- Restore correct file contexts persistently (EX200: *Restore default file contexts*) and use booleans (EX200: *Use Boolean settings to modify system SELinux settings*).
- Keep SELinux enforcing throughout (EX200: *Set enforcing and permissive modes for SELinux*).

## Theory

### Step 1 - rule out everything that is not SELinux

SELinux is consulted only after the ordinary checks pass. Before suspecting it, confirm the basics:

- Is the service running? `systemctl status` and `journalctl -u UNIT -b`.
- Do Unix permissions allow the access? Test as the service's user, walk the path with `namei -l`.
- Is the firewall involved? Firewall problems show up on the **client** (timeouts, "No route to host"); SELinux problems show up on the **server** (errors in the service's log, AVC records).

### Step 2 - find the evidence

Every SELinux denial produces an **[[avc|AVC]]** record in the **[[audit-log|audit log]]**, `/var/log/audit/audit.log`.
Search it with `ausearch`:

- `ausearch -m AVC -ts recent` - denials from the last ten minutes
- `ausearch -m AVC -ts boot` or `-ts today` - wider windows
- `-c httpd` - only denials for one command name; `-i` - interpret numbers as names

If the setroubleshoot-server package is installed, the journal also carries a one-line summary for each denial
("SELinux is preventing /usr/sbin/httpd from name_bind access on the tcp_socket port 8088. For complete SELinux
messages run: sealert -l ..."), and `sealert -a /var/log/audit/audit.log` explains every denial with suggested
commands ranked by confidence.

A quick, legitimate confirmation is to switch to [[permissive-mode|permissive]] for one test (`setenforce 0`, test,
`setenforce 1` immediately). If the problem disappears, SELinux is involved - and permissive mode also logs every
denial the service would hit, not only the first one. Never leave the system permissive.

### Step 3 - read the AVC

```text
type=AVC msg=audit(1759572000.123:412): avc:  denied  { name_bind } for  pid=2301 comm="httpd" src=8088
  scontext=system_u:system_r:httpd_t:s0 tcontext=system_u:object_r:unreserved_port_t:s0 tclass=tcp_socket permissive=0
```

- `denied { name_bind }` - the operation (read, getattr, open, write, name_bind, name_connect, execute ...).
- `comm="httpd"` - the program.
- `scontext=...httpd_t` - the source: the process's [[domain]].
- `tcontext=...unreserved_port_t` - the target object's type.
- `tclass=tcp_socket` - what kind of object (file, dir, tcp_socket ...).
- `permissive=0` - it was actually blocked (1 = only logged).

### Step 4 - map it to a fix

Almost every denial for a standard service falls into one of three cases:

1. **The object has the wrong type** - `tclass=file` or `dir`, and the target type is not what the service is meant
   to use (`admin_home_t`, `var_t`, `default_t`, `user_home_t`). Fix the label persistently:
   `semanage fcontext -a -t CORRECT_t 'PATH(/.*)?'` then `restorecon -Rv PATH` - or just `restorecon` if the path
   already has a [[fcontext-rule|rule]] (as /var/www does). Copy the right type from a standard location:
   `semanage fcontext -l | grep /var/www`.
2. **The port is not labeled for the service** - `name_bind` (listening) or `name_connect` (connecting out) on a
   `tcp_socket` whose type is `unreserved_port_t` or another service's type. Fix with a
   **[[port-label|port label]]**: `semanage port -a -t http_port_t -p tcp 8088`. Find the right type by listing the
   standard one: `semanage port -l | grep -w 80`. If the port is already defined with another type, `semanage port -m`.
3. **The behaviour is optional and switched off** - the service is doing something legitimate that the policy
   allows only when a **[[selinux-boolean|boolean]]** is on (connecting to a database, serving home directories, using
   NFS). Find candidates: `semanage boolean -l | grep httpd` or sealert's suggestion; set with `setsebool -P`.

A fourth tool exists - `audit2allow` builds a custom policy module that allows whatever was denied - but it is the
last resort, covered under Beyond RHCSA. Applied blindly it widens the policy instead of fixing a label, and it is
never the expected answer for a mislabeled file or port.

### Step 5 - verify with SELinux enforcing

After each fix: `getenforce` is `Enforcing`, the service starts (`systemctl restart`, `systemctl is-active`), the
client gets the expected answer, and `ausearch -m AVC -ts recent` shows no new denials. Because problems often come
in pairs - the first denial stops the service before it reaches the second - re-test after every fix.

### Reading the AVC field by field

Take a second record, this time for a file:

```text
type=AVC msg=audit(1759572310.554:431): avc:  denied  { read } for  pid=2388 comm="httpd" name="index.html" dev="vda3" ino=419431
  scontext=system_u:system_r:httpd_t:s0 tcontext=unconfined_u:object_r:admin_home_t:s0 tclass=file permissive=0
```

| Field | Value here | What it tells you | Fix hint |
|---|---|---|---|
| `type=AVC` | AVC | an **a**ccess **v**ector **c**ache message: SELinux's record of a decision | search with `ausearch -m AVC` |
| `msg=audit(1759572310.554:431)` | Unix time and an event number | when it happened; `ausearch -i` prints a readable date | use `-ts recent` or `-ts boot` to narrow |
| `{ read }` | the operation | what the process tried to do | read, getattr, open, write: file label. `name_bind`: port label. `name_connect`: boolean or port label |
| `comm` and `name` | `httpd`, `index.html` | which program, and which object | tells you which path to inspect |
| `scontext` | `httpd_t` | the **s**ource: the type (domain) the process runs in | normally correct; do not change it |
| `tcontext` | `admin_home_t` | the **t**arget: the label the object has now | this is the wrong part |
| `tclass` | `file` | the kind of object | `file`/`dir` = label, `tcp_socket` = port or boolean |
| `permissive=0` | blocked | 1 means it was only logged | if 1, you may be in permissive mode |

Two commands finish the diagnosis: `ls -Z PATH` (the label the file has) and `matchpathcon PATH` (the label the
policy says it should have). If they differ and `matchpathcon` prints `var_t` or `default_t`, no rule exists and you
need `semanage fcontext` before `restorecon`.

### From message to first command

| What you see | Layer | First command |
|---|---|---|
| service does not start, `Permission denied` while binding | port label | `ausearch -m AVC -ts recent`, then `semanage port -l \| grep -w http_port_t` |
| `403 Forbidden`, Unix permissions look fine | file label | `ls -Z PATH; matchpathcon PATH` |
| page works but a proxied or database call fails with `503`/timeout, the target is healthy | boolean | `ausearch -m AVC -c httpd`, then `semanage boolean -l \| grep -i connect` |
| works with `setenforce 0`, nothing in the journal | any of the three | the audit log, not the journal: `ausearch -m AVC -ts recent` |
| works, but fails again after a reboot | a non-persistent fix | `semanage ... -l -C`, `semanage boolean -l` (current and boot values) |

### Worked example: three denials in a row

A site moved to `/srv/inventory` on port 8090 with a back end on port 5000. The first test fails, you fix what the
evidence shows, and the next test fails differently. That is the normal shape of this work:

| Step | Test | Evidence | Fix |
|---|---|---|---|
| 1 | `systemctl status httpd` shows `could not bind` | `denied { name_bind } ... unreserved_port_t ... tcp_socket` | `semanage port -a -t http_port_t -p tcp 8090`, restart |
| 2 | `curl -I localhost:8090` gives 403 | `denied { read } ... admin_home_t ... file`, and `matchpathcon` says `var_t` | `semanage fcontext -a -t httpd_sys_content_t '/srv/inventory(/.*)?'`, `restorecon -Rv` |
| 3 | `curl localhost:8090/api/stock` gives 503 | `denied { name_connect } ... dest=5000 ... tcp_socket` | `setsebool -P httpd_can_network_connect on` |

Each fix only exposes the next denial, because httpd cannot reach step 2 before step 1 works. Practice this sequence in
SEL-04 below.

### Denials you cannot see

The policy contains `dontaudit` rules that silence expected, harmless denials. Very occasionally the real cause is
hidden by one. `semodule -DB` rebuilds the policy without dontaudit rules for debugging, and `semodule -B` restores
them. This is rarely needed on the exam and is marked Beyond RHCSA.

## Visualize

```flow
title: From symptom to fix
steps:
  - { title: "Service fails", text: "status / journal / client error" }
  - { title: "Basics OK?", text: "running? DAC? firewall?" }
  - { title: "AVC?", text: "ausearch -m AVC -ts recent" }
  - { title: "tclass + operation", text: "file/dir → label; tcp_socket name_bind → port; optional behaviour → boolean" }
  - { title: "Persistent fix", text: "semanage fcontext + restorecon / semanage port / setsebool -P" }
  - { title: "Verify", text: "enforcing, service works, no new AVCs" }
```

```layers
title: Three standard fixes
layers:
  - { title: "File label", text: "semanage fcontext -a -t TYPE 'PATH(/.*)?' && restorecon -Rv PATH" }
  - { title: "Port label", text: "semanage port -a -t TYPE -p tcp PORT" }
  - { title: "Boolean", text: "setsebool -P NAME on" }
  - { title: "Never", text: "setenforce 0 / SELINUX=disabled as a solution" }
```

## Commands

| Task | Command |
|---|---|
| Recent denials | [[cmd:ausearch]] `ausearch -m AVC -ts recent` |
| Denials for one program | `ausearch -m AVC -c httpd -ts boot -i` |
| Explanations and suggestions | [[cmd:sealert]] `sealert -a /var/log/audit/audit.log` |
| Service log | [[cmd:journalctl]] `journalctl -u httpd -b` |
| Port types | [[cmd:semanage]] `semanage port -l \| grep -w http_port_t` |
| Label a port | `semanage port -a -t http_port_t -p tcp 8088` |
| Label a path | `semanage fcontext -a -t httpd_sys_content_t '/srv/portal(/.*)?'` |
| Apply labels | [[cmd:restorecon]] `restorecon -Rv /srv/portal` |
| Find a boolean | `semanage boolean -l \| grep -i httpd` |
| Prove listening | [[cmd:ss]] `ss -tlnp \| grep 8088` |

```console
# systemctl start httpd
Job for httpd.service failed because the control process exited with error code.
# journalctl -u httpd -b --no-pager | grep -i bind
httpd[2301]: (13)Permission denied: AH00072: make_sock: could not bind to address [::]:8088
# ausearch -m AVC -ts recent | grep name_bind
type=AVC msg=audit(...): avc:  denied  { name_bind } for  pid=2301 comm="httpd" src=8088 scontext=system_u:system_r:httpd_t:s0 tcontext=system_u:object_r:unreserved_port_t:s0 tclass=tcp_socket permissive=0
# semanage port -a -t http_port_t -p tcp 8088
# systemctl enable --now httpd
# curl -I http://localhost:8088/
HTTP/1.1 403 Forbidden
# ls -Z /srv/portal/index.html
unconfined_u:object_r:admin_home_t:s0 /srv/portal/index.html
# semanage fcontext -a -t httpd_sys_content_t '/srv/portal(/.*)?'
# restorecon -Rv /srv/portal
# curl -s http://localhost:8088/ | head -1
InfraForge intranet portal
```

## Annotated Output

```annotated
command: sealert -a /var/log/audit/audit.log
output: |
  SELinux is preventing /usr/sbin/httpd from name_bind access on the tcp_socket port 8088.
  *****  Plugin bind_ports (92.2 confidence) suggests   ************************
  If you want to allow /usr/sbin/httpd to bind to network port 8088
  Then you need to modify the port type.
  Do
  # semanage port -a -t PORT_TYPE -p tcp 8088
      where PORT_TYPE is one of the following: http_cache_port_t, http_port_t, jboss_management_port_t, ...
  *****  Plugin catchall (7.83 confidence) suggests   **************************
  If you believe that httpd should be allowed name_bind access on the port 8088 tcp_socket by default.
  Then you should report this as a bug.
  You can generate a local policy module to allow this access.
notes:
  - { line: 1, text: "Who (httpd), what operation (name_bind), on what (tcp port 8088)." }
  - { line: 2, text: "Suggestions are ranked by confidence - read the top one first." }
  - { line: 6, text: "The fix: label the port. Choose http_port_t for a web server's normal port." }
  - { line: 8, text: "The low-confidence catch-all suggests a custom module (audit2allow). Not the right fix for a port that simply needs a label." }
```

## Verify

- `getenforce` → Enforcing, and `/etc/selinux/config` unchanged at `SELINUX=enforcing`.
- `systemctl is-active SERVICE` and `is-enabled SERVICE`.
- The client test passes - from another host if the firewall is part of the path.
- `ausearch -m AVC -ts recent` shows no new denials after your last test.
- `semanage port -l -C`, `semanage fcontext -l -C` list your persistent changes; `matchpathcon` agrees with `ls -Z`.

## Common Mistakes

> [!MISTAKE]
> Leaving the system permissive (or disabled) because "it works now". Every confined service loses its protection,
> and on the exam SELinux must be enforcing.

- **Stopping after the first fix.** The second denial only appears once the first is gone.
- **Using chcon** for content: it fails the "survives a relabel" requirement.
- **Choosing an exotic port type** from sealert's list instead of the service's standard type (http_port_t for httpd).
- **Running audit2allow** for a mislabeled file or port.
- **Blaming SELinux for a firewall problem** (or the reverse) - check where the error appears.

## Why Did This Fail?

```diagnose
symptom: "httpd fails to start after its Listen port was changed to 8088."
steps:
  - { check: "Service log", run: "journalctl -u httpd -b | grep -i bind", look_for: "(13)Permission denied: make_sock: could not bind to address" }
  - { check: "AVC", run: "ausearch -m AVC -ts recent", look_for: "denied { name_bind } src=8088 tcontext=...unreserved_port_t" }
  - { check: "Port types", run: "semanage port -l | grep -w http_port_t", look_for: "8088 missing" }
cause: "Port 8088 has no type that httpd_t may bind."
fix: "semanage port -a -t http_port_t -p tcp 8088; systemctl restart httpd"
```

```diagnose
symptom: "A PHP application cannot connect to a remote PostgreSQL server; the same code works from the command line."
steps:
  - { check: "AVC", run: "ausearch -m AVC -ts recent -c php-fpm", look_for: "denied { name_connect } ... tcontext=...postgresql_port_t" }
  - { check: "Candidate booleans", run: "semanage boolean -l | grep httpd_can_network", look_for: "httpd_can_network_connect_db (off , off)" }
cause: "Web applications may connect to database ports only when httpd_can_network_connect_db is on."
fix: "setsebool -P httpd_can_network_connect_db on"
```

## Exam Focus

> [!EXAM]
> When anything web- or service-related fails on a system with SELinux enforcing, look for AVCs before changing
> anything else. The three fixes - fcontext + restorecon, port label, boolean with -P - cover almost every task.
> End with SELinux enforcing.

- `semanage port -l | grep -w 80` reveals the type to use for a web port; `| grep -w 22` for ssh.
- `sealert -a /var/log/audit/audit.log` (if installed) types the command for you.
- Re-test after each fix; denials come one at a time.

## Lab

A portal on a custom port and directory only works with SELinux off. Find both denials and fix them properly.

::lab[SEL-TRB-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[SEL-03]

The same method with three denials in a row (port, file label, boolean), in the order a real migration produces them:

::lab[SEL-04]

## Quiz

::quiz

## Summary

- Rule out DAC, service state and firewall first; SELinux errors appear on the server.
- AVC records in /var/log/audit/audit.log name the operation, the process domain, the target type and the class.
- file/dir → fix the label (fcontext + restorecon); tcp_socket name_bind/name_connect → port label or boolean; optional behaviour → boolean -P.
- Permissive is for a moment of diagnosis only; never a fix.
- Verify enforcing, the service and the absence of new denials.

## Cheat Sheet

```bash
journalctl -u SERVICE -b                    # what the service says
ausearch -m AVC -ts recent [-c COMM] [-i]   # what SELinux denied
sealert -a /var/log/audit/audit.log         # explanations (setroubleshoot-server)
setenforce 0; <test>; setenforce 1          # one-off confirmation only
# file labels
semanage fcontext -l | grep /var/www
semanage fcontext -a -t httpd_sys_content_t '/srv/app(/.*)?'; restorecon -Rv /srv/app
# ports
semanage port -l | grep -w http_port_t
semanage port -a -t http_port_t -p tcp 8088   # -m if already defined
# booleans
semanage boolean -l | grep httpd; setsebool -P httpd_can_network_connect_db on
getenforce                                   # must say Enforcing at the end
```
