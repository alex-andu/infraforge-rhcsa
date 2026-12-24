---
id: networkmanager
title: Networking with NetworkManager
module: networking
minutes: 50
level: intermediate
summary: Configure persistent static IPv4 and IPv6 addressing, gateways, DNS and host names with nmcli, and verify the result in the kernel and the resolver.
objectives: [NET-01, NET-02, NET-03]
skills: [networkmanager, ip-addressing, name-resolution]
commands: [nmcli, ip, ping, getent, hostnamectl]
labs: [NET-01, NET-02, NET-03, INT-14]
terms: [networkmanager, connection-profile, keyfile, autoconnect, cidr, netmask, broadcast-address, link-local, default-gateway, nsswitch, hosts-file, fqdn]
related: [ssh-keys, firewalld]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "nmcli(1) manual page", url: "https://networkmanager.dev/docs/api/latest/nmcli.html" }
  - { title: "nm-settings-nmcli(5): connection properties", url: "https://networkmanager.dev/docs/api/latest/nm-settings-nmcli.html" }
---

## Introduction

A server is only useful if it is reachable at the right address, under the right name, after every reboot. On RHEL
10, all of that is the job of **[[networkmanager|NetworkManager]]**. You describe the configuration you want in a
**connection profile**, NetworkManager applies it to an interface, and it re-applies it at every boot.

Many people learn networking with `ip addr add`, which works instantly and disappears at the next reboot - or sooner,
when NetworkManager reconciles the interface. This lesson teaches the persistent way: the profile model, the `nmcli`
commands that create and modify profiles, the properties that matter for IPv4 and IPv6, local name resolution, and how
to verify both what is stored and what the kernel is actually using.

## Objectives

After this lesson you can:

- Explain devices, connection profiles and keyfiles, and find which profile an interface uses.
- Configure static IPv4 and IPv6 addresses, a gateway and DNS servers persistently (EX200: *Configure IPv4 and IPv6 addresses*).
- Make a connection start automatically at boot (EX200: *Configure network services to start automatically at boot*).
- Set the host name and configure local name resolution (EX200: *Configure hostname resolution*).
- Verify the result with `ip`, `nmcli`, `getent` and `ping`, without breaking your own connection.

## Theory

### Devices and connection profiles

NetworkManager distinguishes two things:

- A **device** is a network interface the kernel knows: `ens18`, `ens19`, `eth0`, `lo`. Names on RHEL are
  "predictable" - they derive from the hardware slot, so they stay stable across reboots.
- A **[[connection-profile|connection profile]]** (a "connection") is a named set of settings: addresses, gateway,
  DNS, routes, whether it starts automatically. A profile can be bound to one interface name (`connection.interface-name`)
  or be generic.

A device has at most one **active** connection; there may be several profiles that could apply to it. `nmcli device
status` shows each device with its state and active profile. If NetworkManager finds a new Ethernet device without a
matching profile, it may create an automatic one called "Wired connection 1"; you can modify it or replace it with
your own and delete the automatic one so they do not compete at boot.

On RHEL 10, profiles are stored only as **[[keyfile|keyfiles]]** - INI-style files in
`/etc/NetworkManager/system-connections/NAME.nmconnection`, mode 600. The old `ifcfg-*` files and network-scripts are
gone. You can edit keyfiles by hand (then run `nmcli connection reload`), but `nmcli` validates every value and is the
safer tool.

### Properties that matter

Properties are written `setting.property`. For an Ethernet profile with static addressing:

- `connection.id` (the name, set by `con-name`), `connection.interface-name` (`ifname`), `connection.autoconnect`
- `ipv4.method` - `auto` (DHCP), `manual` (static), `disabled`
- `ipv4.addresses` - one or more addresses with [[cidr|CIDR prefixes]], comma-separated: `10.20.0.61/24`
- `ipv4.gateway` - the [[default-gateway|default gateway]]; omit it on an isolated network
- `ipv4.dns` and `ipv4.dns-search` - DNS servers and search domains
- `ipv4.routes` - extra static routes: `"192.168.100.0/24 10.20.0.254"`
- `ipv6.method` - `auto` (router advertisements/SLAAC, plus DHCPv6 if advertised), `dhcp`, `manual`, `link-local`, `disabled`
- `ipv6.addresses`, `ipv6.gateway`, `ipv6.dns` - as for IPv4
- `ipv4.never-default yes` - the profile never installs a default route, even when a gateway or DHCP offers one. Use it on a second interface that must not carry general traffic.
- `connection.zone` - the [[firewalld]] zone this connection's interface is placed in whenever it connects (`nmcli con mod NAME connection.zone internal`).

