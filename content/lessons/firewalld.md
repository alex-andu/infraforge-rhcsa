---
id: firewalld
title: Restricting network access with firewalld
module: firewall
minutes: 40
level: intermediate
summary: Understand zones, services and ports, the runtime and permanent configurations, and how to open and close access persistently without locking yourself out.
objectives: [SEC-01, NET-04]
skills: [firewalld]
commands: [firewall-cmd, ss, curl, systemctl]
labs: [FW-01, FW-02, FW-03]
terms: [firewalld, zone, firewalld-service, runtime-config]
related: [systemd-services, selinux-fundamentals, networkmanager]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "firewall-cmd(1) manual page", url: "https://firewalld.org/documentation/man-pages/firewall-cmd.html" }
  - { title: "firewalld zones", url: "https://firewalld.org/documentation/zone/" }
---

## Introduction

A service that runs and listens is still unreachable if the firewall drops its traffic - and a service that should
not be exposed is a risk if the firewall lets traffic in. On RHEL, the host firewall is **[[firewalld]]**. It decides,
for every incoming connection, whether to accept it, based on the **[[zone]]** the traffic belongs to and the services
and ports allowed in that zone.

The hard part is not the syntax but the two configurations firewalld keeps. One is what is filtering traffic right
now; the other is what will be loaded at the next reload or boot. A rule added to only one of them either does not
work yet or disappears later. This lesson explains that model and the commands that keep both in step.

## Objectives

After this lesson you can:

- Inspect firewalld's state, default zone, active zones and what each zone allows.
- Allow and remove predefined services and individual ports, runtime and permanent (EX200: *Configure firewall settings using firewall-cmd/firewalld*).
- Restrict access by zone and source network (EX200: *Restrict network access using firewalld and firewall-cmd*).
- Verify from another host that the result is what the requirement asks for.

## Theory

### What firewalld filters

firewalld manages the kernel's nftables rules for you. It filters **incoming** connections to the host by default;
outgoing traffic and replies to connections the host started are allowed. Loopback traffic (`localhost`) is never
filtered, which is why testing a service only from the server itself proves nothing about the firewall.

firewalld is a systemd service: it must be running and enabled (`systemctl is-active firewalld`,
`systemctl is-enabled firewalld`). Stopping it does not "open" the firewall in a controlled way - it removes all
filtering. Never stop it to make a test pass.

### Zones

A zone is a trust level with its own list of allowed services, ports and other rules. Each network interface (and
optionally each source network) is assigned to exactly one zone; traffic arriving there is judged by that zone's
rules. Anything not assigned uses the **default zone**, which on RHEL is `public`.

Predefined zones range from `drop` (silently drop everything) and `block` (reject) through `public`, `external`,
`dmz`, `work`, `home` and `internal`, to `trusted` (accept everything). On a fresh RHEL system, `public` allows the
services `ssh`, `dhcpv6-client` and `cockpit` (the web console).

Most RHCSA tasks work on the default zone, so `--zone` can be omitted. When a requirement names a zone or a source
network, use `--zone=NAME`, and remember that a source assignment (`--add-source=10.20.0.0/24`) makes traffic from
that network use the named zone regardless of the interface.

### Services and ports

A **[[firewalld-service|firewalld service]]** is a named bundle of ports and protocols, defined in XML under
`/usr/lib/firewalld/services/` (custom ones in `/etc/firewalld/services/`). `http` is 80/tcp, `https` 443/tcp, `nfs`
2049/tcp, `mountd` and `rpc-bind` add the ports NFSv3 tools such as showmount need. Allowing a service is clearer than
allowing its port: the configuration documents intent and follows the service definition.

When no predefined service matches, allow the port directly: `--add-port=8443/tcp` or a range `--add-port=5000-5010/udp`.
A port always carries a protocol.

`firewall-cmd --get-services` lists every known service name and `firewall-cmd --info-service=NAME` shows what it opens.

### Runtime and permanent

firewalld keeps two configurations ([[runtime-config|runtime vs permanent]]):

- **Runtime** - what the kernel enforces now. Commands without `--permanent` change it immediately. It is lost on `--reload`, on a restart of firewalld and at reboot.
- **Permanent** - saved in `/etc/firewalld/` (zone files such as `/etc/firewalld/zones/public.xml`). Commands with `--permanent` change only this; nothing happens to traffic until the permanent configuration is loaded by `firewall-cmd --reload` or the next start.

Two reliable patterns make both agree:

1. Change permanent, then reload: `firewall-cmd --permanent --add-service=http` and `firewall-cmd --reload`.
2. Change runtime, test, then save: `firewall-cmd --add-service=http`, test, `firewall-cmd --runtime-to-permanent`.

The first is the safer habit for exam tasks. A reload drops runtime-only changes, so it also reveals whether
everything you rely on is really permanent.

### Removing access safely

