---
id: package-commands
title: Package management commands
summary: Lookup tables for dnf, rpm and flatpak - installed versus available, which package provides or owns a file, a package's files, configs and docs, history and undo, repositories, rpm -V codes, groups, and Flatpak system versus user installations.
order: 90
group: commands
---

RHEL 10 manages RPM packages with **dnf** (repositories, dependencies, history) on top of **rpm** (the local
database of installed packages), and desktop-style applications with **Flatpak**. The question decides the tool:
"what *could* I install?" is dnf, "what *is* installed and which files does it own?" is rpm. Procedures are in the
[DNF, RPM and Flatpak cheat sheet](/cheatsheets/dnf-rpm).

## Query: installed or available

| Question | Command | Answers from |
|---|---|---|
| Is a package installed (and which version)? | `rpm -q httpd` | RPM database |
| All installed packages matching a pattern | `rpm -qa 'python3*'`, `dnf list --installed 'python3*'` | RPM database |
| Available in the enabled repositories | `dnf list --available 'nfs*'` | repositories |
| Installed and available, side by side | `dnf list httpd` | both |
| Search by keyword in name and summary | `dnf search firewall` (`dnf search --all` also searches descriptions) | repositories |
| Details: version, repo, size, summary | `dnf info httpd` (installed: `rpm -qi httpd`) | both |
| Updates waiting | `dnf check-update`, `dnf list --upgrades` | repositories |
| What a package depends on | `dnf repoquery --requires httpd`, `rpm -qR httpd` | repo / RPM db |
| What depends on a package | `dnf repoquery --installed --whatrequires openssl-libs` | RPM db |
| Installed explicitly vs as dependency | `dnf repoquery --userinstalled` | dnf history |

## Files and packages

| Question | Command |
|---|---|
| Which package **owns** this installed file? | `rpm -qf /etc/chrony.conf`, `rpm -qf "$(command -v semanage)"` |
| Which package **provides** a file or command (installed or not) | `dnf provides '*/bin/sealert'`, `dnf provides semanage` |
| Files of an installed package | `rpm -ql nfs-utils` |
| Files of a package that is **not** installed | `dnf repoquery -l autofs` |
| Configuration files of a package | `rpm -qc openssh-server` |
| Documentation files (examples, sample configs) | `rpm -qd chrony` |
| Files in a local `.rpm` | `rpm -qlp /root/tools-1.2-1.el10.x86_64.rpm` |
| Info about a local `.rpm` | `rpm -qip /root/tools-1.2-1.el10.x86_64.rpm` |
| Scripts a package runs on install | `rpm -q --scripts httpd` |
| Recent changes | `rpm -q --changelog chrony \| head` |
| Install date of each package, newest first | `rpm -qa --last \| head` |

> [!TIP]
> `rpm -qf` only knows **installed** files and answers *not owned by any package* for files you created.
> `dnf provides` searches the repositories, so it works for a command you do not have yet. Quote patterns with `*`.

## Install, update, remove

| Task | Command |
|---|---|
| Install / reinstall | `dnf install -y httpd`, `dnf reinstall -y openssh-server` |
| Local RPM with dependencies from repos | `dnf install -y /root/tools-1.2-1.el10.x86_64.rpm` |
| Update one / all | `dnf update -y chrony`, `dnf update -y` |
| Remove (and unused dependencies) | `dnf remove -y httpd`, then `dnf autoremove` |
| Download without installing | `dnf download autofs` |

## History and undo

| Task | Command |
|---|---|
| Transactions, newest first | `dnf history` |
| What one transaction did | `dnf history info 12` |
| Transactions touching a package | `dnf history list httpd` |
| Revert one transaction | `dnf history undo 12` |
| Repeat one | `dnf history redo 12` |
| Go back to the state after a transaction | `dnf history rollback 10` |
| The log files | `/var/log/dnf.log`, `/var/log/dnf.rpm.log` |

> [!WARNING]
> `dnf history undo` needs the old package versions to still be available in a repository to downgrade; it can
> fail on an undo of an update. Undo of an *install* (removing) always works.

## Repositories

