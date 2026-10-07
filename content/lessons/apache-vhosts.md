---
id: apache-vhosts
title: Apache web server and virtual hosts
module: selinux
minutes: 45
level: intermediate
beyond: true
summary: Beyond RHCSA - install and run the Apache web server, serve several sites from one machine with name-based virtual hosts, and make SELinux and the firewall allow a non-default document root and port.
objectives: [RUN-09, SEC-05, SEC-07]
skills: [web-server]
commands: [apachectl, systemctl, firewall-cmd, semanage, restorecon]
labs: [WEB-01, INT-12]
terms: [virtual-host, document-root, httpd-sys-content-t]
related: [selinux-fundamentals, selinux-troubleshooting, firewalld]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Apache HTTP Server documentation - virtual hosts", url: "https://httpd.apache.org/docs/2.4/vhosts/" }
  - { title: "httpd_selinux(8) manual page", url: "https://man7.org/linux/man-pages/man8/httpd_selinux.8.html" }
---

## Introduction

> [!BEYOND]
> A web server is not an EX200 objective, but it is the classic exercise for everything the exam does test: a service
> that must start at boot, a file context that must match the content, a port label, and a firewall rule. If you can
> publish a site on a non-default directory and port, you understand how those four pieces fit together.

**Apache** (`httpd`) is RHEL's web server. It reads `/etc/httpd/conf/httpd.conf` and every `*.conf` file in
`/etc/httpd/conf.d/`. A **virtual host** lets one server answer for several names: the browser sends the name it wants
in the `Host:` header, and Apache picks the matching `<VirtualHost>` block. Whether a request ever reaches Apache
depends on three other layers, in this order: the firewall must allow the port, SELinux must allow `httpd_t` to bind
that port, and the files must carry a type `httpd_t` may read.

## Objectives

After this lesson you can:

- Install, enable and test an Apache web server.
- Write name-based virtual hosts with their own document roots.
- Label a non-default document root and port for SELinux, persistently.
- Open the port in firewalld and verify the whole path with `curl`.

## Theory

### Installing and starting

```console
# dnf install -y httpd
# systemctl enable --now httpd
# systemctl is-active httpd ; systemctl is-enabled httpd
```

The default document root is `/var/www/html`, the default port is 80. A file placed there is served as soon as its
permissions and SELinux type allow it. Always run `httpd -t` after editing configuration: it prints `Syntax OK` or the
file and line of the first error, and a restart with a syntax error leaves the site down.

### Name-based virtual hosts

Put each site in its own file under `/etc/httpd/conf.d/`:

```text
<VirtualHost *:80>
    ServerName  site1.lab.example
    DocumentRoot "/srv/www/site1"
    <Directory "/srv/www/site1">
        Require all granted
    </Directory>
</VirtualHost>
```

`ServerName` is matched against the `Host:` header. The first virtual host defined for an address and port is the
**default**: it answers requests whose name matches none of the others. `Require all granted` is needed because
directories outside `/var/www` are denied by default. `httpd -S` shows how Apache parsed the hosts and which one is the
default. Names must resolve to the server: in a lab, an entry in `/etc/hosts` is enough, and `curl --resolve` or a
`-H "Host: site1.lab.example"` header tests a virtual host without touching DNS.

### SELinux: the file type

`httpd_t` may read files labeled `httpd_sys_content_t` (and a few related types). A new directory under `/srv` gets
the type `var_t` or `srv_t`, which Apache cannot read, even though the Unix permissions allow it. Fix the label with a
persistent rule and apply it:

```console
# semanage fcontext -a -t httpd_sys_content_t '/srv/www(/.*)?'
# restorecon -Rv /srv/www
```

Remember the rule from the SELinux lessons: `mv` keeps the old label, `cp` takes the label of the destination
directory. Content moved into the document root from a home directory keeps `user_home_t` and is denied.

### SELinux: the port

`httpd_t` may bind only ports labeled `http_port_t` (by default 80, 81, 443, 488, 8008, 8009, 8443 and 9000). To
listen elsewhere add the port to the type: `semanage port -a -t http_port_t -p tcp 8090`, then add `Listen 8090` to
the configuration. `semanage port -l | grep http_port_t` shows the current list. If the port is already defined for
another type, use `-m` (modify) instead of `-a`.