With `nmcli connection modify`, a property name replaces the value, `+property` appends to a list (a second address,
another DNS server), and `-property` removes one entry.

### Stored versus applied

Changing a profile writes the keyfile; it does **not** change the running interface. To apply, re-activate the profile
with `nmcli connection up NAME` (or `nmcli device reapply DEV`). Forgetting this step is the most common networking
mistake - `nmcli connection show NAME` shows the new values while `ip addr` still shows the old ones.

[[autoconnect|Autoconnect]] is what makes a profile come up at boot. New profiles default to `connection.autoconnect
yes`; check it explicitly when a requirement says "persistent".

### Netmask, prefix and broadcast

An IPv4 address has a network part and a host part. The prefix length after the slash says how many leading bits are the network
part, and the [[netmask]] writes the same thing in dotted form: `/24` is `255.255.255.0`, `/26` is `255.255.255.192`, `/30` is
`255.255.255.252`. The first address of the block is the network address, the last is the [[broadcast-address|broadcast address]],
and the addresses in between are hosts. To find the block of `10.20.0.61/26`: the interesting octet is the last one, the block size
is 256 − 192 = 64, so the blocks start at 0, 64, 128 and 192; 61 lies in the first block, so the network is `10.20.0.0`, the
broadcast `10.20.0.63`, and the usable hosts `10.20.0.1` to `10.20.0.62`. A second example: `192.168.7.130/25` has block size
128, so it lies in the block `192.168.7.128` to `192.168.7.255`.

Two practical rules follow. A host can send directly only to addresses in its own block, and everything else goes through the
gateway, which must therefore be an address **inside** the block (`10.20.0.100` is not a valid gateway for `10.20.0.61/26`). And
two machines meant to talk without a router need the same network address under the same prefix: a mistyped `/24` that should
have been `/26` can silently break communication with a neighbour.

### IPv6 basics for the exam

IPv6 addresses are 128 bits written as eight hexadecimal groups; leading zeros in a group may be dropped, and `::` compresses
one run of zero groups (only one per address, and the longest run, the first if two are equal), so
`fd00:1f:0:0:0:0:0:10` is `fd00:1f::10` and `2001:db8:0:0:1:0:0:1` is `2001:db8::1:0:0:1`. Every IPv6-enabled interface also has a [[link-local]] address in `fe80::/64`,
created automatically; do not confuse it with the address you configure. A static IPv6 configuration therefore needs
`ipv6.method manual` and `ipv6.addresses ADDR/64`; with `method auto`, an additional address may appear from router
advertisements on networks that send them.

Test IPv6 with `ping -6 ADDRESS`. A link-local address works only together with the interface it is reached through, written
after a percent sign: `ping -6 fe80::5054:ff:fe12:3456%ens19`. `ip -6 address show DEV` lists the addresses of one interface, and
`ip -6 route` the IPv6 routes.

### Host names and name resolution

The static host name is stored in `/etc/hostname` and set with [[cmd:hostnamectl]] `set-hostname`. Use the
[[fqdn|fully qualified name]] when a requirement gives one. The plain `hostname NAME` command changes only the
running name and is lost at reboot.

When a program resolves a name, the C library follows the `hosts:` line of [[nsswitch|/etc/nsswitch.conf]], on RHEL
`files dns myhostname`: first [[hosts-file|/etc/hosts]], then DNS, then the local host name. An `/etc/hosts` line
lists an address, a canonical name and optional aliases:

`10.20.0.50  files.lab.example  files`

