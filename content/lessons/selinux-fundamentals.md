---
id: selinux-fundamentals
title: SELinux fundamentals - modes, contexts, file labels and booleans
module: selinux
minutes: 55
level: intermediate
summary: What SELinux adds on top of Unix permissions, how to read process and file contexts, how to set enforcing mode persistently, and how to label files and change booleans so the changes survive a relabel and a reboot.
objectives: [SEC-04, SEC-05, SEC-06, SEC-08, SEC-07]
skills: [selinux]
commands: [getenforce, setenforce, sestatus, ls, ps, id, semanage, restorecon, chcon, getsebool, setsebool]
labs: [SEL-01, SEL-03]
terms: [selinux, mac, dac, enforcing-mode, permissive-mode, security-context, selinux-type, domain, targeted-policy, fcontext-rule, relabel, port-label, selinux-boolean]
related: [selinux-troubleshooting, permissions, firewalld]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "semanage-fcontext(8) manual page", url: "https://man7.org/linux/man-pages/man8/semanage-fcontext.8.html" }
  - { title: "restorecon(8) manual page", url: "https://man7.org/linux/man-pages/man8/restorecon.8.html" }
---

## Introduction

Unix permissions answer "may this user touch this file?". They cannot answer "should a web server ever read files in
someone's home directory?" - the web server's user might well have permission. **[[selinux|SELinux]]** adds that
second question. Every process and every file carries a label, and a system-wide policy lists which kinds of
processes may do what to which kinds of objects. A compromised web server stays confined to what web servers
legitimately do, even if Unix permissions would allow more.

SELinux has a reputation for being difficult, mostly because people meet it as an unexplained "Permission denied"
and then turn it off. On RHEL, and on the exam, turning it off is never the answer. This lesson builds the mental
model you need so that SELinux becomes predictable: modes, contexts, types, how files get their labels, how to make
labels persistent, and how booleans switch optional policy behaviour on and off. The companion lesson
[SELinux troubleshooting](/learn/selinux-troubleshooting) applies the model to failures.

## Objectives

After this lesson you can:

- Explain how SELinux relates to Unix permissions, and the meaning of enforcing, permissive and disabled.
- Set enforcing or permissive mode now and at boot (EX200: *Set enforcing and permissive modes for SELinux*).
- Read process and file contexts with `-Z` and identify the type that matters (EX200: *List and identify SELinux file and process context*).
- Give a directory tree a persistent label with `semanage fcontext` and apply it with `restorecon` (EX200: *Restore default file contexts*).
- Inspect and persistently change booleans (EX200: *Use Boolean settings to modify system SELinux settings*), and recognise port labels (EX200: *Manage SELinux port labels*).

## Theory

### Two independent checks

Unix permissions are **[[dac|discretionary access control]]**: owners decide. SELinux is **[[mac|mandatory access
control]]**: the policy decides and owners cannot override it - not even root. An access must pass both: first the
DAC check (permission bits, ACLs), then the SELinux check. If DAC denies, SELinux is never consulted, and no SELinux
message is logged. If DAC allows and SELinux denies, the process still sees "Permission denied", and SELinux logs an
**AVC denial** to the audit log.

RHEL ships the **[[targeted-policy|targeted policy]]**: system services such as httpd, sshd, named or chronyd run
**confined** in their own domains with precise rules, while users' login shells run in `unconfined_t`, which is
allowed almost everything. That is why your root shell can read files that httpd cannot.

### Modes

- **[[enforcing-mode|Enforcing]]** - the policy is applied; denials are blocked and logged. RHEL's default.
- **[[permissive-mode|Permissive]]** - nothing is blocked, but would-be denials are logged. A diagnostic tool.
- **Disabled** - no policy loaded, no labels maintained for new files.

`getenforce` shows the current mode; `sestatus` shows current mode and the mode configured for the next boot.
`setenforce 1` / `setenforce 0` switch between enforcing and permissive at runtime only. The boot mode is the
`SELINUX=` line in `/etc/selinux/config` (`enforcing`, `permissive` or `disabled`); the policy type is
`SELINUXTYPE=targeted`.