Removing works the same way with `--remove-service` and `--remove-port`. Before removing anything over SSH, check that
`ssh` stays allowed in the zone your session uses; removing it from the permanent configuration and reloading ends
your ability to reconnect (the current session usually survives because of connection tracking, which makes the
mistake easy to miss until later).

### Beyond services and ports

Rich rules express conditions the simple options cannot, such as "allow http only from 10.20.0.0/24" or "log and
reject this source": `firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="10.20.0.0/24"
service name="http" accept'`. They are worth knowing for real work and appear in `man firewalld.richlanguage`, but most
exam requirements are met with zones, services and ports.

### Firewall and SELinux are different layers

If a service listens on a non-standard port, three things must agree: the service's configuration, the SELinux port
label (so the process may bind the port) and the firewall (so clients may reach it). The firewall error looks like a
timeout or "No route to host" from the client; the SELinux error appears on the server as a service that fails to
start. Diagnose them separately.

### Worked example: one network gets more than everyone else

Requirement: *"Everyone may reach the web site. Only the management network 10.20.0.0/24 may also reach port 9090."*

Words first: a **zone** is a set of rules for a level of trust; a **source** is a client address range; the **default
zone** judges traffic that no more specific zone claims. A packet is matched to a zone by its **source address first**,
then by the **interface** it arrived on, and only then falls into the default zone.

```bash
firewall-cmd --permanent --add-service=http                       # default zone: everybody, web only
firewall-cmd --permanent --new-zone=mgmt                           # a zone of our own
firewall-cmd --permanent --zone=mgmt --add-source=10.20.0.0/24     # who belongs to it
firewall-cmd --permanent --zone=mgmt --add-port=9090/tcp           # what it may use
firewall-cmd --reload
firewall-cmd --get-active-zones
```

Check: `--get-active-zones` now lists `mgmt` with `sources: 10.20.0.0/24` next to `public` with the interface.
**Trap:** a source-bound zone sees its clients' traffic *instead of* the default zone, so `mgmt` must also allow `http` and
`ssh`, or management hosts lose services everyone else keeps. A rule in a zone with no source and no interface (as in the
FW-03 lab) never matches.

### Rich rules, word by word

A **rich rule** is one sentence with a condition and an action, for what services and ports cannot say.

```bash
firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="10.20.0.0/24" service name="http" accept'
```

| Word | Meaning |
|---|---|
| `rule` | starts a rule |
| `family="ipv4"` | the address family; required when a source or destination address is used |
| `source address="..."` | the client condition; `destination address` constrains the target instead |
| `service name="http"` or `port port="8443" protocol="tcp"` | what the rule is about |
| `accept` / `reject` / `drop` | the action; `reject` answers with an error, `drop` stays silent |
| optional `log prefix="..." level="info"` | writes matches to the log |

Verify with `firewall-cmd --list-rich-rules`; remove with the same text and `--remove-rich-rule`. How rich rules rank
against ordinary services when both match (reject and drop rules are normally evaluated before accept rules) is listed
for real-VM verification; do not rely on mixing opposite actions for one source without testing it.

## Visualize

```flow
title: A connection to servera:80 from serverb
steps:
  - { title: "Packet arrives on eth0", text: "eth0 belongs to zone public" }
  - { title: "Zone rules", text: "service http (80/tcp) allowed?" }
  - { title: "Accepted", text: "delivered to the socket httpd listens on" }
  - { title: "Not allowed", text: "rejected - client sees 'No route to host'" }
```

```layers
title: Two configurations
layers:
  - { title: "Runtime", text: "filters traffic now; firewall-cmd without --permanent" }
  - { title: "Permanent", text: "/etc/firewalld/zones/*.xml; firewall-cmd --permanent" }
  - { title: "--reload", text: "runtime := permanent (runtime-only changes are lost)" }
  - { title: "--runtime-to-permanent", text: "permanent := runtime" }
```

## Commands

| Task | Command |
|---|---|
| Running? | [[cmd:firewall-cmd]] `firewall-cmd --state` |
| Default and active zones | `firewall-cmd --get-default-zone; firewall-cmd --get-active-zones` |
| What a zone allows | `firewall-cmd --list-all [--zone=public]` |
| Allow a service | `firewall-cmd --permanent --add-service=http` |
| Allow a port | `firewall-cmd --permanent --add-port=8443/tcp` |
| Remove a service | `firewall-cmd --permanent --remove-service=cockpit` |
| Apply permanent config | `firewall-cmd --reload` |
| Compare | `firewall-cmd --list-all` vs `firewall-cmd --permanent --list-all` |
| Source to zone | `firewall-cmd --permanent --zone=internal --add-source=10.20.0.0/24` |
| Test from another host | [[cmd:curl]] `curl -I http://servera/` |