DNS servers come from the active profiles' `ipv4.dns`/`ipv6.dns` (or from DHCP); NetworkManager writes them into
`/etc/resolv.conf`. Do not edit resolv.conf by hand on a NetworkManager system - it will be overwritten. Use
[[cmd:getent]] `hosts NAME` to test resolution the way applications do; `dig` and `nslookup` (bind-utils) query DNS only
and ignore /etc/hosts.

### Do not cut the branch you sit on

Changing the profile of the interface carrying your SSH session can disconnect you - for example, setting a wrong
address or gateway and running `nmcli connection up`. On real systems keep console access available. In InfraForge
network labs, the first NIC is the platform's management link and the lab asks you to configure an additional NIC
that you own completely.

### A static route, word by word

A **route** is a rule that tells the kernel where to send packets for a destination. Without a matching route, traffic
goes to the **default route** (the gateway). A **static route** is one you add yourself, because some network lives
behind a different router than the default one.

Requirement: *"Traffic for 172.16.5.0/24 must go through 10.20.0.254; everything else keeps using the normal gateway."*

```bash
nmcli connection modify lab-static +ipv4.routes "172.16.5.0/24 10.20.0.254"
nmcli connection up lab-static
ip route
```

| Piece | Meaning |
|---|---|
| `connection modify lab-static` | change the stored profile, not the running kernel |
| `+ipv4.routes` | the `+` **appends** to the list; without it the list is replaced and older routes vanish |
| `172.16.5.0/24` | destination network in CIDR form (*Classless Inter-Domain Routing*): network address and prefix length |
| `10.20.0.254` | the **next hop**, which must be reachable directly, i.e. inside a network this host already has an address in |
| optional third word | a **metric** (cost); when two routes match, the lower metric wins |
| `connection up` | re-activate the profile so the kernel receives the route |

Proof, in `ip route`: `172.16.5.0/24 via 10.20.0.254 dev eth1 proto static`. `proto static` means "configured", `proto kernel`
means "created because the interface has an address". `ip route get 172.16.5.9` asks the kernel which route it would use
for one destination. A route added with `ip route add` works at once but is gone after a reboot; the profile is what persists.

### Diagnose by layers

When "the network does not work", walk from the bottom and stop at the first failure. Each layer has one command.

| Layer | Question | Command | A failure means |
|---|---|---|---|
| Link | Is the interface up and connected? | `nmcli device status`, `ip -br link` | `disconnected`/`DOWN`: profile not active or autoconnect off |
| Address | Does it have the right address and prefix? | `ip -br addr` | no address, or `/16` instead of `/24` |
| Route | Is there a gateway or a route to the target? | `ip route`, `ip route get ADDR` | no `default via`, or the route uses the wrong device |
| Reachability | Does the target answer? | `ping -c2 ADDR` | timeouts: gateway, remote host or a firewall |
| Name | Does the name resolve? | `getent hosts NAME`, `dig NAME` | works by address but not by name: DNS or `/etc/hosts` |
| Service | Does the port answer? | `ss -tln`, `curl`, `nc -zv HOST PORT` | host reachable, port closed: service or firewall |

Typical stories: an address with the wrong prefix breaks routing silently (the host believes the peer is not local); a
second NIC with a gateway steals the default route (`ipv4.never-default yes`); a name that resolves with `getent` but not
with `dig` is in `/etc/hosts`.

## Visualize

```layers
title: From profile to packets
layers:
  - { title: "Keyfile", text: "/etc/NetworkManager/system-connections/lab-static.nmconnection" }
  - { title: "Connection profile", text: "ipv4.method manual, ipv4.addresses, autoconnect yes" }
  - { title: "nmcli connection up", text: "NetworkManager activates the profile on the device" }
  - { title: "Kernel state", text: "ip addr / ip route show the result" }
  - { title: "Name resolution", text: "/etc/hosts → DNS (resolv.conf written by NM)" }
```

```flow
title: Changing an existing profile
steps:
  - { title: "nmcli con mod", text: "writes the keyfile" }
  - { title: "nmcli con up", text: "applies it now" }
  - { title: "ip -br addr", text: "kernel shows it" }
  - { title: "reboot", text: "autoconnect re-applies it" }
```