Switching from disabled to enforcing is not instantaneous: files created while SELinux was disabled have no labels,
so the file systems must be relabeled at boot (`touch /.autorelabel`, then reboot). Moving between permissive and
enforcing needs no relabel. On current RHEL releases, fully disabling SELinux requires the `selinux=0` kernel
argument - which is precisely what you should not do.

### Contexts

A **[[security-context|security context]]** has four fields: `user:role:type:level`, for example
`system_u:object_r:httpd_sys_content_t:s0`.

- **user** and **role** matter for user confinement, rarely on RHCSA tasks.
- **type** - the field ending in `_t` - is what targeted policy rules are written about. On processes it is called the **[[domain]]** (`httpd_t`); on files it classifies the object (`httpd_sys_content_t`).
- **level** (`s0`, `s0:c0.c1023`) is used by MLS/MCS, for example to separate containers or virtual machines.

`-Z` shows contexts everywhere: `ls -Z` for files, `ps -eZ` for processes, `id -Z` for your shell, and
`semanage port -l` for ports. A rule such as "`httpd_t` may read files of type `httpd_sys_content_t`" is what makes a
web site work; a file of type `admin_home_t` or `user_home_t` is invisible to httpd even with mode 644.

### How files get their labels

New files normally inherit the type of the **directory they are created in** (some policy rules assign specific types
instead). This explains the most common SELinux surprise:

- `cp file /var/www/html/` creates a **new** file, which gets the directory's `httpd_sys_content_t`.
- `mv file /var/www/html/` moves the **existing** inode with its **old** label - for a file from `/root`, `admin_home_t`.

`cp -a`, `tar --selinux` and `rsync -X` deliberately preserve labels too.

Separately, the policy contains **[[fcontext-rule|file-context rules]]** - regular expressions mapping paths to the
types they *should* have. `/var/www(/.*)?` maps to `httpd_sys_content_t`, `/home/[^/]+(/.*)?` to `user_home_t`, and
anything without a more specific rule falls back to a generic type (`/srv` and below: `var_t`; a new top-level
directory: `default_t`). `matchpathcon PATH` shows the type the rules give a path; `semanage fcontext -l` lists them.

`[[cmd:restorecon]]` resets file labels to what the rules say. A full [[relabel]] does the same for every file, at
boot, after `touch /.autorelabel`. This is the key to persistence:

- `[[cmd:chcon]] -t httpd_sys_content_t FILE` changes a label directly. It works until the next restorecon or relabel puts the rule's type back.
- `[[cmd:semanage]] fcontext -a -t httpd_sys_content_t '/srv/catalog(/.*)?'` adds a **rule**. Followed by `restorecon -Rv /srv/catalog`, the files get the type, and every future restorecon or relabel keeps it.

The pattern `(/.*)?` matches the directory itself and everything below it. Quote the expression so the shell does not
expand it. Local rules are listed with `semanage fcontext -l -C`; a rule is removed with `semanage fcontext -d 'REGEX'`.

### Booleans

The policy contains optional behaviour switched by **[[selinux-boolean|booleans]]**. For example,
`httpd_can_network_connect_db` lets web applications connect to database ports, `httpd_enable_homedirs` lets httpd
serve `~/public_html`, and `httpd_use_nfs` lets it serve content from NFS. Booleans are the right fix when the denied
access is a legitimate but optional behaviour of a confined service.

`getsebool -a` lists all booleans with their current values. `semanage boolean -l` adds a short description and the
value configured for boot - `(current , default)`. `setsebool NAME on` changes only the running value;
`setsebool -P NAME on` also writes it into the policy so it survives reboots. Requirements almost always mean `-P`.

### Port labels

Network ports are labeled too. A confined service may bind only ports whose **[[port-label|type]]** its policy allows:
httpd may use `http_port_t` (80, 81, 443, 488, 8008, 8009, 8443, 9000), sshd `ssh_port_t` (22). To run a service on
another port, label it: `semanage port -a -t http_port_t -p tcp 8088`. If the port already has another type, use
`-m` to modify it. This is covered in depth in the troubleshooting lesson.

## Visualize

```flow
title: httpd reads /srv/catalog/index.html
steps:
  - { title: "DAC check", text: "apache may read? (mode, owner, ACL)" }
  - { title: "Process domain", text: "httpd_t" }
  - { title: "File type", text: "var_t → denied (AVC logged) / httpd_sys_content_t → allowed" }
  - { title: "Result", text: "403 Forbidden or the page" }
```

