---
id: ssh-keys
title: SSH keys, sshd configuration and secure file transfer
module: networking
minutes: 45
level: intermediate
summary: Log in to remote systems with key pairs instead of passwords, configure sshd safely through drop-ins, and copy files between systems with scp, sftp and rsync.
objectives: [SEC-03, TOOLS-04, RUN-10]
skills: [ssh-keys, remote-access]
commands: [ssh, ssh-keygen, ssh-copy-id, scp, sshd, systemctl]
labs: [SSH-01, SSH-02, INT-13]
terms: [key-pair, authorized-keys, known-hosts, sshd-dropin, drop-in]
related: [users-groups, firewalld, selinux-troubleshooting]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "sshd_config(5) manual page", url: "https://man.openbsd.org/sshd_config" }
  - { title: "ssh-keygen(1) manual page", url: "https://man.openbsd.org/ssh-keygen" }
---

## Introduction

SSH is how administrators reach servers, how automation deploys changes and how files move between systems. With
passwords, every login is a secret typed (or stored) somewhere and every server is exposed to password guessing. With
**[[key-pair|key pairs]]**, the secret never leaves the client, logins can be automated safely, and the server can
refuse passwords entirely.

This lesson explains how key authentication works, the exact files and permissions involved, how sshd reads its
configuration on RHEL 10 (where the order of drop-in files decides which setting wins), how to switch a server to
keys-only without locking yourself out, and how to transfer files securely.

## Objectives

After this lesson you can:

- Log in to remote systems and run remote commands with `ssh` (EX200: *Access remote systems using SSH*).
- Generate a key pair for a specific user and install the public key on another system (EX200: *Configure key-based authentication for SSH*).
- Find which file sets an sshd option, change it safely, validate the configuration and reload sshd.
- Copy files and directories between systems with `scp`, `sftp` and `rsync` (EX200: *Securely transfer files between systems*).

## Theory

### How key authentication works

A key pair is a private key and the matching public key. The **private key** stays on the client, in the user's
`~/.ssh/` directory (`id_ed25519`, mode 600), optionally protected by a passphrase. The **public key** (`id_ed25519.pub`)
can be shared freely. To allow a login, the public key is appended to `~/.ssh/[[authorized-keys|authorized_keys]]`
of the **target account** on the server.

During login the server sends a challenge that only the holder of the private key can sign; the server verifies the
signature with the stored public key. The private key never crosses the network. Which account you reach is decided
by whose `authorized_keys` contains the key - a key in `/home/deploy/.ssh/authorized_keys` on serverb lets the holder
log in as `deploy@serverb`, and nothing else.

Key types: **ed25519** keys are short, fast and strong; RSA keys should be 3072 bits or more. Choose the type
explicitly with `ssh-keygen -t ed25519` rather than relying on defaults. An empty passphrase (`-N ''`) is acceptable
for automation keys whose use is restricted; personal keys should have one (and an `ssh-agent` to avoid retyping it).

### Permissions sshd insists on

With `StrictModes yes` (the default), sshd ignores `authorized_keys` if the user's home directory, `~/.ssh` or the file
itself is writable by anyone other than the user (and root). The safe modes are:

- `~/.ssh` - 700
- `~/.ssh/authorized_keys` - 600
- private keys - 600 (the ssh client also refuses private keys readable by others)

[[cmd:ssh-copy-id]] creates the directory and file with correct permissions and appends the key, which is why it is
the recommended way to install keys. It logs in with the password once to do this, so it must run **before** password
authentication is disabled. Files must also belong to the user: a key file created by root with `cat >>` in someone
else's home works only if ownership and modes are right.

### Host keys and known_hosts

Authentication works in both directions. The server proves its identity with its **host key**
(`/etc/ssh/ssh_host_*_key`). The first time you connect, ssh shows the fingerprint and asks for confirmation; the key is
then stored in `~/.ssh/[[known-hosts|known_hosts]]`. If it changes later, ssh refuses to connect with a loud warning,
because that is exactly what an attacker in the middle would cause. After a legitimate reinstall, remove the old
entry with `ssh-keygen -R HOST`.

### How sshd reads its configuration

`/etc/ssh/sshd_config` starts with `Include /etc/ssh/sshd_config.d/*.conf`. The [[sshd-dropin|drop-in files]] are read
in lexical order **before** the rest of the main file, and for most keywords sshd uses the **first value it reads**.
Consequences:

