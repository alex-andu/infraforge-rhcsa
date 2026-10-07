---
id: cockpit
title: Cockpit web console
module: services
minutes: 30
level: foundation
beyond: true
summary: Beyond RHCSA - enable the Cockpit web console through its systemd socket, open it in the firewall, change its port with SELinux and a socket drop-in, and understand what it can and cannot replace.
objectives: [RUN-09, NET-04]
skills: [cockpit]
commands: [systemctl, firewall-cmd, semanage, ss, curl]
labs: [COCKPIT-01]
terms: [cockpit, socket-activation]
related: [systemd-services, firewalld, apache-vhosts]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Cockpit project documentation", url: "https://cockpit-project.org/guide/latest/" }
  - { title: "systemd.socket(5) manual page", url: "https://man7.org/linux/man-pages/man5/systemd.socket.5.html" }
---

## Introduction

> [!BEYOND]
> Cockpit is not an EX200 objective and the exam is taken on the command line. It is included because most real
> RHEL servers have it, because a browser view of services, logs, storage and networking helps when you learn, and because
> enabling it exercises socket activation, firewall services and SELinux port labels once more.

**Cockpit** is a web console for Linux servers. It shows system health, services, the journal, storage, networking
and accounts, offers a terminal in the browser, and calls the same tools you use on the command line: it does not keep
its own configuration. You log in with a normal system account, and a user who may use `sudo` can switch to administrative
access inside the console. Everything it changes, you could have changed with the commands in the earlier lessons.

## Objectives

After this lesson you can:

- Install Cockpit and start it on demand with `cockpit.socket`.
- Open it in the firewall by service or by port.
- Move Cockpit to another port with a socket drop-in and the right SELinux label.
- Verify the console from the command line and state what it does not replace.

## Theory

### Installing and enabling

Cockpit is split into small packages; the base is `cockpit`, and it is part of many installations already
(`rpm -q cockpit`). The service is **socket activated**: `cockpit.socket` listens on TCP port 9090, and systemd starts
`cockpit.service` only when somebody connects, then stops it again when idle.

```console
# dnf install -y cockpit
# systemctl enable --now cockpit.socket
# systemctl is-enabled cockpit.socket ; ss -ltn 'sport = :9090'
```

You enable the **socket**, not the service. `systemctl status cockpit.service` shows "inactive" until the first
connection, which is normal. Which Cockpit packages are in the template and whether the socket is already enabled on a
fresh RHEL 10 installation: *needs real-VM verification*.

### Firewall

firewalld has a predefined service called `cockpit`. In the default zone it is often already enabled on a server
installation; check with `firewall-cmd --list-services`. If it is missing:

```console
# firewall-cmd --permanent --add-service=cockpit
# firewall-cmd --reload
```

As always, a rule that is only in the runtime configuration disappears at the next reload or boot.

### Changing the port

The listening port is set by the socket unit. Never edit the packaged unit; use a drop-in. Because `ListenStream=` is a
list, the drop-in must first clear the old value:

```text
# /etc/systemd/system/cockpit.socket.d/listen.conf
[Socket]
ListenStream=
ListenStream=9091
```

After `systemctl daemon-reload` and `systemctl restart cockpit.socket`, the socket listens on 9091. SELinux decides
whether systemd may bind it: the default Cockpit port 9090 has the type `websm_port_t`, and so a new port has to be added
to that type with `semanage port -a -t websm_port_t -p tcp 9091`. The firewall must be opened for the new number
(`--add-port=9091/tcp`) in place of the `cockpit` service, which names 9090.

### Logging in and privileges

Open `https://SERVER:9090/` in a browser. The certificate is self-signed at first, so the browser warns once. Log in with a
system account; `root` logins through Cockpit are refused by default (`/etc/cockpit/disallowed-users`), which is the right
default. Use an account in `wheel` and choose "Administrative access" in the top bar, which asks for the password again
for `sudo`. Every action ends up in the journal, with the user name, like any other command.

### Other machines and extra pages

One Cockpit session can manage several servers: from the "Hosts" menu you add another machine, which is reached over SSH, so
the same key and account rules from the SSH lesson apply. Optional packages add pages: `cockpit-storaged` for disks and file
systems, `cockpit-networkmanager` for connections, `cockpit-podman` for containers, `cockpit-packagekit` for updates.
A page that is missing usually means its package is missing; the base installation offers only what is installed. Which
of these are in the RHEL 10 repositories and on which channel: *needs real-VM verification*.

### Checking the console from the shell

You do not need a browser to test it. `curl -sk https://localhost:9091/` follows the same path as a browser: it needs the
socket to listen (systemd and SELinux), and it returns the login page without involving the firewall because it is local. To
test the firewall as well, run the same command from **serverb**; the difference between the two results tells you which layer
is wrong. `-k` accepts the self-signed certificate; never use it for a real site that should have a trusted one.
`journalctl -u cockpit.socket -u cockpit.service` collects both units' messages in one view, including failed logins.

### Security notes

A web console is one more way into the machine, so treat it like SSH. Restrict the source addresses in a firewall zone
if only the operations network needs it (`firewall-cmd --permanent --zone=internal --add-service=cockpit`), keep the
default that refuses root, and replace the self-signed certificate with one from your own certificate authority by placing
a `.cert` file in `/etc/cockpit/ws-certs.d/` when the console is used by many people. Sessions end on their own after an
idle period, and everything done in the console appears in the journal under the user who did it.