| Task | Command |
|---|---|
| Enabled repositories | `dnf repolist` |
| All, with enabled/disabled | `dnf repolist --all` |
| Details (URL, package count, file) | `dnf repolist -v lab-baseos`, `dnf repoinfo lab-baseos` |
| Which repository a package comes from | `dnf info httpd` (`From repo` / `Repository`), `dnf list --installed httpd` (`@repo`) |
| Packages in one repository | `dnf repository-packages lab-appstream list` |
| Enable / disable permanently | `dnf config-manager --set-enabled lab-appstream`, `--set-disabled` |
| Use a disabled repo for one command | `dnf --enablerepo=lab-extra install -y tools` |
| Add a repo file from a URL | `dnf config-manager --add-repo http://repo.lab.example.com/rhel10/BaseOS` |
| Refresh metadata | `dnf clean all; dnf makecache` |
| Imported GPG keys | `rpm -q gpg-pubkey --qf '%{NAME}-%{VERSION}-%{RELEASE}\t%{SUMMARY}\n'` |

`dnf config-manager` comes from `dnf-plugins-core`; if it is missing, edit `enabled=` in the `.repo` file. Repo
files live in `/etc/yum.repos.d/` (see [Important configuration files](/reference/config-files)).

## Verify installed packages (rpm -V)

| Command | Checks |
|---|---|
| `rpm -V openssh-server` | Files of one package against the RPM database |
| `rpm -Vf /etc/ssh/sshd_config` | The package that owns this file |
| `rpm -Va` | Every installed package (slow; lists every changed config) |
| `rpm -K /root/tools-1.2-1.el10.x86_64.rpm` | Signature and digest of a local `.rpm` |

Output: one line per changed file, nothing when everything matches. Example: `S.5....T.  c /etc/ssh/sshd_config`.

| Code | Means | Code | Means |
|---|---|---|---|
| `S` | size differs | `U` | user (owner) differs |
| `M` | mode (permissions or type) differs | `G` | group differs |
| `5` | digest (content) differs | `T` | modification time differs |
| `D` | device number differs | `P` | capabilities differ |
| `L` | symlink target differs | `.` | test passed |
| `?` | test could not be done (e.g. no permission) | `missing` | the file is gone |

The letter after the codes marks the file kind: `c` configuration, `d` documentation, `l` license, `r` readme,
`g` ghost.

> [!NOTE]
> `S.5....T. c` on a configuration file is normal: you edited it. The same on `/usr/bin/...` is suspicious.
> `.M.......` on a binary means its permissions were changed; `rpm --setperms PACKAGE` restores them.

## Groups and alternative versions

| Task | Command |
|---|---|
| Groups (and environment groups) | `dnf group list`, `dnf group list --hidden` |
| What a group contains | `dnf group info "Development Tools"` |
| Install a group | `dnf group install -y "Development Tools"` |
| Alternative versions of a language | `dnf search python3.`, `dnf list --available 'python3*'` |
| Module streams (RHEL 8 and 9 mechanism) | `dnf module list` |

> [!NOTE]
> On RHEL 10 alternative versions are mostly delivered as separately named packages, and AppStream is not expected to
> offer module streams. If unsure on your system, run `dnf module list`: an empty list means install by package
> name (see [Repositories and packages](/learn/dnf-repositories)).

## Flatpak

| Task | System installation (default as root) | User installation |
|---|---|---|
| Where it lives | `/var/lib/flatpak` | `~/.local/share/flatpak` |
| Add a remote | `flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo` | same with `--user` |
| List remotes (with URL, scope) | `flatpak remotes -d` | `flatpak remotes --user -d` |
| Disable / enable / delete a remote | `flatpak remote-modify --disable flathub`, `--enable`, `flatpak remote-delete flathub` | add `--user` |
| What a remote offers | `flatpak remote-ls flathub --app` | add `--user` |
| Search | `flatpak search calculator` | same |
| Install | `flatpak install -y flathub org.gnome.Calculator` | `flatpak install --user -y flathub org.gnome.Calculator` |
| Installed apps / runtimes | `flatpak list --app`, `flatpak list --runtime` | `flatpak list --user --app` |
| Details of an installed app | `flatpak info org.gnome.Calculator` | add `--user` |
| Update | `flatpak update -y` | `flatpak update --user -y` |
| Remove app / unused runtimes | `flatpak uninstall -y org.gnome.Calculator`, `flatpak uninstall --unused -y` | add `--user` |

> [!WARNING]
> A remote or app added with `--user` exists only for that user. A task that says "for all users" or "system-wide"
> means the system installation: check the last column of `flatpak remotes -d` and `flatpak list` (`system` or
> `user`). The Flatpak package itself is an RPM: `rpm -q flatpak`.

Commands: [[cmd:dnf]], [[cmd:rpm]], [[cmd:flatpak]]. Lessons: [Repositories and packages](/learn/dnf-repositories),
[Flatpak](/learn/flatpak).

::lab[SW-03]

::lab[SW-05]
