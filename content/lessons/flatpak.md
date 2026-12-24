---
id: flatpak
title: Flatpak remotes and applications
module: software
minutes: 35
level: foundation
summary: Understand how Flatpak complements RPM, add and inspect Flatpak remotes system-wide or per user, and search, install, run, update and remove Flatpak applications and their runtimes.
objectives: [SW-03, SW-04]
skills: [flatpak]
commands: [flatpak, dnf]
labs: [SW-02, SW-07]
terms: [appstream-repo, subscription]
related: [dnf-repositories, documentation]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Flatpak documentation - using Flatpak", url: "https://docs.flatpak.org/en/latest/using-flatpak.html" }
  - { title: "flatpak(1) command reference", url: "https://docs.flatpak.org/en/latest/flatpak-command-reference.html" }
  - { title: "Flathub setup", url: "https://flathub.org/setup" }
---

## Introduction

RPM packages integrate deeply with the operating system: they share libraries, run scripts as root and are updated
with the system. That is right for the OS and server software, but less convenient for desktop applications that want
newer versions than the distribution ships. **Flatpak** packages an application together with a **runtime** (a shared
set of libraries) and runs it in a sandbox, independently of the system's RPMs. RHEL 10 added Flatpak to the exam
objectives: *configure access to Flatpak repositories* and *install and remove Flatpak software packages*. The
commands are consistent and few; the details that matter are the remote, the installation scope and the application
ID.

## Objectives

After this lesson you can:

- Explain remotes, applications, runtimes and refs.
- Add, list, modify and remove Flatpak remotes, system-wide or per user (EX200: *Configure access to Flatpak repositories*).
- Search for, install, run, update and uninstall Flatpak applications (*Install and remove Flatpak software packages*).
- Verify the result with `flatpak remotes` and `flatpak list`.

## Theory

### Vocabulary

- A **remote** is a Flatpak repository, like a dnf repository: a name and a URL, plus a GPG key that verifies content.
  Public example: **Flathub** (`https://dl.flathub.org/repo/`). Red Hat also publishes Flatpak applications for RHEL
  in its own registry, which requires a registered system and authentication - these labs use Flathub instead.
- An **application** is identified by a reverse-DNS **application ID** such as `org.gnome.Calculator`. The display
  name ("Calculator") is not what you type.
- A **runtime** provides the libraries applications build on (`org.gnome.Platform`, `org.freedesktop.Platform`,
  `org.kde.Platform`). Installing an application installs the runtime it needs, once, shared by other applications.
- A **ref** is the full identifier: `app/org.gnome.Calculator/x86_64/stable`.

### Installation scope

Flatpak has two installations: **system** (`/var/lib/flatpak`, managed by root, available to every user) and **user**
(`~/.local/share/flatpak`, per user, no root needed). Remotes and applications belong to one installation. As root the
default is system; `--user` and `--system` choose explicitly. A grader that checks "installed on the system" looks at
the system installation, so a `--user` install as root does not count.

### Remotes

```console
# flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
# flatpak remotes -d
Name    Title   URL                        Collection ID Subset Filter Priority Options
flathub Flathub https://dl.flathub.org/repo/ -            -      -      1        system
```

- `remote-add NAME URL` accepts a `.flatpakrepo` file (which carries the real URL and the GPG key) or a repository URL
  together with `--gpg-import=KEYFILE`. `--if-not-exists` makes the command safe to repeat.
- `remotes` (or `remote-list`) lists remotes; `-d` adds URLs and details.
- `remote-modify --disable NAME` / `--enable` toggles a remote; `remote-delete NAME` removes it (refused while
  applications from it are installed unless you add `--force`).
- `remote-ls NAME --app` lists what a remote offers.

### Applications

```console
# flatpak search calculator
# flatpak install -y flathub org.gnome.Calculator
# flatpak list --app
Name        Application ID        Version Branch Installation
Calculator  org.gnome.Calculator  48.1    stable system
# flatpak info org.gnome.Calculator
# flatpak run org.gnome.Calculator         # needs a graphical session
# flatpak update -y
# flatpak uninstall -y org.gnome.Calculator
# flatpak uninstall --unused -y            # remove runtimes no application uses
```