### The firewall

firewalld's `http` and `https` services open ports 80 and 443. A different port is opened with `--add-port=8090/tcp`.
As always, runtime and permanent are different: `firewall-cmd --permanent --add-port=8090/tcp` followed by
`firewall-cmd --reload`.

### Booleans worth knowing

`httpd_enable_homedirs` lets Apache read user home directories, `httpd_can_network_connect` lets it open outgoing
connections (for a reverse proxy), and `httpd_can_network_connect_db` allows database connections. Change them with
`setsebool -P`. These are the first things to check when a site works with SELinux in permissive mode and fails in
enforcing mode.

### Logs and where to look

Apache writes `/var/log/httpd/access_log` and `error_log`; the service's own start-up problems are in
`journalctl -u httpd`. A `403` in `access_log` with a matching "denied" line in the audit log is SELinux; a `403` with
"client denied by server configuration" in `error_log` is a missing `Require all granted`; a `404` means the name or the
document root is wrong. Reading the status code first tells you which of the four layers to examine, and saves you from
the common reflex of switching SELinux to permissive: do that only as a one-minute test (`setenforce 0`, retry,
`setenforce 1`), never as the fix.

### Per-site customisation

Each virtual host can have its own `ErrorLog` and `CustomLog`, which keeps the logs of two sites apart, and its own
`DirectoryIndex`. HTTPS adds a second virtual host on port 443 with `mod_ssl`, a certificate and a key; the certificate
files are expected in `/etc/pki/tls`, where the `cert_t` SELinux type already fits. Setting up TLS, reverse proxying
and authentication is routine production work that this lesson deliberately leaves out; the four-layer check applies
unchanged to all of them. How `mod_ssl` and the default site are packaged on RHEL 10: *needs real-VM verification*.

### Working order for a new site

Build a site in layers and test after each one, so that a failure points to exactly one change: first put one plain
page in the default document root and fetch it with `curl` on the server itself; then move it to the new directory and
add the virtual host; then change the port. Only after that open the firewall and test from another machine. If you
configure all four layers at once and the page does not load, you have four suspects instead of one. The same order
works on the exam for any network service: local first, then label, then port, then firewall, then remote.

## Visualize

```flow
title: From browser to page
steps:
  - { title: "Name", text: "the browser resolves site1.lab.example to the server" }
  - { title: "Firewall", text: "firewalld allows the port (firewall-cmd --list-all)" }
  - { title: "Bind", text: "httpd listens; SELinux allows the port (http_port_t)" }
  - { title: "Virtual host", text: "ServerName matches the Host: header" }
  - { title: "Files", text: "readable by Unix permissions and labeled httpd_sys_content_t" }
```

```layers
title: Four checks for every "the site does not work"
layers:
  - { title: "Configuration", text: "httpd -t, httpd -S, systemctl status httpd" }
  - { title: "SELinux", text: "ls -Z, semanage port -l, ausearch -m avc" }
  - { title: "Firewall", text: "firewall-cmd --list-all" }
  - { title: "Name and network", text: "curl --resolve, /etc/hosts, ss -ltnp" }
```

## Commands

| Task | Command |
|---|---|
| Test configuration | [[cmd:apachectl]] `httpd -t` |
| Show virtual hosts | `httpd -S` |
| Apply configuration | [[cmd:systemctl]] `systemctl reload httpd` |
| Label content | [[cmd:semanage]] `semanage fcontext -a -t httpd_sys_content_t '/srv/www(/.*)?'` |
| Apply labels | [[cmd:restorecon]] `restorecon -Rv /srv/www` |
| Label a port | `semanage port -a -t http_port_t -p tcp 8090` |
| Open the port | [[cmd:firewall-cmd]] `firewall-cmd --permanent --add-port=8090/tcp ; firewall-cmd --reload` |
| Test a virtual host | `curl -s -H "Host: site2.lab.example" http://localhost/` |

## Annotated Output