## Commands

| Task | Command |
|---|---|
| Devices and active profiles | [[cmd:nmcli]] `nmcli device status` |
| All profiles | `nmcli connection show` |
| New static profile | `nmcli con add type ethernet ifname ens19 con-name lab-static ipv4.method manual ipv4.addresses 10.20.0.61/24` |
| Add IPv6 to it | `nmcli con mod lab-static ipv6.method manual ipv6.addresses fd00:1f::10/64` |
| Gateway and DNS | `nmcli con mod lab-static ipv4.gateway 10.20.0.1 ipv4.dns 10.20.0.53` |
| Second address | `nmcli con mod lab-static +ipv4.addresses 10.20.0.62/24` |
| Apply | `nmcli con up lab-static` |
| Kernel view | [[cmd:ip]] `ip -br addr`, `ip route`, `ip -6 route` |
| Host name | [[cmd:hostnamectl]] `hostnamectl set-hostname servera.lab.example` |
| Test resolution and reachability | `getent hosts files`, [[cmd:ping]] `ping -c 2 files` |

```console
# nmcli device status
DEVICE  TYPE      STATE                   CONNECTION
ens18   ethernet  connected               cloud-init ens18
ens19   ethernet  connected               Wired connection 1
lo      loopback  connected (externally)  lo
# nmcli con add type ethernet ifname ens19 con-name lab-static ipv4.method manual ipv4.addresses 10.20.0.61/24 ipv6.method manual ipv6.addresses fd00:1f::10/64
Connection 'lab-static' (0c1f6a52-...) successfully added.
# nmcli con delete "Wired connection 1"
# nmcli con up lab-static
Connection successfully activated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/5)
# ip -br addr show ens19
ens19            UP             10.20.0.61/24 fd00:1f::10/64 fe80::be24:11ff:fe5d:7e1f/64
```

## Annotated Output

```annotated
command: nmcli -f connection.id,connection.interface-name,connection.autoconnect,ipv4.method,ipv4.addresses,ipv4.gateway,ipv6.method,ipv6.addresses connection show lab-static
output: |
  connection.id:                          lab-static
  connection.interface-name:              ens19
  connection.autoconnect:                 yes
  ipv4.method:                            manual
  ipv4.addresses:                         10.20.0.61/24
  ipv4.gateway:                           --
  ipv6.method:                            manual
  ipv6.addresses:                         fd00:1f::10/64
notes:
  - { line: 2, text: "The profile is bound to one interface name, so it can never be applied to the management NIC by accident." }
  - { line: 3, text: "`yes` = activated at boot. This is the persistence half of most networking tasks." }
  - { line: 4, text: "manual = static. With `auto` the configured addresses would be added to DHCP's." }
  - { line: 6, text: "`--` means no gateway: correct for a network that only reaches its own subnet." }
  - { line: 8, text: "The configured IPv6 address. The kernel also adds an fe80:: link-local address that is not part of the profile." }
```

## Verify

- Stored configuration: `nmcli connection show NAME` (or with `-f` for chosen properties).
- Applied configuration: `ip -br addr show DEV`, `ip route`, `ip -6 route`.
- DNS in use: `cat /etc/resolv.conf` (generated) and `getent hosts NAME`.
- Reachability: `ping -c 2 ADDRESS` from this host and from another host on the same network.
- Persistence: `connection.autoconnect yes`, and finally a reboot (in labs: **Check with reboot**).

## Common Mistakes

> [!MISTAKE]
> Modifying a profile without `nmcli connection up` - the keyfile is right, the interface is not.

- **`ip addr add` as the solution.** Not persistent, and NetworkManager may remove it.
- **Forgetting `ipv4.method manual`** when converting a DHCP profile to static.
- **Two autoconnect profiles for one interface.** Either can win at boot. Delete or set `autoconnect no` on the one you do not use.
- **A gateway on every interface.** Only one default route is normally wanted; extra gateways create competing defaults.
- **Editing /etc/resolv.conf by hand.** NetworkManager rewrites it; set `ipv4.dns` on the profile instead.
- **Using `hostname NAME`** instead of `hostnamectl set-hostname`.
- **Testing an /etc/hosts entry with dig.** dig ignores /etc/hosts; use getent.

