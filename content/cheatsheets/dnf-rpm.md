---
id: dnf-rpm
title: DNF, RPM and Flatpak
summary: Repository files, installing, updating and removing packages with dnf, querying the RPM database, local packages, and Flatpak remotes and applications.
order: 11
modules: [software]
objectives: [SW-01, SW-02, SW-03, SW-04, DEPLOY-05]
commands: [dnf, rpm, flatpak, systemctl]
---

## Do it

### Repositories

```bash
cat > /etc/yum.repos.d/lab.repo <<'EOF'
[lab-baseos]
name=Lab BaseOS
baseurl=http://repo.lab.example.com/rhel10/BaseOS
enabled=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-redhat-release

[lab-appstream]
name=Lab AppStream
baseurl=http://repo.lab.example.com/rhel10/AppStream
enabled=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-redhat-release
EOF
dnf clean all; dnf repolist
```

| Task | Command |
|---|---|
| Write a basic repo file from a URL | `dnf config-manager --add-repo http://repo.lab.example.com/rhel10/BaseOS` (then add `gpgcheck`/`gpgkey`) |
| Disable / enable a repository | `dnf config-manager --set-disabled lab-appstream; dnf config-manager --set-enabled lab-appstream` |
| Enabled / all repositories | `dnf repolist; dnf repolist --all` |
| Details (URL, package count) | `dnf repolist -v lab-baseos` or `dnf repoinfo lab-baseos` |
| Import a signing key | `rpm --import http://repo.lab.example.com/RPM-GPG-KEY-lab` |
| Throw away cached metadata | `dnf clean all; dnf makecache` |

### Find packages

| Task | Command |
|---|---|
| By keyword / details | `dnf search selinux; dnf info httpd` |
| Which package provides a file or command | `dnf provides semanage; dnf provides '*/bin/sealert'` |
| Installed / available | `dnf list --installed 'http*'; dnf list --available 'nfs*'` |
| Package groups | `dnf group list; dnf group info "Development Tools"` |
| Updates waiting | `dnf check-update` |

### Install, update, remove

| Task | Command |
|---|---|
| Install | `dnf install -y httpd mod_ssl` |
| Install a local RPM with its dependencies | `dnf install -y /root/tools-1.2-1.el10.x86_64.rpm` |
| Install from a URL | `dnf install -y http://repo.lab.example.com/extra/tools-1.2-1.el10.x86_64.rpm` |
| Install a group | `dnf group install -y "Development Tools"` |
| Update one / everything | `dnf update -y openssh-server; dnf update -y` |
| Remove | `dnf remove -y telnet` |
| Reinstall (restore deleted files) | `dnf reinstall -y openssh-server` |
| History and undo | `dnf history; dnf history info 12; dnf history undo 12` |
| Download without installing | `dnf download --destdir /root/rpms httpd` |

### RPM database queries

| Task | Command |
|---|---|
| Installed? which version | `rpm -q httpd` |
| All installed, filtered | `rpm -qa \| grep -i nfs` |
| Information / files / config files / docs | `rpm -qi httpd; rpm -ql httpd; rpm -qc httpd; rpm -qd httpd` |
| Which package owns a file | `rpm -qf /etc/ssh/sshd_config` |
| Query an RPM file that is not installed | `rpm -qip tools.rpm; rpm -qlp tools.rpm; rpm -qp --requires tools.rpm` |
| Changed files of a package | `rpm -V openssh-server` |
| Check a package signature | `rpm -K tools.rpm` |

### Flatpak

| Task | Command |
|---|---|
| Install the tool | `dnf install -y flatpak` |
| Add a remote (system-wide) | `flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo` |
| Add a remote for one user only | `flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo` |
| List / details / disable / delete remotes | `flatpak remotes -d; flatpak remote-modify --disable flathub; flatpak remote-delete flathub` |
| What a remote offers | `flatpak remote-ls flathub --app` |
| Search / install (system) | `flatpak search gedit; flatpak install -y flathub org.gnome.gedit` |
| Install for the current user | `flatpak install --user -y flathub org.gnome.gedit` |
| Installed apps and where | `flatpak list --app --columns=application,version,installation` |
| Run / info / update | `flatpak run org.gnome.gedit; flatpak info org.gnome.gedit; flatpak update -y` |
| Remove an app / unused runtimes | `flatpak uninstall -y org.gnome.gedit; flatpak uninstall --unused -y` |

## Verify

| Check | Command | Look for |
|---|---|---|
| Repositories usable | `dnf repolist` | both repo ids listed as enabled |
| Metadata really downloads | `dnf makecache` | `Metadata cache created.`, no `Cannot download repomd.xml` |
| GPG settings present | `grep -E '^\[\|gpg' /etc/yum.repos.d/lab.repo` | `gpgcheck=1` and a `gpgkey=` per section |
| Package installed | `rpm -q httpd` | `httpd-2.4...el10...`, not `is not installed` |
| Removed | `rpm -q telnet` | `package telnet is not installed` |
| Files intact | `rpm -V openssh-server` | no output |
| Flatpak remote | `flatpak remotes -d` | name, URL, `system` or `user` as asked |
| Flatpak app | `flatpak list --app --columns=application,installation` | the app id with the right installation |
| Service of a new package | `systemctl is-enabled httpd` | packages do not enable services: enable it if asked |

## Make it persistent

- Repo files in `/etc/yum.repos.d/*.repo` and installed packages are on disk; nothing to save.
- Installing a package never starts or enables its service: `systemctl enable --now NAME`.
- `rpm --import` stores the key in the RPM database; `gpgkey=` in the repo file lets dnf import it on first use.
- Flatpak system installs live in `/var/lib/flatpak/`, user installs in `~/.local/share/flatpak/` (only that user sees them).

## Traps

- `baseurl` must point to the directory that contains `repodata/`, not to its parent or to `repodata/` itself.
- Missing `[id]` header, spaces in the id, or a file not ending in `.repo`: the repository does not exist.
- Only BaseOS configured: many packages (`httpd`, `nfs-utils`...) come from AppStream - configure both when given both.
- `gpgcheck=1` with no key: "GPG check FAILED" / "public key not installed". Add `gpgkey=` or `rpm --import`; `gpgcheck=0` only if the task says so.
- `rpm -ivh local.rpm` fails on dependencies. Use `dnf install ./local.rpm` (path with `/` so dnf treats it as a file).
- Stale metadata after changing a repo URL: `dnf clean all`.
- `dnf install` without `-y` in a script waits forever for an answer.
- Flatpak `--user` vs system: a user remote or app is invisible to `flatpak list` run as another user or as root.
- A remote added with a wrong URL gives errors only at install time: check with `flatpak remote-ls`.

## Where to look

- Man pages: `dnf(8)`, `dnf.conf(5)` (repo options), `dnf-config-manager(8)`, `rpm(8)`, `flatpak(1)`, `flatpak-remote-add(1)`, `flatpak-install(1)`.
- Files: `/etc/yum.repos.d/`, `/etc/dnf/dnf.conf`, `/etc/pki/rpm-gpg/`, `/var/log/dnf.log`, `/var/lib/flatpak/`.
- Glossary: [[baseos-repo]], [[appstream-repo]], [[subscription]].
- Commands: [[cmd:dnf]], [[cmd:rpm]], [[cmd:flatpak]].
- Lessons: [Repositories and packages with DNF](/learn/dnf-repositories), [Flatpak remotes and applications](/learn/flatpak).

::lab[SW-03]

::lab[SW-01]

::lab[SW-02]

::lab[SW-05]

::lab[SW-07]