`flatpak install REMOTE APP-ID` resolves the runtime and asks for confirmation (`-y` answers yes). `flatpak list`
shows applications and runtimes; `--app` limits to applications, `--runtime` to runtimes. `flatpak uninstall` removes
an application but leaves the runtime, which `--unused` cleans up; `--delete-data` also removes the user's application
data in `~/.var/app/ID`.

### Updates, permissions and offline use

`flatpak update` updates every application and runtime in both installations (or one with `--system`/`--user`), and
`flatpak update APP-ID` a single one. Updates are atomic: the new version is deployed next to the old one and
switched to only when complete, so an interrupted download never leaves a half-installed application. Old runtime
branches stay until no application uses them; `flatpak uninstall --unused` removes them.

Each application declares the permissions it needs (file system paths, network, devices, D-Bus services). `flatpak
info --show-permissions APP-ID` lists them and `flatpak override` changes them - as root for everyone, or with
`--user` for one user. That is desktop-administration territory beyond the exam, but it explains why a Flatpak
application may not see a directory that an RPM program can read.

Remotes are network services. If a lab or production system has no internet access, Flatpak content can come from an
internal mirror or a USB drive (`flatpak create-usb`), in the same way that dnf uses a local mirror. Whatever the
source, the commands for remotes and applications stay the same, so a task only changes the name and the URL you type.

### Flatpak versus RPM

| | RPM / dnf | Flatpak |
|---|---|---|
| Typical content | OS, services, command-line tools | Desktop applications |
| Libraries | Shared with the system | From a runtime, isolated |
| Repositories | `/etc/yum.repos.d/*.repo` | `flatpak remote-add`, stored in `/var/lib/flatpak/repo` |
| Installed where | `/usr`, `/etc`, … | `/var/lib/flatpak` or `~/.local/share/flatpak` |
| Query | `rpm -q`, `dnf list installed` | `flatpak list` |

The `flatpak` command itself is an RPM (`dnf install flatpak`). Services such as httpd remain RPM territory. Both
systems can install the same application side by side - an RPM `gnome-calculator` and the Flatpak
`org.gnome.Calculator` are independent and are updated by different commands, so know which one a task refers to.

## Visualize

```flow
title: Install an application from a new remote
steps:
  - { title: "Tooling", text: "rpm -q flatpak (dnf install flatpak if missing)" }
  - { title: "Remote", text: "flatpak remote-add --if-not-exists flathub URL.flatpakrepo" }
  - { title: "Find", text: "flatpak search NAME → application ID" }
  - { title: "Install", text: "flatpak install -y flathub APP-ID (runtime comes with it)" }
  - { title: "Verify", text: "flatpak remotes -d ; flatpak list --app" }
```

```layers
title: What a Flatpak application runs on
layers:
  - { title: "Application", text: "org.gnome.Calculator - the app and its own files" }
  - { title: "Runtime", text: "org.gnome.Platform - shared libraries, installed once" }
  - { title: "Sandbox", text: "bubblewrap namespaces; permissions granted per application" }
  - { title: "Host kernel", text: "the RHEL kernel - the only part shared with RPM software" }
```

## Commands

| Task | Command |
|---|---|
| Add a remote | [[cmd:flatpak]] `flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo` |
| List remotes | `flatpak remotes -d` |
| Disable / delete a remote | `flatpak remote-modify --disable NAME`, `flatpak remote-delete NAME` |
| Search | `flatpak search calculator` |
| Install system-wide | `flatpak install -y flathub org.gnome.Calculator` |
| Install for one user | `flatpak install --user -y flathub org.gnome.Calculator` |
| List installed | `flatpak list --app`, `flatpak list --runtime` |
| Uninstall | `flatpak uninstall -y APP-ID`, `flatpak uninstall --unused -y` |
| Install the tool | [[cmd:dnf]] `dnf install -y flatpak` |