```annotated
command: httpd -S
output: |
  VirtualHost configuration:
  *:80                   is a NameVirtualHost
           default server site1.lab.example (/etc/httpd/conf.d/site1.conf:1)
           port 80 namevhost site1.lab.example (/etc/httpd/conf.d/site1.conf:1)
           port 80 namevhost site2.lab.example (/etc/httpd/conf.d/site2.conf:1)
notes:
  - { line: 3, text: "The first defined host is the default: it also answers unknown names." }
  - { line: 4, text: "Each virtual host with the file and line that defined it - the quickest way to find a duplicate." }
```

## Verify

- `httpd -t` prints `Syntax OK`; `systemctl is-enabled httpd` and `is-active` are both positive.
- `ss -ltnp | grep httpd` shows the expected ports.
- `curl -s -H "Host: NAME" http://localhost:PORT/` returns each site's own content.
- `ls -Zd /srv/www/site1` shows `httpd_sys_content_t`; `firewall-cmd --list-all` shows the port permanently.

## Common Mistakes

> [!MISTAKE]
> Moving content from `/root` or a home directory into the document root with `mv`. The files keep their old
> SELinux type and Apache answers 403 although the Unix permissions are correct.

- **Forgetting `Require all granted`** for a directory outside `/var/www`: 403 Forbidden.
- **Adding `Listen 8090` without the port label**: httpd fails to start with "Permission denied: could not bind".
- **Opening the port only in the runtime firewall**: works until the next reload or reboot.
- **Testing with the server's name before it resolves**: use `--resolve` or `-H "Host:"`.

## Why Did This Fail?

```diagnose
symptom: "curl http://localhost:8090/ returns 'Connection refused' after Listen 8090 was added and httpd restarted."
steps:
  - { check: "Is httpd running?", run: "systemctl status httpd; journalctl -u httpd -n 20", look_for: "(13)Permission denied: AH00072: make_sock: could not bind to address [::]:8090" }
  - { check: "Is the port labeled for httpd?", run: "semanage port -l | grep http_port_t", look_for: "8090 missing from the list" }
cause: "SELinux does not allow httpd_t to bind a port that is not labeled http_port_t."
fix: "semanage port -a -t http_port_t -p tcp 8090 ; systemctl restart httpd ; firewall-cmd --permanent --add-port=8090/tcp ; firewall-cmd --reload"
```

```diagnose
symptom: "The site on /srv/www/site1 answers 403 Forbidden although the files are world-readable."
steps:
  - { check: "What type do the files carry?", run: "ls -Zd /srv/www/site1 /srv/www/site1/index.html", look_for: "var_t or user_home_t instead of httpd_sys_content_t" }
  - { check: "Does the audit log show a denial?", run: "ausearch -m avc -ts recent", look_for: "httpd_t denied read on the file" }
cause: "The directory has the default type of /srv, which httpd_t may not read."
fix: "semanage fcontext -a -t httpd_sys_content_t '/srv/www(/.*)?' ; restorecon -Rv /srv/www"
```

## Exam Focus

> [!EXAM]
> Not an EX200 objective. The exam does include port labels, file contexts, booleans and firewall rules that
> serve exactly this scenario, usually with a web service as the example. Practise the four-layer check.

## Lab

Publish two virtual hosts from `/srv/www`, with their own labels, a non-default port and the firewall opened.

::lab[WEB-01]

## Quiz

::quiz

## Summary

- Configuration goes into `/etc/httpd/conf.d/*.conf`; test with `httpd -t`, inspect with `httpd -S`.
- Name-based virtual hosts are chosen by the `Host:` header; the first one defined is the default.
- Non-default content needs `semanage fcontext` + `restorecon`; a non-default port needs `semanage port` and a firewall rule.
- Check configuration, SELinux, firewall and name resolution, in that order.

## Cheat Sheet

```bash
dnf install -y httpd ; systemctl enable --now httpd ; httpd -t ; httpd -S
semanage fcontext -a -t httpd_sys_content_t '/srv/www(/.*)?' ; restorecon -Rv /srv/www
semanage port -a -t http_port_t -p tcp 8090 ; semanage port -l | grep http_port_t
firewall-cmd --permanent --add-port=8090/tcp ; firewall-cmd --reload
curl -s -H "Host: site1.lab.example" http://localhost:8090/
```
