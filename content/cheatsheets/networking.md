---
id: networking
title: Networking and SSH
summary: NetworkManager profiles with nmcli for static IPv4 and IPv6, host name and name resolution, key-based SSH, sshd settings and secure file transfer with scp and sftp.
order: 5
modules: [networking]
objectives: [NET-01, NET-02, NET-03, SEC-03, TOOLS-04, RUN-10, RUN-09]
commands: [nmcli, ip, ping, hostnamectl, getent, ss, ssh, ssh-keygen, ssh-copy-id, scp, sshd, systemctl]
---

## Do it

### Look first

| Task | Command |
|---|---|
| Devices and the profile on each | `nmcli device status` |
| All profiles / active ones | `nmcli connection show; nmcli connection show --active` |
| Selected settings of one profile | `nmcli -f ipv4.method,ipv4.addresses,ipv4.gateway,ipv4.dns,connection.autoconnect con show ens18` |
| Addresses, routes (kernel view) | `ip -br addr; ip route; ip -6 route` |
| DNS servers in use | `cat /etc/resolv.conf` (written by NetworkManager) |
| Listening sockets | `ss -tulnp` |

### Static IPv4 and IPv6 on a new profile

```bash
nmcli con add type ethernet ifname ens19 con-name storage \
  ipv4.method manual ipv4.addresses 10.20.0.61/24 ipv4.gateway 10.20.0.1 ipv4.dns 10.20.0.53 \
  ipv6.method manual ipv6.addresses fd00:20::61/64 \
  connection.autoconnect yes
nmcli con up storage
```

### Change an existing profile

| Task | Command |
|---|---|
| DHCP to static IPv4 | `nmcli con mod ens18 ipv4.method manual ipv4.addresses 192.168.10.20/24 ipv4.gateway 192.168.10.1 ipv4.dns 192.168.10.1` |
| Add / remove a second address | `nmcli con mod ens18 +ipv4.addresses 192.168.10.21/24; nmcli con mod ens18 -ipv4.addresses 192.168.10.21/24` |
| Static IPv6 with gateway | `nmcli con mod ens18 ipv6.method manual ipv6.addresses 2001:db8:10::20/64 ipv6.gateway 2001:db8:10::1` |
| DNS servers and search domain | `nmcli con mod ens18 ipv4.dns "192.168.10.53 192.168.10.54" ipv4.dns-search lab.example` |
| Ignore DNS from DHCP | `nmcli con mod ens18 ipv4.ignore-auto-dns yes` |
| Start at boot | `nmcli con mod ens18 connection.autoconnect yes` |
| Back to DHCP | `nmcli con mod ens18 ipv4.method auto ipv4.addresses "" ipv4.gateway ""` |
| Apply the changes | `nmcli con up ens18` |
| Remove a conflicting profile | `nmcli con delete "Wired connection 1"` |
| Re-read keyfiles edited by hand | `nmcli con reload` |
| Text UI alternative | `nmtui` |

### Host name and name resolution

| Task | Command |
|---|---|
| Persistent host name | `hostnamectl set-hostname servera.lab.example` |
| Static name for an address | `echo '10.20.0.50 files.lab.example files' >> /etc/hosts` |
| Lookup order (files, then DNS) | `grep ^hosts /etc/nsswitch.conf` |
| Resolve like applications do | `getent hosts files.lab.example` |
| Query DNS only | `host files.lab.example` or `dig files.lab.example` (package `bind-utils`) |

### SSH keys (run as the user who will log in)

| Task | Command |
|---|---|
| Generate a key pair (no passphrase) | `ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519` |
| Install the public key on the server | `ssh-copy-id -i ~/.ssh/id_ed25519.pub maria@serverb` |
| Log in / run one command | `ssh maria@serverb; ssh maria@serverb 'hostname; id'` |
| Install by hand (on the server) | `mkdir -p ~/.ssh; chmod 700 ~/.ssh; cat id_ed25519.pub >> ~/.ssh/authorized_keys; chmod 600 ~/.ssh/authorized_keys; restorecon -Rv ~/.ssh` |
| Forget a changed host key | `ssh-keygen -R serverb` |

### sshd settings (server side)

```bash
cat > /etc/ssh/sshd_config.d/40-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
EOF
sshd -t && systemctl reload sshd            # validate, then apply
sshd -T | grep -iE 'permitrootlogin|passwordauthentication|pubkeyauthentication|^port '
```

For a non-standard port also label it and open it: `semanage port -a -t ssh_port_t -p tcp 2222` and
`firewall-cmd --permanent --add-port=2222/tcp; firewall-cmd --reload`.

### Secure file transfer

| Task | Command |
|---|---|
| Push a file / a directory | `scp /root/report.txt maria@serverb:/tmp/; scp -r /srv/project maria@serverb:/srv/` |
| Pull a file, keep times and modes | `scp -p maria@serverb:/var/log/app.log /root/` |
| Interactive transfer | `sftp maria@serverb` then `put file`, `get file`, `ls`, `cd`, `lcd`, `bye` |
| Synchronise only differences | `rsync -av /srv/project/ maria@serverb:/srv/project/` |