- A setting in `/etc/ssh/sshd_config.d/50-redhat.conf` (shipped by RHEL) or in a provisioning file such as `00-provisioning.conf` overrides the same keyword further down in `sshd_config`.
- To change a setting reliably, change it where it is first defined, or add your own drop-in that sorts **earlier** (for example `/etc/ssh/sshd_config.d/00-local.conf`).

Find where a keyword is set with `grep -ri passwordauthentication /etc/ssh/sshd_config /etc/ssh/sshd_config.d/`, and
see the effective result with [[cmd:sshd]] `sshd -T` (as root), which prints the merged configuration in lowercase.

Keywords that matter on the exam:

- `PasswordAuthentication yes|no` - allow password logins.
- `PubkeyAuthentication yes` - allow key logins (default yes).
- `PermitRootLogin` - `prohibit-password` (RHEL's default: root may log in with keys only), `yes`, or `no`.

Keywords that restrict who can log in:

- `PermitRootLogin no` - refuse direct root logins over SSH. Administrators log in as themselves and use `sudo`.
- `DenyUsers temp` and `DenyGroups contractors` - refuse these accounts. `AllowUsers ops` and `AllowGroups admins` do the opposite and refuse **everyone else**: add one only when you are sure that every account that needs SSH is listed (the lab platform's own account included), or you lock yourself out.
- `MaxAuthTries 3` - authentication attempts allowed per connection. `LoginGraceTime 30` - seconds to authenticate.
- `ClientAliveInterval 300` with `ClientAliveCountMax 2` - drop a connection that stops answering keep-alives.

`Port` may be given more than once: `Port 22` followed by `Port 2222` makes sshd listen on both.

After every change, `sshd -t` tests the syntax (silent when valid) and `systemctl reload sshd` applies it. Existing
sessions survive a reload; new connections use the new configuration. Keep one session open while you test with a
second one.

### Non-standard ports

Moving sshd to another port needs three changes: `Port 2222` in the configuration, an SELinux port label
(`semanage port -a -t ssh_port_t -p tcp 2222`) and a firewall rule (`firewall-cmd --permanent --add-port=2222/tcp`).
Add the new port **before** removing the old one, and keep an existing session open while a second session proves the new
port works. Missing the SELinux label makes sshd fail to bind the port, which shows up in its journal - see the
[SELinux troubleshooting lesson](/learn/selinux-troubleshooting).

### Transferring files

[[cmd:scp]] copies files with the familiar `cp` syntax, where a remote path is `user@host:path`:
`scp deploy@serverb:/srv/reports/daily.txt ~/daily.txt`. Since RHEL 9, scp uses the SFTP protocol underneath.
`sftp user@host` opens an interactive session (`get`, `put`, `ls`, `cd`). `rsync -av SRC/ host:DEST/` copies only
differences over SSH, preserves attributes, and is the best tool for repeated synchronisation (note the trailing
slash: `SRC/` copies the contents, `SRC` copies the directory itself).

Ownership of copied files follows the account that **writes** them. If root copies a file into `/home/deploy`, the
copy belongs to root; run the transfer as the target user or fix it with `chown`.

### When the key is installed but the login still fails

A refused key is diagnosed from the **server**; the client only reports `Permission denied`. Check in this order:

| Message or symptom | Layer | First command | Typical fix |
|---|---|---|---|
| `Authentications that can continue: password` | sshd configuration | `sshd -T \| grep -i pubkeyauthentication` | a drop-in sets `no`; the first value wins |
| `Authentication refused: bad ownership or modes for directory ...` (in `journalctl -u sshd`) | file modes (**StrictModes**) | `ls -ld ~ ~/.ssh ~/.ssh/authorized_keys` | `chmod g-w ~`, `chmod 700 ~/.ssh`, `chmod 600 ~/.ssh/authorized_keys` |
| Key offered, ignored, modes fine | SELinux label | `ls -Z ~/.ssh/authorized_keys`, `ausearch -m avc -ts recent` | `restorecon -Rv ~/.ssh` (type `ssh_home_t`) |
| `Offering public key` never appears in `ssh -v` | client | `ls ~/.ssh`, `ssh -i KEY -v ...` | generate the key as the right user; point `-i` at it |
| `Permission denied` even with a good key | account | `grep -i -E 'allowusers|allowgroups' /etc/ssh/sshd_config*`, `passwd -S USER` | user missing from AllowUsers; locked account |

**StrictModes** is an sshd option (on by default) that makes sshd ignore a key file if the home directory, `.ssh` or
`authorized_keys` can be written by someone other than the owner, because a writable file would let others add keys.
SELinux labels matter because sshd runs confined: a file it does not expect (for example one moved in from `/tmp`, which
keeps its label) can be unreadable to it. Whether the wrong label produces a denial for every type on RHEL 10 needs a
real-VM check; `restorecon` is the right repair either way. Practise this chain in the troubleshooting lab below.

### `~/.ssh/config`: shorten the command you type

The client reads `~/.ssh/config` (mode `600`). A `Host` block gives a name to a long command line:

```
Host serverb
    HostName 10.20.0.22
    User deploy
    IdentityFile ~/.ssh/id_ed25519
    Port 22
```

After this, `ssh serverb` means `ssh -i ~/.ssh/id_ed25519 -p 22 deploy@10.20.0.22`, and `scp file serverb:/tmp/` works too.
The file affects only your client; it never changes what the server accepts. `ssh -G serverb` prints the options ssh
would actually use for that host, which is the client counterpart of `sshd -T`.

## Visualize

```flow
title: Key login from deploy@servera to deploy@serverb
steps:
  - { title: "servera: ~deploy/.ssh/id_ed25519", text: "private key, never sent" }
  - { title: "ssh deploy@serverb", text: "client offers the public key" }
  - { title: "serverb: ~deploy/.ssh/authorized_keys", text: "key listed? permissions strict?" }
  - { title: "Challenge signed", text: "server verifies with the public key" }
  - { title: "Logged in", text: "as deploy, no password prompt" }
```

```layers
title: sshd configuration - first value wins
layers:
  - { title: "sshd_config.d/00-provisioning.conf", text: "read first - PasswordAuthentication yes wins here" }
  - { title: "sshd_config.d/50-redhat.conf", text: "RHEL defaults" }
  - { title: "sshd_config (rest of file)", text: "values for keywords already set above are ignored" }
  - { title: "sshd -T", text: "shows the merged result" }
```

## Commands

| Task | Command |
|---|---|
| Generate a key (as the right user) | [[cmd:ssh-keygen]] `ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519` |
| Install the public key | [[cmd:ssh-copy-id]] `ssh-copy-id deploy@serverb` |
| Prove key login | [[cmd:ssh]] `ssh -o PreferredAuthentications=publickey deploy@serverb true` |
| Where is a setting? | `grep -ri passwordauthentication /etc/ssh/sshd_config /etc/ssh/sshd_config.d/` |
| Effective value | [[cmd:sshd]] `sshd -T \| grep -i passwordauthentication` |
| Test and apply | `sshd -t && systemctl reload sshd` |
| Copy a file | [[cmd:scp]] `scp deploy@serverb:/srv/reports/daily.txt ~/` |
| Sync a directory | `rsync -av /srv/site/ serverb:/srv/site/` |
| Forget a changed host key | `ssh-keygen -R serverb` |

```console
# su - deploy
$ ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519
Generating public/private ed25519 key pair.
Your identification has been saved in /home/deploy/.ssh/id_ed25519
Your public key has been saved in /home/deploy/.ssh/id_ed25519.pub
$ ssh-copy-id deploy@serverb
deploy@serverb's password:
Number of key(s) added: 1
$ ssh deploy@serverb hostname
serverb
```

## Annotated Output

```annotated
command: sshd -T | grep -iE '^(passwordauthentication|pubkeyauthentication|permitrootlogin)'; grep -ri '^passwordauthentication' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/
output: |
  permitrootlogin prohibit-password
  pubkeyauthentication yes
  passwordauthentication yes
  /etc/ssh/sshd_config:PasswordAuthentication no
  /etc/ssh/sshd_config.d/00-provisioning.conf:PasswordAuthentication yes
notes:
  - { line: 1, text: "RHEL's default: root may only log in with a key." }
  - { line: 3, text: "The **effective** value is still yes, although someone set `no` in sshd_config." }
  - { line: 5, text: "The reason: this drop-in is included at the top and read first, so its value wins. Change it here (or add an earlier drop-in)." }
```

## Verify

- `ssh -o PreferredAuthentications=publickey USER@HOST true && echo ok` - succeeds only with a working key.
- `ssh -o PubkeyAuthentication=no -o PreferredAuthentications=password USER@HOST` - must be **refused** when the server is keys-only.
- `sshd -T | grep -i passwordauthentication` on the server shows `no`.
- `systemctl is-active sshd` is still `active` after your change.
- For copies: `ls -l` the destination and check owner and content.

## Common Mistakes

> [!MISTAKE]
> Disabling password authentication before installing the key. ssh-copy-id then cannot log in, and neither can you.

- **Generating the key as root** when the task is about another user: the key lands in `/root/.ssh` and is offered only for root's connections.
- **Wrong permissions or owner** on `~/.ssh` or `authorized_keys` - sshd silently ignores the file. Check `journalctl -u sshd` on the server.
- **Editing only sshd_config** when a drop-in sets the keyword first. Always confirm with `sshd -T`.
- **Restarting sshd without `sshd -t`.** A syntax error stops sshd from accepting new connections.
- **Copying files as root into a user's home** and leaving them owned by root.
- **Accepting an unexpected host key change** without understanding why it changed.

## Why Did This Fail?

```diagnose
symptom: "ssh still asks deploy for a password although ssh-copy-id reported success."
steps:
  - { check: "Is the client offering the key?", run: "ssh -v deploy@serverb true 2>&1 | grep -i offering", look_for: "Offering public key: /home/deploy/.ssh/id_ed25519" }
  - { check: "Does the server accept the file?", run: "journalctl -u sshd -b | grep -i -E 'authentication refused|bad ownership'", look_for: "Authentication refused: bad ownership or modes" }
  - { check: "Modes and owner on the server", run: "ls -ld ~deploy ~deploy/.ssh ~deploy/.ssh/authorized_keys", look_for: "700 / 600, owned by deploy" }
cause: "The home directory, ~/.ssh or authorized_keys is group/world-writable or owned by someone else, so StrictModes rejects it."
fix: "chown -R deploy: ~deploy/.ssh; chmod 700 ~deploy/.ssh; chmod 600 ~deploy/.ssh/authorized_keys (and remove group/other write on the home directory)."
```

```diagnose
symptom: "After setting PasswordAuthentication no and reloading, password logins still work."
steps:
  - { check: "Effective value", run: "sshd -T | grep -i passwordauthentication", look_for: "yes" }
  - { check: "Who sets it first?", run: "grep -ri passwordauthentication /etc/ssh/sshd_config.d/", look_for: "a drop-in with yes" }
cause: "A drop-in read before the main file sets the keyword, and the first value wins."
fix: "Change the value in that drop-in (or create an earlier-sorting drop-in), then sshd -t && systemctl reload sshd."
```

## Exam Focus

> [!EXAM]
> Key tasks are graded by actually logging in as the named user from the named host. Generate the key **as that user**,
> install it with ssh-copy-id, test with `ssh -o PreferredAuthentications=publickey`, and only then tighten sshd.

- Always `sshd -t` before `systemctl reload sshd`.
- `sshd -T` is the truth about the effective configuration.
- Copies: run scp as the user who should own the result.

## Lab

Set up key-based login between two servers, switch the server to keys only despite a provisioning drop-in, and fetch
a report with scp.

::lab[SSH-01]

Troubleshooting practice: the key is installed but ssh still asks for a password.

::lab[SSH-02]

## Quiz

::quiz

## Summary

- The private key stays on the client; the public key goes into the target account's `~/.ssh/authorized_keys`.
- sshd ignores keys with loose permissions: `~/.ssh` 700, `authorized_keys` 600, owned by the user.
- ssh-copy-id installs keys correctly but needs password authentication once.
- Drop-ins in `/etc/ssh/sshd_config.d/` are read first; the first value wins. Check with `sshd -T`.
- `sshd -t` then `systemctl reload sshd`; keep a session open while testing.
- scp/sftp/rsync transfer files over SSH; ownership follows the account that writes them.

## Cheat Sheet

```bash
ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519    # as the user who will log in
ssh-copy-id user@host                               # before disabling passwords
ssh -o PreferredAuthentications=publickey user@host true && echo key-ok
chmod 700 ~/.ssh; chmod 600 ~/.ssh/authorized_keys  # if installing by hand
grep -ri passwordauthentication /etc/ssh/sshd_config /etc/ssh/sshd_config.d/
sshd -T | grep -iE 'passwordauth|permitroot|pubkeyauth'
sshd -t && systemctl reload sshd
ssh-keygen -R host                                  # remove an outdated host key
scp user@host:/remote/file /local/dir/              # pull
scp -r /local/dir user@host:/remote/                # push a directory
sftp user@host                                      # interactive
rsync -av /src/ host:/dest/                         # sync differences
```
