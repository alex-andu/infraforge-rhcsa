---
id: ports-services
title: Ports and services
summary: The TCP and UDP ports an RHCSA candidate meets, with the firewalld service name, the SELinux port type, the package and daemon behind each, and the commands that check all three layers.
order: 10
group: system
---

A network service is reachable only when three things agree: the **daemon listens** on the port, **firewalld**
allows it, and **SELinux** lets the daemon bind that port (its [[port-label]]). This page lists the usual ports with
the name each layer uses for them. The how-to lives in the [firewalld](/cheatsheets/firewalld) and
[SELinux](/cheatsheets/selinux) cheat sheets.

## The common ports

| Port / proto | What | firewalld service | SELinux port type | Package / daemon (unit) |
|---|---|---|---|---|
| 22/tcp | SSH | `ssh` | `ssh_port_t` | `openssh-server` / `sshd` |
| 80/tcp | HTTP | `http` | `http_port_t` | `httpd` / `httpd` |
| 443/tcp | HTTPS | `https` | `http_port_t` | `httpd` + `mod_ssl` / `httpd` |
| 8080/tcp | alternative HTTP | none (use `--add-port=8080/tcp`) | `http_cache_port_t` | depends on the application |
| 2049/tcp | NFS (v4 needs only this) | `nfs` | `nfs_port_t` | `nfs-utils` / `nfs-server` |
| 111/tcp+udp | rpcbind (NFSv3, `showmount`) | `rpc-bind` | `portmap_port_t` | `rpcbind` / `rpcbind` |
| 20048/tcp+udp | mountd (NFSv3, `showmount`) | `mountd` | `mountd_port_t` | `nfs-utils` / `nfs-mountd` |
| 123/udp | NTP (serving time) | `ntp` | `ntp_port_t` | `chrony` / `chronyd` |
| 53/tcp+udp | DNS server | `dns` | `dns_port_t` | `bind` / `named` |
| 9090/tcp | Cockpit web console | `cockpit` | `websm_port_t` | `cockpit` / `cockpit.socket` |
| 25/tcp | SMTP | `smtp` | `smtp_port_t` | `postfix` / `postfix` |
| 21/tcp | FTP | `ftp` | `ftp_port_t` | `vsftpd` / `vsftpd` |
| 445/tcp | SMB file sharing | `samba` | `smbd_port_t` | `samba` / `smb` |
| 3306/tcp | MariaDB / MySQL | `mysql` | `mysqld_port_t` | `mariadb-server` / `mariadb` |
| 5432/tcp | PostgreSQL | `postgresql` | `postgresql_port_t` | `postgresql-server` / `postgresql` |
| 514/udp | remote syslog (receiving) | `syslog` | `syslogd_port_t` | `rsyslog` / `rsyslog` |
| 546/udp | DHCPv6 client | `dhcpv6-client` | `dhcpc_port_t` | `NetworkManager` |

> [!NOTE]
> Port numbers and type names above are the usual RHEL defaults. The machine you are on is the authority: read
> the firewalld definition with `firewall-cmd --info-service=NAME` and the SELinux labels with
> `semanage port -l`. Neither depends on memory.

> [!TIP]
> **Clients need nothing open.** Firewalld filters *incoming* connections. An NFS client, an NTP client (chronyd
> syncing from a server) or a host that only resolves names opens no port for that. You open `nfs`, `ntp` or `dns`
> only on the machine that *serves* them.

## NFSv4 versus NFSv3 on the server

| Server supports | Open in firewalld | Why |
|---|---|---|
| NFSv4 only | `nfs` | v4 uses one TCP port, 2049, for everything |
| NFSv3 too | `nfs`, `rpc-bind`, `mountd` | v3 finds mountd through rpcbind on 111 |
| `showmount -e` from clients should work | `rpc-bind`, `mountd` (plus `nfs`) | `showmount` asks mountd via rpcbind, even when the mounts themselves use v4 |

> [!WARNING]
> A client whose `showmount -e nfs.lab.example.com` hangs or fails may still mount NFSv4 shares fine. Test with
> the mount itself (`mount -t nfs nfs.lab.example.com:/exports/projects /mnt`), not only with `showmount`.

## Default openings

| Zone | Services open by default on a RHEL install | Check |
|---|---|---|
| `public` (the default zone) | `ssh`, `dhcpv6-client`, `cockpit` | `firewall-cmd --get-default-zone; firewall-cmd --list-services` |

## Check each layer

| Question | Command | Look for |
|---|---|---|
| Is anything listening, and which process? | `ss -tlnp` (TCP), `ss -ulnp` (UDP) | `LISTEN 0 128 *:80 ... users:(("httpd",pid=...))` |
| Listening on all addresses or only localhost? | `ss -tlnp 'sport = :9090'` | `*:9090` or `0.0.0.0:9090` vs `127.0.0.1:9090` |
| Which ports does a firewalld service open? | `firewall-cmd --info-service=nfs` | `ports: 2049/tcp` |
| Which firewalld service owns a port? | `grep -l 'port="2049"' /usr/lib/firewalld/services/*.xml` | the file name is the service name |
| What is open now / after reload? | `firewall-cmd --list-all; firewall-cmd --permanent --list-all` | the service or port in **both** |
| Which SELinux type is a port? | `semanage port -l \| grep -w 82` | no line = unlabeled port |
| Which ports does a type allow? | `semanage port -l \| grep -w http_port_t` | `http_port_t tcp 80, 81, 443, 488, 8008, 8009, 8443, 9000` |
| Your own port labels only | `semanage port -l -C` | the ports you added |
| Was a bind denied by SELinux? | `ausearch -m AVC -ts recent -c httpd` | `denied { name_bind }` |
| The traditional name of a port | `grep -w 2049/tcp /etc/services` | `nfs 2049/tcp` |
| Reachable from another host? | `curl -I http://servera.lab.example.com:82/` (or see [network commands](/reference/network-commands)) | an HTTP status line, not a timeout |

## A service on a non-standard port

The usual order: SELinux label, then the daemon's configuration, then the firewall, then verify from a client.

| Task | SELinux | Firewall |
|---|---|---|
| Apache on 82/tcp | `semanage port -a -t http_port_t -p tcp 82` | `firewall-cmd --permanent --add-port=82/tcp; firewall-cmd --reload` |
| sshd on 2222/tcp | `semanage port -a -t ssh_port_t -p tcp 2222` | `firewall-cmd --permanent --add-port=2222/tcp; firewall-cmd --reload` |
| Port already labeled with another type | `semanage port -m -t http_port_t -p tcp 8080` (`-m` modifies, `-a` refuses) | as above |
| Remove your label | `semanage port -d -t http_port_t -p tcp 82` | `firewall-cmd --permanent --remove-port=82/tcp` |

> [!WARNING]
> When the daemon fails with *Permission denied* on bind, the fix is the port label, never `setenforce 0`:
> permissive mode hides the problem until the next reboot and fails the exam's "SELinux enforcing" checks.
> Likewise, stopping firewalld to "test" removes every rule, including the ones the grader checks.

See also: [SELinux paths and tools](/reference/selinux-tools), [firewalld lesson](/learn/firewalld),
[SELinux troubleshooting](/learn/selinux-troubleshooting).

::lab[FW-02]

::lab[SEL-03]