```layers
title: Persistent labels
layers:
  - { title: "semanage fcontext -a", text: "rule in the local policy: '/srv/catalog(/.*)?' → httpd_sys_content_t" }
  - { title: "restorecon -Rv", text: "applies the rule to existing files now" }
  - { title: "New files", text: "inherit the directory's type" }
  - { title: "Relabel / restorecon later", text: "re-applies the rule - the label survives" }
  - { title: "chcon", text: "direct change, overwritten by the next restorecon - not persistent" }
```

## Commands

| Task | Command |
|---|---|
| Mode now / at boot | [[cmd:getenforce]], [[cmd:sestatus]], `grep ^SELINUX= /etc/selinux/config` |
| Enforcing now | [[cmd:setenforce]] `setenforce 1` |
| Enforcing at boot | `sed -i 's/^SELINUX=.*/SELINUX=enforcing/' /etc/selinux/config` |
| File / process contexts | [[cmd:ls]] `ls -Zd PATH`, [[cmd:ps]] `ps -eZ \| grep httpd`, [[cmd:id]] `id -Z` |
| Expected type for a path | `matchpathcon PATH` |
| Persistent label rule | [[cmd:semanage]] `semanage fcontext -a -t httpd_sys_content_t '/srv/catalog(/.*)?'` |
| Apply rules | [[cmd:restorecon]] `restorecon -Rv /srv/catalog` |
| Booleans | [[cmd:getsebool]] `getsebool -a \| grep httpd`, `semanage boolean -l \| grep httpd` |
| Persistent boolean | [[cmd:setsebool]] `setsebool -P httpd_can_network_connect_db on` |
| Port labels | `semanage port -l \| grep -w http_port_t` |

```console
# sestatus | grep -i mode
Current mode:                   permissive
Mode from config file:          permissive
# setenforce 1
# sed -i 's/^SELINUX=.*/SELINUX=enforcing/' /etc/selinux/config
# ls -Zd /srv/catalog
unconfined_u:object_r:var_t:s0 /srv/catalog
# semanage fcontext -a -t httpd_sys_content_t '/srv/catalog(/.*)?'
# restorecon -Rv /srv/catalog
Relabeled /srv/catalog from unconfined_u:object_r:var_t:s0 to unconfined_u:object_r:httpd_sys_content_t:s0
Relabeled /srv/catalog/index.html from unconfined_u:object_r:var_t:s0 to unconfined_u:object_r:httpd_sys_content_t:s0
# setsebool -P httpd_can_network_connect_db on
# semanage boolean -l | grep httpd_can_network_connect_db
httpd_can_network_connect_db   (on   ,   on)  Allow httpd to can network connect db
```

## Annotated Output

```annotated
command: ls -Z /var/www/html/index.html /root/notes.txt; ps -eZ | grep -m1 httpd; id -Z
output: |
  system_u:object_r:httpd_sys_content_t:s0 /var/www/html/index.html
  unconfined_u:object_r:admin_home_t:s0 /root/notes.txt
  system_u:system_r:httpd_t:s0       1702 ?        00:00:00 httpd
  unconfined_u:unconfined_r:unconfined_t:s0-s0:c0.c1023
notes:
  - { line: 1, text: "Web content type - httpd_t may read it." }
  - { line: 2, text: "A file in root's home. If you **mv** it into /var/www/html it keeps admin_home_t and httpd gets a 403." }
  - { line: 3, text: "The httpd processes run in the confined domain httpd_t." }
  - { line: 4, text: "Your shell is unconfined_t, which is why you can read files that httpd cannot." }
```

## Verify

- `getenforce` → `Enforcing` and `grep ^SELINUX= /etc/selinux/config` → `SELINUX=enforcing`.
- `ls -Zd PATH` shows the required type; `matchpathcon PATH` shows the same type (proof that a rule, not chcon, produced it).
- `restorecon -Rnv PATH` prints nothing - every label already matches the rules.
- `semanage fcontext -l -C` lists your local rule.
- `semanage boolean -l | grep NAME` shows `(on , on)` - running and persistent.
- The service actually works with SELinux enforcing (for web content: `curl http://localhost/`).