## Verify

| Check | Command | Look for |
|---|---|---|
| Address and prefix on the device | `ip -br addr show ens19` | `UP 10.20.0.61/24 fd00:20::61/64` |
| Default route | `ip route; ip -6 route` | `default via 10.20.0.1 dev ens19` |
| Stored in the profile (persistent) | `nmcli -f ipv4,ipv6 con show storage \| grep -E 'method\|addresses\|gateway\|dns'` | the same values as `ip` shows |
| Profile starts at boot | `nmcli -f connection.autoconnect con show storage` | `yes` |
| Reachability | `ping -c 2 10.20.0.1; ping -6 -c 2 fd00:20::1` | `0% packet loss` |
| Host name | `hostnamectl; cat /etc/hostname` | the FQDN asked for |
| Name resolution | `getent hosts files` | `10.20.0.50 files.lab.example files` |
| Key login works without a password | `ssh -o BatchMode=yes maria@serverb true && echo key-ok` | `key-ok` |
| Effective sshd settings | `sshd -T \| grep -i passwordauthentication` | `passwordauthentication no` |
| sshd running and enabled | `systemctl is-active sshd; systemctl is-enabled sshd` | `active`, `enabled` |

## Make it persistent

| Runtime only | Persistent |
|---|---|
| `ip addr add`, `ip route add` | `nmcli con mod` (writes `/etc/NetworkManager/system-connections/NAME.nmconnection`) |
| `nmcli con mod` alone does not change the running device | `nmcli con up NAME` applies it now; the keyfile applies at boot |
| `hostname NAME` | `hostnamectl set-hostname NAME` (`/etc/hostname`) |
| editing `/etc/resolv.conf` (overwritten) | `ipv4.dns` / `ipv6.dns` in the profile |
| `systemctl start sshd` | `systemctl enable --now sshd` |

- RHEL 10 stores profiles only as [[keyfile|keyfiles]] (mode `0600`, owned by root); there are no `ifcfg` files.
- Keys: `~/.ssh/authorized_keys` on the server, `~/.ssh/id_*` on the client, `~/.ssh/known_hosts` for host keys.

## Traps

- `ip addr add` looks perfect and is gone after reboot or the next `nmcli con up`. Always use `nmcli con mod`.
- `nmcli con mod` without `nmcli con up`: the profile is right, the interface is not - until a reboot surprises you.
- Setting `ipv4.addresses` but leaving `ipv4.method auto`: DHCP keeps running beside your address. Set `manual`.
- Forgetting the prefix (`10.20.0.61` instead of `10.20.0.61/24`) gives a `/32` and no route to the subnet.
- Two autoconnect profiles for one device: the wrong one may win at boot. Delete or disable the extra one.
- A keyfile edited by hand is ignored until `nmcli con reload`, and ignored for good if it is not mode `0600` root.
- `ssh-copy-id` run as root installs root's key: run it as the user the task names.
- `~/.ssh` or `authorized_keys` too open, owned by another user or with a wrong SELinux label: the key is ignored. `chmod 700/600`, `chown`, `restorecon -Rv ~/.ssh`.
- Disabling `PasswordAuthentication` before the key login is tested locks you out. Test first, keep a session open.
- sshd uses the first value it reads: a drop-in that sorts earlier (or a line earlier in a file) wins. Check with `sshd -T`.

## Where to look

- Man pages: `nmcli(1)`, `nmcli-examples(7)`, `nm-settings-nmcli(5)` (every property), `ip(8)`, `hostnamectl(1)`, `hosts(5)`,
  `nsswitch.conf(5)`, `ssh-keygen(1)`, `ssh(1)`, `sshd_config(5)`, `scp(1)`, `sftp(1)`.
- Files: `/etc/NetworkManager/system-connections/`, `/etc/hosts`, `/etc/hostname`, `/etc/resolv.conf`,
  `/etc/ssh/sshd_config`, `/etc/ssh/sshd_config.d/`, `~/.ssh/`.
- Glossary: [[networkmanager]], [[connection-profile]], [[keyfile]], [[autoconnect]], [[cidr]], [[default-gateway]], [[hosts-file]], [[nsswitch]], [[fqdn]], [[key-pair]], [[authorized-keys]], [[known-hosts]], [[sshd-dropin]].
- Commands: [[cmd:nmcli]], [[cmd:ip]], [[cmd:ping]], [[cmd:hostnamectl]], [[cmd:getent]], [[cmd:ssh]], [[cmd:ssh-keygen]], [[cmd:ssh-copy-id]], [[cmd:scp]], [[cmd:sshd]].
- Lessons: [Networking with NetworkManager](/learn/networkmanager), [SSH keys and secure transfer](/learn/ssh-keys).

::lab[NET-02]

::lab[NET-01]

::lab[SSH-01]

::lab[SSH-02]

::lab[NET-03]
