---
id: firewalld
title: firewalld
summary: Zones, services, ports and sources with firewall-cmd, runtime versus permanent configuration, and how to prove from another host that the rule works.
order: 6
modules: [firewall]
objectives: [SEC-01, NET-04]
commands: [firewall-cmd, systemctl, ss, curl, nmcli, semanage]
---

## Do it

### State

| Task | Command |
|---|---|
| Running? (must be, at the end) | `firewall-cmd --state; systemctl is-enabled firewalld` |
| Default zone / zones in use | `firewall-cmd --get-default-zone; firewall-cmd --get-active-zones` |
| Everything in the default zone (runtime) | `firewall-cmd --list-all` |
| The same, as saved on disk | `firewall-cmd --permanent --list-all` |
| Another zone | `firewall-cmd --list-all --zone=internal` |
| Known service names / what one opens | `firewall-cmd --get-services; firewall-cmd --info-service=nfs` |
| Zone of an interface | `firewall-cmd --get-zone-of-interface=ens19` |

### Services and ports (default zone `public`)

| Task | Command |
|---|---|
| Open a service, permanently | `firewall-cmd --permanent --add-service=http` |
| Several at once | `firewall-cmd --permanent --add-service={http,https}` |
| Open a port / a range | `firewall-cmd --permanent --add-port=8080/tcp; firewall-cmd --permanent --add-port=5000-5010/udp` |
| Close a service / a port | `firewall-cmd --permanent --remove-service=cockpit; firewall-cmd --permanent --remove-port=8080/tcp` |
| Load the permanent config into runtime | `firewall-cmd --reload` |
| In one go, both runtime and permanent | `firewall-cmd --add-service=http; firewall-cmd --permanent --add-service=http` |
| Try in runtime, then save what works | `firewall-cmd --add-port=8443/tcp` ... test ... `firewall-cmd --runtime-to-permanent` |
| Temporary rule that expires | `firewall-cmd --add-service=ftp --timeout=10m` |

### Zones and sources

| Task | Command |
|---|---|
| Change the default zone (runtime + permanent) | `firewall-cmd --set-default-zone=internal` |
| Traffic from a subnet uses another zone | `firewall-cmd --permanent --zone=internal --add-source=10.20.0.0/24` |
| Put an interface in a zone (NetworkManager) | `nmcli con mod ens19 connection.zone internal; nmcli con up ens19` |
| Same with firewall-cmd | `firewall-cmd --permanent --zone=internal --change-interface=ens19` |
| Open a service only in that zone | `firewall-cmd --permanent --zone=internal --add-service=mysql` |

### Rich rules (allow or block one source)

| Task | Command |
|---|---|
| SSH only from one subnet | `firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="10.20.0.0/24" service name="ssh" accept'` |
| Reject one host | `firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="10.20.0.99" reject'` |
| List them | `firewall-cmd --list-rich-rules` |

### Service on a non-standard port: three layers

```bash
semanage port -a -t http_port_t -p tcp 8088        # SELinux allows httpd to bind 8088
firewall-cmd --permanent --add-port=8088/tcp       # firewall lets clients in
firewall-cmd --reload
systemctl restart httpd; ss -tlnp | grep 8088      # the service really listens there
```

## Verify

| Check | Command | Look for |
|---|---|---|
| Rule active now | `firewall-cmd --list-all` | `services: ... http` or `ports: 8080/tcp` |
| Rule saved | `firewall-cmd --permanent --list-all` | the same lines as runtime |
| One question, one answer | `firewall-cmd --query-service=http; firewall-cmd --permanent --query-service=http` | `yes` and `yes` |
| Right zone for the traffic | `firewall-cmd --get-active-zones` | the interface or source under the zone you edited |
| Service listens on the network | `ss -tlnp \| grep ':80 '` | `0.0.0.0:80` or `*:80`, not only `127.0.0.1` |
| Works from outside | from another host: `curl -I http://servera.lab.example/` | `HTTP/1.1 200 OK` (a timeout means filtered) |
| Firewall stays on | `systemctl is-active firewalld; systemctl is-enabled firewalld` | `active`, `enabled` |

## Make it persistent

| Command | Runtime | Permanent | Survives `--reload` / reboot |
|---|---|---|---|
| `firewall-cmd --add-service=http` | yes | no | no |
| `firewall-cmd --permanent --add-service=http` | no (until `--reload`) | yes | yes |
| both of the above, or `--permanent` + `--reload` | yes | yes | yes |
| `firewall-cmd --runtime-to-permanent` | - | copies runtime to permanent | yes |
| `firewall-cmd --set-default-zone=ZONE` | yes | yes | yes |

- Permanent configuration is written to `/etc/firewalld/zones/ZONE.xml`; defaults live in `/usr/lib/firewalld/`.
- `firewalld` itself must be enabled: `systemctl enable --now firewalld`.

## Traps

- Runtime-only rules: everything works, then the reboot erases them. Use `--permanent` and `--reload`.
- `--permanent` without `--reload`: saved, but not active yet; a test right now fails.
- `--reload` after runtime-only experiments throws them away: run `--runtime-to-permanent` first if you want them.
- Wrong zone: the interface or source is in another zone than the one you opened. Check `--get-active-zones`.
- Missing protocol: `--add-port=8080` is an error; write `8080/tcp`.
- `http` opens only 80; HTTPS needs `https` (443). Check with `--info-service=NAME`.
- Port open but nothing answers: the service listens on `127.0.0.1` only, or SELinux blocks the port (`semanage port -l`).
- Testing from the server itself: local traffic is not filtered by zones. Test from another machine.
- Stopping or disabling firewalld "to make it work" is never the fix: the task fails and the host is exposed. Find the missing rule.

## Where to look

- Man pages: `firewall-cmd(1)`, `firewalld.zones(5)`, `firewalld.zone(5)`, `firewalld.richlanguage(5)` (rich rule examples), `firewalld.service(5)`.
- Files: `/etc/firewalld/firewalld.conf` (`DefaultZone=`), `/etc/firewalld/zones/`, `/usr/lib/firewalld/services/*.xml` (what each service opens).
- Glossary: [[firewalld]], [[zone]], [[firewalld-service]], [[runtime-config]], [[port-label]].
- Commands: [[cmd:firewall-cmd]], [[cmd:ss]], [[cmd:curl]], [[cmd:semanage]], [[cmd:nmcli]].
- Lessons: [Restricting network access with firewalld](/learn/firewalld), [SELinux troubleshooting](/learn/selinux-troubleshooting) (port labels).

::lab[FW-02]

::lab[FW-01]

::lab[FW-03]
