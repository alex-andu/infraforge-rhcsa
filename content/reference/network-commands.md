---
id: network-commands
title: Network commands
summary: Which command reads the network state, which one changes it persistently, and how to test reachability and name resolution layer by layer with ip, nmcli, ss, ping, tracepath, dig, host, getent, hostnamectl and curl.
order: 80
group: commands
---

On RHEL 10, **NetworkManager owns the configuration**: `nmcli` changes connection profiles that survive a reboot,
while `ip` shows (and can change, only until reboot) the kernel's live state. Testing goes from the bottom up: link,
address, route, name resolution, then the service port. The profile procedures are in the
[networking cheat sheet](/cheatsheets/networking).

## Read the state

| Question | Command | Look for |
|---|---|---|
| Interfaces and link state | `ip -br link` | `UP` / `DOWN`, `NO-CARRIER` |
| Addresses (IPv4 and IPv6) | `ip -br addr`, `ip addr show ens19` | `10.20.0.61/24`, `fd00:20::61/64` |
| Routes, default gateway | `ip route`, `ip -6 route` | `default via 10.20.0.1 dev ens19` |
| Which route a destination uses | `ip route get 10.30.0.5` | the device and source address |
| Neighbours (ARP / NDP) | `ip neigh` | `REACHABLE`, `FAILED` |
| Devices and their profile | `nmcli device status` | `connected` + the profile name |
| Profiles | `nmcli connection show`, `nmcli con show --active` | the profile is active on the right device |
| Stored settings of a profile | `nmcli -f ipv4.method,ipv4.addresses,ipv4.gateway,ipv4.dns,connection.autoconnect con show storage` | what will apply at boot |
| Live settings from the profile | `nmcli -f IP4,IP6 con show storage` (or `nmcli device show ens19`) | what is applied now |
| DNS servers in use | `cat /etc/resolv.conf` | `nameserver` lines (written by NetworkManager) |
| Host name | `hostnamectl`, `hostname -f` | `Static hostname: servera.lab.example.com` |
| Listening ports | `ss -tlnp`, `ss -ulnp` | the process and the address it listens on |
| Open connections | `ss -tnp` | `ESTAB` lines with peers |
| Profile files | `ls -l /etc/NetworkManager/system-connections/` | `NAME.nmconnection`, mode `600` |

> [!WARNING]
> `ip addr` shows what the kernel has **now**, `nmcli con show NAME` shows what is **stored**. They differ after
> `nmcli con mod` until you run `nmcli con up NAME`, and after `ip addr add` until the next reboot (which removes
> it). The grader reboots: trust the profile, then confirm with `ip` after `con up`.

## Change it persistently

| Change | Persistent command (NetworkManager) | Runtime-only equivalent (lost at reboot) |
|---|---|---|
| New static profile | `nmcli con add type ethernet ifname ens19 con-name storage ipv4.method manual ipv4.addresses 10.20.0.61/24` | `ip addr add 10.20.0.61/24 dev ens19` |
| Gateway | `nmcli con mod storage ipv4.gateway 10.20.0.1` | `ip route add default via 10.20.0.1` |
| Extra address | `nmcli con mod storage +ipv4.addresses 10.20.0.62/24` | `ip addr add 10.20.0.62/24 dev ens19` |
| Static route | `nmcli con mod storage +ipv4.routes "10.30.0.0/24 10.20.0.254"` | `ip route add 10.30.0.0/24 via 10.20.0.254` |
| DNS servers, search domain | `nmcli con mod storage ipv4.dns "10.20.0.53" ipv4.dns-search lab.example.com` | editing `/etc/resolv.conf` (rewritten by NM) |
| IPv6 static | `nmcli con mod storage ipv6.method manual ipv6.addresses fd00:20::61/64` | `ip -6 addr add fd00:20::61/64 dev ens19` |
| Back to DHCP | `nmcli con mod storage ipv4.method auto ipv4.addresses "" ipv4.gateway ""` | - |
| Start at boot | `nmcli con mod storage connection.autoconnect yes` | - |
| Apply profile changes | `nmcli con up storage` | - |
| Host name | `hostnamectl set-hostname servera.lab.example.com` | `hostname servera` |
| Local name entry | add `10.20.0.62 serverb.lab.example.com serverb` to `/etc/hosts` | - |

> [!TIP]
> Never modify the management interface of a lab machine (see [the lab environment](/reference/lab-environment)).
> On a second interface, after `nmcli con up`, re-run `ip -br addr` and one `ping` before moving on.