## Why Did This Fail?

```diagnose
symptom: "nmcli connection show says ipv4.addresses 10.20.0.61/24, but ip addr still shows the old address."
steps:
  - { check: "Which profile is active on the device?", run: "nmcli device status", look_for: "the CONNECTION column for the device" }
  - { check: "Was the modified profile re-activated?", run: "nmcli con up lab-static", look_for: "Connection successfully activated" }
  - { check: "Does the kernel agree now?", run: "ip -br addr show ens19", look_for: "the new address" }
cause: "The profile was modified but not re-applied (or another profile is the active one on that device)."
fix: "nmcli con up PROFILE; delete or disable competing profiles for the same interface."
```

```diagnose
symptom: "ping files.lab.example fails with 'Name or service not known', but ping to the IP works."
steps:
  - { check: "How does the system resolve it?", run: "getent hosts files.lab.example", look_for: "no output" }
  - { check: "Is there a hosts entry?", run: "grep files /etc/hosts", look_for: "address first, then the name" }
  - { check: "Which DNS servers are used?", run: "cat /etc/resolv.conf; nmcli -f ipv4.dns con show lab-static", look_for: "a reachable DNS server, if DNS is expected to answer" }
cause: "Neither /etc/hosts nor the configured DNS knows the name (or the hosts line has the fields reversed)."
fix: "Add '10.20.0.50 files.lab.example files' to /etc/hosts, or set the right ipv4.dns and re-activate the profile."
```

## Exam Focus

> [!EXAM]
> Networking tasks are graded after a reboot. Create or modify the profile with every property in one command,
> `nmcli con up` it, check `ip -br addr`, and confirm autoconnect. `man nmcli-examples` contains ready-made command
> shapes and is available offline.

- Static IPv4: `ipv4.method manual ipv4.addresses A/P ipv4.gateway G ipv4.dns D`.
- Static IPv6: `ipv6.method manual ipv6.addresses A/64`.
- Host name: `hostnamectl set-hostname FQDN`.
- Local names: `/etc/hosts`, verified with `getent hosts`.

## Lab

Configure a second interface with static IPv4 and IPv6 and add a local name - without touching the management link.

::lab[NET-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[NET-02]

::lab[NET-03]

## Quiz

::quiz

## Summary

- NetworkManager applies connection profiles to devices; RHEL 10 stores profiles as keyfiles.
- `nmcli con add` / `mod` writes the profile; `nmcli con up` applies it; `autoconnect yes` re-applies it at boot.
- `ipv4.method manual` + `ipv4.addresses` (+ gateway, dns) for static IPv4; the `ipv6.*` properties for IPv6.
- `+property` appends, `-property` removes list entries.
- `hostnamectl set-hostname` sets the persistent host name; `/etc/hosts` is consulted before DNS per nsswitch.conf.
- Verify stored state with nmcli, applied state with ip, resolution with getent.

## Cheat Sheet

```bash
nmcli device status; nmcli connection show
nmcli con add type ethernet ifname ens19 con-name lab-static \
  ipv4.method manual ipv4.addresses 10.20.0.61/24 ipv4.gateway 10.20.0.1 ipv4.dns 10.20.0.53 \
  ipv6.method manual ipv6.addresses fd00:1f::10/64 connection.autoconnect yes
nmcli con mod lab-static +ipv4.addresses 10.20.0.62/24     # add a second address
nmcli con mod lab-static ipv4.dns-search lab.example
nmcli con up lab-static                                     # apply changes
nmcli con delete "Wired connection 1"
nmcli -f ipv4.addresses,ipv4.gateway con show lab-static
ip -br addr; ip route; ip -6 route
hostnamectl set-hostname servera.lab.example
echo '10.20.0.50 files.lab.example files' >> /etc/hosts
getent hosts files; ping -c 2 files
```