```console
# firewall-cmd --permanent --add-service=http
success
# firewall-cmd --permanent --add-port=8443/tcp
success
# firewall-cmd --permanent --remove-service=cockpit
success
# firewall-cmd --reload
success
# firewall-cmd --list-services; firewall-cmd --list-ports
dhcpv6-client http ssh
8443/tcp
```

## Annotated Output

```annotated
command: firewall-cmd --list-all
output: |
  public (default, active)
    target: default
    ingress-priority: 0
    egress-priority: 0
    icmp-block-inversion: no
    interfaces: eth0
    sources:
    services: dhcpv6-client http ssh
    ports: 8443/tcp
    protocols:
    forward: yes
    masquerade: no
    forward-ports:
    source-ports:
    icmp-blocks:
    rich rules:
notes:
  - { line: 1, text: "The zone's name; **default** = used for unassigned traffic, **active** = it has interfaces or sources." }
  - { line: 6, text: "Traffic arriving on eth0 is judged by this zone." }
  - { line: 8, text: "Predefined services allowed. cockpit is gone, ssh is still here." }
  - { line: 9, text: "Ports allowed individually, always with a protocol." }
```

## Verify

- `firewall-cmd --list-all` (runtime) and `firewall-cmd --permanent --list-all` (permanent) must show the same services and ports.
- `firewall-cmd --reload` followed by `--list-all` proves the change is permanent.
- From **another host**: `curl http://servera/` or `nc -zv servera 8443` (or the lab's reachability check). Testing on the server itself bypasses the firewall.
- `systemctl is-active firewalld` and `is-enabled firewalld` - the firewall must still be running.

## Common Mistakes

> [!MISTAKE]
> `--permanent` without `--reload`: the rule is saved but traffic is still blocked until the next reboot.

- **Runtime only:** works now, disappears at the next reload or reboot.
- **Port instead of service (or the reverse)** when the requirement names one explicitly.
- **Forgetting the protocol:** `--add-port=8443` is invalid; write `8443/tcp`.
- **Testing from localhost:** loopback is not filtered.
- **Stopping firewalld** to make something work.
- **Removing ssh** from the zone your session uses.

## Why Did This Fail?

```diagnose
symptom: "The website works with curl on servera itself, but clients get 'No route to host'."
steps:
  - { check: "Does httpd listen on the network?", run: "ss -tlnp | grep ':80'", look_for: "0.0.0.0:80 or *:80, not only 127.0.0.1" }
  - { check: "Does the active zone allow http?", run: "firewall-cmd --get-active-zones; firewall-cmd --list-all", look_for: "http in services of the interface's zone" }
  - { check: "Is the rule permanent but not loaded?", run: "firewall-cmd --permanent --list-services", look_for: "http present here but not in the runtime list" }
cause: "The firewall rejects port 80: the service was never allowed, or only permanently without a reload."
fix: "firewall-cmd --permanent --add-service=http && firewall-cmd --reload, then test again from a client."
```

```diagnose
symptom: "A port opened yesterday is closed again after a reboot."
steps:
  - { check: "Permanent configuration", run: "firewall-cmd --permanent --list-ports", look_for: "the port missing" }
cause: "The rule was added only to the runtime configuration."
fix: "Add it with --permanent and reload (or use --runtime-to-permanent right after testing)."
```

## Exam Focus

> [!EXAM]
> Use `--permanent` then `--reload` for every change, then compare runtime and permanent `--list-all`. Read whether
> the task names a **service** or a **port**, and which zone.

- `firewall-cmd --get-services | tr ' ' '\n' | grep NAME` finds service names offline.
- After the exam's final reboot, firewalld must be running and your rules present.
- A service on a non-standard port may also need an SELinux port label.

## Lab

Allow a web service and an API port permanently, close the web console, and verify from another machine.

::lab[FW-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[FW-02]

::lab[FW-03]

## Quiz

::quiz

## Summary

- firewalld assigns traffic to zones; each zone allows services, ports and sources. The default zone on RHEL is `public`.
- Services are named port bundles; ports need a protocol.
- Runtime = now; permanent = after reload and boot. Use `--permanent` + `--reload`.
- Loopback is not filtered - test from another host.
- Keep firewalld running and enabled; never remove ssh from your own zone.

## Cheat Sheet

```bash
firewall-cmd --state
firewall-cmd --get-default-zone; firewall-cmd --get-active-zones
firewall-cmd --list-all; firewall-cmd --permanent --list-all
firewall-cmd --get-services; firewall-cmd --info-service=nfs
firewall-cmd --permanent --add-service=http
firewall-cmd --permanent --add-port=8443/tcp
firewall-cmd --permanent --remove-service=cockpit
firewall-cmd --permanent --zone=internal --add-source=10.20.0.0/24
firewall-cmd --reload
firewall-cmd --runtime-to-permanent        # after testing runtime changes
systemctl enable --now firewalld
curl -I http://server/    # from ANOTHER host
```