## Test layer by layer

| Layer | Test | Success looks like | If it fails, check |
|---|---|---|---|
| 1. Link | `ip -br link show ens19` | `UP` | `nmcli device status`, the cable/virtual NIC |
| 2. Address | `ip -br addr show ens19` | the expected address and prefix | the profile is active (`nmcli con up storage`) |
| 3. Local subnet | `ping -c 3 10.20.0.62` | `3 received` | prefix length, the peer, `ip neigh` |
| 4. Gateway and beyond | `ping -c 3 10.20.0.1`, `ip route get 10.30.0.5` | replies; the right `via` | `ipv4.gateway`, `ipv4.routes` |
| 5. The path | `tracepath -n 10.30.0.5` | hops up to the destination | where the hops stop |
| 6. Name resolution as programs see it | `getent hosts serverb.lab.example.com` | an address | `/etc/hosts`, `/etc/resolv.conf`, `nsswitch.conf` |
| 7. DNS server directly | `dig serverb.lab.example.com`, `host serverb.lab.example.com` | `status: NOERROR` and an `ANSWER` | the DNS server, `ipv4.dns` |
| 8. Service port | `curl -sI http://serverb.lab.example.com/`, `timeout 3 bash -c '</dev/tcp/serverb/22' && echo open` | an HTTP status / `open` | on the server: `ss -tlnp`, firewalld, SELinux port label |
| 9. Application | `ssh maria@serverb`, `showmount -e serverb`, `curl -v URL` | the application answers | the service's journal |

IPv6 versions: `ping -6 -c 3 fd00:20::62`, `tracepath -6 fd00:20::62`, `ip -6 route get fd00:30::5`.

## dig vs host vs getent

| Tool | Package | Asks | Uses `/etc/hosts` | Use it to |
|---|---|---|---|---|
| `getent hosts NAME` (also `getent ahosts`) | `glibc` (always there) | the sources in `/etc/nsswitch.conf` (`files dns`) | **yes** | see what `ssh`, `curl`, `mount` will get |
| `dig NAME`, `dig -x IP`, `dig @10.20.0.53 NAME` | `bind-utils` | a DNS server directly | no | debug DNS records and the server itself |
| `host NAME`, `host IP` | `bind-utils` | a DNS server directly | no | a quick, short DNS answer |
| `ping NAME` | `iputils` | nsswitch (like getent) | yes | combine resolution and reachability |

> [!MISTAKE]
> `dig` failing while `ssh serverb` works is not a contradiction: the name is probably in `/etc/hosts`, which
> `dig` ignores. Use `getent hosts` to check what applications resolve, and `dig` only to test DNS.

`dig` and `host` may be missing on a minimal install: `dnf install -y bind-utils`. `tracepath` comes with
`iputils`; `traceroute` is a separate package.

## curl for quick service tests

| You want | Command |
|---|---|
| Status line and headers only | `curl -I http://servera.lab.example.com/` |
| Body, silent, fail on HTTP errors | `curl -sf http://servera.lab.example.com:82/index.html` |
| Full conversation (connect, TLS, headers) | `curl -v https://servera.lab.example.com/` |
| Ignore a self-signed certificate (test only) | `curl -k https://servera.lab.example.com/` |
| Download to a file | `curl -o /root/tools.rpm http://repo.lab.example.com/extra/tools-1.2-1.el10.x86_64.rpm` |
| Timeout instead of hanging | `curl --connect-timeout 5 -I http://serverb.lab.example.com/` |

| curl says | Usually means |
|---|---|
| `Could not resolve host` | name resolution (layer 6/7) |
| `No route to host` | firewalld on the server rejects the port (its default answer), or there really is no route |
| `Connection timed out` | packets are dropped (a `drop` zone or target), the host is down, or the route is wrong |
| `Connection refused` | the host answered, but nothing listens on that port (or only on `127.0.0.1`) |
| `403 Forbidden` from Apache | file permissions or SELinux labels on the content |

Commands: [[cmd:nmcli]], [[cmd:ip]], [[cmd:ss]], [[cmd:ping]], [[cmd:getent]], [[cmd:hostnamectl]], [[cmd:curl]].
Lesson: [NetworkManager](/learn/networkmanager). Ports by service: [Ports and services](/reference/ports-services).

::lab[NET-02]

::lab[NET-03]