```console
# flatpak remotes
Name    Options
flathub system
# flatpak install -y flathub org.gnome.Calculator
Looking for matches…
Required runtime for org.gnome.Calculator/x86_64/stable (runtime/org.gnome.Platform/x86_64/48) found in remote flathub
...
Installation complete.
```

## Annotated Output

```annotated
command: flatpak list --columns=application,branch,installation
output: |
  Application ID               Branch   Installation
  org.gnome.Calculator         stable   user
  org.gnome.Platform           48       user
  org.freedesktop.Platform.GL.default  24.08  system
notes:
  - { line: 1, text: "`--columns` picks fields; without `--app` the list includes runtimes." }
  - { line: 2, text: "Installed in the **user** installation - invisible to other users and to a check of the system installation." }
  - { line: 3, text: "The runtime went to the same installation as the application that needed it." }
  - { line: 4, text: "Runtime extensions such as GL drivers are installed automatically." }
```

## Verify

- `flatpak remotes -d` shows the remote with the right URL and the `system` option (unless a user remote was requested).
- `flatpak list --app --columns=application,installation` shows the application ID in the right installation.
- After uninstalling: the ID is gone from `flatpak list --app`, and `flatpak uninstall --unused` has nothing left to do.

## Common Mistakes

> [!MISTAKE]
> Installing with `--user` (or adding a `--user` remote) when the task asks for an application available to everyone.
> System scope is the default for root - only add `--user` when the task says so.

- **Using the display name**: `flatpak install flathub Calculator` may prompt or pick the wrong match; use the application ID.
- **Wrong remote URL**: the `.flatpakrepo` file and the repository URL are different addresses; follow the task text exactly.
- **Assuming `dnf` sees Flatpak apps**: `rpm -q` knows nothing about them; verify with `flatpak list`.
- **Removing a remote before its applications**: `remote-delete` refuses; uninstall first (or use `--force` knowingly).

## Why Did This Fail?

```diagnose
symptom: "flatpak install flathub org.gnome.Calculator fails with: error: No remote refs found for 'flathub'."
steps:
  - { check: "Is the remote defined in the installation you are using?", run: "flatpak remotes -d", look_for: "flathub missing, or present only with the user option while installing system-wide" }
  - { check: "Can the system reach the remote?", run: "curl -sI https://dl.flathub.org/repo/summary | head -1", look_for: "HTTP/2 200 - anything else means a network or proxy problem" }
cause: "The remote exists only in the other installation scope, or the machine cannot reach the remote."
fix: "Add the remote in the same scope you install into (system by default for root) and make sure the URL is reachable, then install again."
```

## Exam Focus

> [!EXAM]
> Add the remote with exactly the given name and URL, install with the exact application ID, in system scope unless
> told otherwise, and confirm with `flatpak remotes -d` and `flatpak list --app`. Flatpak installations persist across
> reboots.

- If `flatpak` is missing, it is an RPM: `dnf install -y flatpak` from the configured repositories.

## Lab

Configure the Flathub remote and install an application system-wide. (This lab needs internet access from the lab
machines; your administrator enables it with `lab.internet`.)

::lab[SW-02]

Practice with less guidance, including a repair and a removal by policy:

::lab[SW-07]

## Quiz

::quiz

## Summary

- Remotes are Flatpak repositories; applications are identified by reverse-DNS IDs and run on shared runtimes.
- System installation (`/var/lib/flatpak`, default for root) versus user installation (`--user`).
- `remote-add --if-not-exists`, `remotes -d`, `remote-modify`, `remote-delete`.
- `search`, `install -y REMOTE ID`, `list --app`, `info`, `run`, `update`, `uninstall`, `uninstall --unused`.

## Cheat Sheet

```bash
dnf install -y flatpak
flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak remotes -d ; flatpak remote-ls flathub --app ; flatpak remote-modify --disable NAME ; flatpak remote-delete NAME
flatpak search NAME ; flatpak install -y flathub APP.ID ; flatpak install --user -y flathub APP.ID
flatpak list --app [--columns=application,installation] ; flatpak info APP.ID ; flatpak run APP.ID
flatpak update -y ; flatpak uninstall -y APP.ID ; flatpak uninstall --unused -y
```