## Common Mistakes

> [!MISTAKE]
> Fixing a label with `chcon` (or by `setenforce 0`). The next relabel undoes chcon, and permissive mode removes the
> protection for every service on the machine.

- **Changing only runtime or only config** for the mode.
- **`semanage fcontext` without `restorecon`:** the rule exists but existing files keep their old labels.
- **`restorecon` without a rule** on a custom path: it "fixes" files to `var_t` or `default_t`.
- **Wrong regular expression:** `/srv/catalog/*` is a shell glob, not the policy regex `'/srv/catalog(/.*)?'`.
- **`setsebool` without `-P`.**
- **Using `mv`** to put content in place and wondering why it is denied.

## Why Did This Fail?

```diagnose
symptom: "A web page in a custom directory returns 403 Forbidden with SELinux enforcing; permissions are 755/644."
steps:
  - { check: "Which type does the content have?", run: "ls -Zd /srv/catalog /srv/catalog/index.html", look_for: "var_t or default_t instead of httpd_sys_content_t" }
  - { check: "Which type should it have?", run: "matchpathcon /srv/catalog/index.html", look_for: "the type the rules give - var_t means there is no rule" }
  - { check: "Is SELinux the cause?", run: "ausearch -m AVC -ts recent -c httpd", look_for: "denied { getattr read } ... tcontext=...:var_t" }
cause: "No file-context rule gives the custom directory a web content type."
fix: "semanage fcontext -a -t httpd_sys_content_t '/srv/catalog(/.*)?' && restorecon -Rv /srv/catalog"
```

```diagnose
symptom: "Everything works until a reboot; afterwards the site returns 403 again."
steps:
  - { check: "Was the label set with chcon?", run: "restorecon -Rnv /srv/catalog", look_for: "lines saying it would relabel the files" }
  - { check: "Is there a rule?", run: "semanage fcontext -l -C", look_for: "the path missing" }
cause: "The label was changed with chcon and a relabel (or restorecon) restored the rule's type."
fix: "Add the semanage fcontext rule and run restorecon."
```

## Exam Focus

> [!EXAM]
> SELinux must be enforcing when the exam is graded, and labels are often checked against the policy rules. Use
> `semanage fcontext` + `restorecon`, `setsebool -P`, and `semanage port`. `man semanage-fcontext`,
> `man semanage-port` and `man semanage-boolean` contain examples and are available offline.

- Mode: `setenforce 1` **and** `/etc/selinux/config`.
- Copy the pattern of a standard location: `semanage fcontext -l | grep /var/www`.
- After every SELinux fix, test the service itself.

## Lab

Return SELinux to enforcing, label a custom web root persistently, set a boolean and read process contexts.

::lab[SEL-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[SEL-03]

## Quiz

::quiz

## Summary

- SELinux is a second, mandatory check after Unix permissions; root is not exempt.
- Targeted policy confines services in domains; the **type** field decides access.
- Modes: enforcing, permissive (diagnostic), disabled. Runtime with setenforce, boot in /etc/selinux/config.
- New files inherit the directory's type; mv keeps the old label, cp creates a new one.
- Persistent labels = `semanage fcontext -a` rule + `restorecon`. chcon is temporary.
- Booleans switch optional behaviour; `setsebool -P` makes changes persistent. Ports have types too.

## Cheat Sheet

```bash
getenforce; sestatus
setenforce 1; sed -i 's/^SELINUX=.*/SELINUX=enforcing/' /etc/selinux/config
ls -Z FILE; ls -Zd DIR; ps -eZ | grep httpd; id -Z
matchpathcon /path                                    # type the rules expect
semanage fcontext -l | grep /var/www                  # learn from standard paths
semanage fcontext -a -t httpd_sys_content_t '/srv/web(/.*)?'
restorecon -Rv /srv/web; restorecon -Rnv /srv/web     # apply / dry run
semanage fcontext -l -C                               # local customisations
getsebool -a | grep httpd; semanage boolean -l | grep httpd
setsebool -P httpd_can_network_connect_db on
semanage port -l | grep -w http_port_t
semanage port -a -t http_port_t -p tcp 8088
touch /.autorelabel                                   # full relabel at next boot
```