### What Cockpit is not

Cockpit is a convenient view, not a substitute for the command line during an exam, in a recovery shell, over a slow link
or in a script. It cannot repair a system that does not boot, and its pages hide details (a firewall rule shown in the
console may be only runtime). Use it to look around, then confirm anything important with `firewall-cmd`, `lsblk` or
`systemctl`, the way this course teaches.

## Visualize

```flow
title: Cockpit on a non-default port
steps:
  - { title: "Install and enable", text: "dnf install -y cockpit ; systemctl enable --now cockpit.socket" }
  - { title: "Drop-in", text: "cockpit.socket.d/listen.conf with an empty ListenStream= and the new port" }
  - { title: "SELinux", text: "semanage port -a -t websm_port_t -p tcp 9091" }
  - { title: "Firewall", text: "firewall-cmd --permanent --add-port=9091/tcp ; --reload" }
  - { title: "Restart and test", text: "daemon-reload, restart cockpit.socket, curl -k https://localhost:9091/" }
```

```layers
title: Socket activation
layers:
  - { title: "cockpit.socket", text: "always listening on the port; this is the unit you enable" }
  - { title: "cockpit.service", text: "started by systemd on the first connection, stopped when idle" }
  - { title: "System tools", text: "systemctl, journalctl, NetworkManager, storage tools do the real work" }
```

## Commands

| Task | Command |
|---|---|
| Enable the console | [[cmd:systemctl]] `systemctl enable --now cockpit.socket` |
| Check the listener | [[cmd:ss]] `ss -ltn 'sport = :9090'` |
| Open the firewall | [[cmd:firewall-cmd]] `firewall-cmd --permanent --add-service=cockpit` |
| Label a new port | [[cmd:semanage]] `semanage port -a -t websm_port_t -p tcp 9091` |
| Test from the shell | [[cmd:curl]] `curl -sk https://localhost:9090/ \| head` |
| Who may not log in | `cat /etc/cockpit/disallowed-users` |

## Annotated Output

```annotated
command: ss -ltn 'sport = :9090'
output: |
  State  Recv-Q Send-Q Local Address:Port Peer Address:Port
  LISTEN 0      4096               *:9090           *:*
notes:
  - { line: 2, text: "systemd itself listens on the port; cockpit.service may not be running yet." }
```

## Verify

- `systemctl is-enabled cockpit.socket` prints `enabled`; `ss -ltn` shows the expected port.
- `curl -sk https://localhost:PORT/` returns HTML that mentions Cockpit.
- `firewall-cmd --list-services --permanent` or `--list-ports --permanent` shows the access you intended.
- After a reboot the socket is listening again without any manual start.

## Common Mistakes

> [!MISTAKE]
> Enabling `cockpit.service` and expecting a listening port. The service is started by the socket; enable
> `cockpit.socket`.

- **Appending a second `ListenStream=`** in a drop-in without clearing the first: both ports are active.
- **Forgetting the SELinux port label** after changing the port: the socket fails to start with a permission error.
- **Opening the `cockpit` firewall service for a different port**: the service names 9090 only.
- **Logging in as root** and being refused; this is intentional.

## Why Did This Fail?

```diagnose
symptom: "After the port was changed to 9091 in a drop-in, systemctl restart cockpit.socket fails."
steps:
  - { check: "What does the unit say?", run: "systemctl status cockpit.socket; journalctl -u cockpit.socket -n 10", look_for: "Failed to listen on ... Permission denied" }
  - { check: "Is the port labeled for Cockpit?", run: "semanage port -l | grep websm_port_t", look_for: "9091 missing" }
cause: "SELinux does not allow systemd to bind a port that is not labeled for Cockpit."
fix: "semanage port -a -t websm_port_t -p tcp 9091 ; systemctl restart cockpit.socket ; firewall-cmd --permanent --add-port=9091/tcp ; firewall-cmd --reload"
```

## Exam Focus

> [!EXAM]
> Not an EX200 objective. The skills it uses (socket units, firewall services, port labels) are examined, with
> other services. Practise the pattern, not the product.

## Lab

Enable Cockpit, move it to port 9091 and make everything persistent.

::lab[COCKPIT-01]

## Quiz

::quiz

## Summary

- Cockpit is a web console that calls the normal system tools; you enable `cockpit.socket`, not the service.
- Open it with the `cockpit` firewall service, or with `--add-port` for another port.
- A new port needs a socket drop-in with a cleared `ListenStream=`, the `websm_port_t` label and a firewall rule.
- It complements the command line; it does not replace it.

## Cheat Sheet

```bash
dnf install -y cockpit ; systemctl enable --now cockpit.socket
firewall-cmd --permanent --add-service=cockpit ; firewall-cmd --reload
mkdir -p /etc/systemd/system/cockpit.socket.d
printf '[Socket]\nListenStream=\nListenStream=9091\n' > /etc/systemd/system/cockpit.socket.d/listen.conf
semanage port -a -t websm_port_t -p tcp 9091 ; systemctl daemon-reload ; systemctl restart cockpit.socket
curl -sk https://localhost:9091/ | head -3
```
