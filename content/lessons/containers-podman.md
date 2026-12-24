---
id: containers-podman
title: Containers with Podman and Quadlet
module: software
minutes: 50
level: intermediate
beyond: true
summary: Beyond RHCSA - run containers with Podman, publish ports, keep data in bind mounts with the right SELinux label, open the firewall, and turn a container into a systemd service with a Quadlet file.
objectives: [DEPLOY-02, SEC-05]
skills: [containers]
commands: [podman, systemctl, firewall-cmd, semanage, curl]
labs: [POD-01, INT-17]
terms: [container, image, quadlet]
related: [dnf-repositories, systemd-services, firewalld, selinux-fundamentals]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "podman-run(1) manual page", url: "https://docs.podman.io/en/latest/markdown/podman-run.1.html" }
  - { title: "podman-systemd.unit(5) - Quadlet", url: "https://docs.podman.io/en/latest/markdown/podman-systemd.unit.5.html" }
---

## Introduction

> [!BEYOND]
> Containers are not on the RHEL 10 EX200 objective list and must not be treated as exam material. They are part of nearly
> every modern RHEL server, though, and they reuse almost everything the exam does teach: services, ports, SELinux labels,
> firewall rules and persistence. Everything marked *needs real-VM verification* depends on the image registry the lab can reach.

A **container** is an ordinary Linux process (or a few) started from an **image**, isolated with namespaces and cgroups and
given its own file system view. An image is a read-only template made of layers, identified by a name such as
`registry.access.redhat.com/ubi10/httpd-24` and a tag. **Podman** is Red Hat's tool for running containers. It needs no background daemon,
works the same as Docker's command line for common tasks, and runs as an ordinary user (**rootless**) by default.

## Objectives

After this lesson you can:

- Pull an image, run, inspect and remove a container.
- Publish a port and open it in the firewall.
- Bind-mount a host directory with the correct SELinux label.
- Run a container as a systemd service with a Quadlet file that starts at boot.

## Theory

### Images and containers

```console
# podman pull registry.access.redhat.com/ubi10/httpd-24
# podman images
# podman run -d --name web -p 8081:8080 registry.access.redhat.com/ubi10/httpd-24
# podman ps
# podman logs web
# podman exec -it web sh
# podman stop web ; podman rm web
```

Use the full name with the registry in scripts and labs; short names depend on `/etc/containers/registries.conf.d/`.
Containers are disposable: when one is removed, everything written inside it is gone unless it was stored on a **volume**.
Whether a given image and registry are reachable from the lab network is an environment fact, not a Podman one: the
lab lesson therefore declares that it needs internet access.

### Ports

`-p HOST:CONTAINER` publishes a container port on the host. The firewall of the host still decides who may connect, so a
published port needs `firewall-cmd --permanent --add-port=8081/tcp` like any other service. Rootless containers cannot bind
host ports below 1024 unless `net.ipv4.ip_unprivileged_port_start` is lowered; rootful containers (run by root) can.
Podman manages its own network rules for published ports; how they interact with firewalld zones on RHEL 10:
*needs real-VM verification*.

### Data, volumes and SELinux

`-v /srv/web:/var/www/html:Z` bind-mounts a host directory into the container. SELinux confines the container
process (`container_t`), which may not read ordinary host labels. The suffix `:Z` relabels the directory with a private
label for this container (`container_file_t` with its own category); `:z` relabels it as shared between containers. Both
change the host directory's label recursively, so never use them on `/home` or system directories. To keep a label
under your own control, set it yourself with `semanage fcontext -a -t container_file_t '/srv/web(/.*)?'` and
`restorecon -R /srv/web`. A container that can read nothing in its bind mount is nearly always an SELinux label problem;
check `ls -Z` and `ausearch -m avc`.

### Rootless and rootful

Rootless containers run as your own user, with a user namespace, their images in `~/.local/share/containers`, and no way
to harm the host beyond what the user could do. They are the safe default. Services started at boot as rootless need the
user's lingering enabled (`loginctl enable-linger USER`) and user units; this lesson uses **rootful** containers
managed by system units because they are simpler to verify with the graders used here.

### Quadlet: containers as systemd services

`podman generate systemd` is deprecated for new work. **Quadlet** replaces it: you describe the container in a
`.container` file, and a systemd generator turns it into a service at `daemon-reload`.

```text
# /etc/containers/systemd/web.container
[Unit]
Description=Intranet web container

[Container]
Image=registry.access.redhat.com/ubi10/httpd-24
PublishPort=8081:8080
Volume=/srv/web:/var/www/html:Z

[Install]
WantedBy=multi-user.target
```

```console
# systemctl daemon-reload
# systemctl start web.service
# systemctl status web.service
```

The generated unit is named after the file (`web.container` gives `web.service`). The `[Install]` section is honored by the
generator, so the service starts at boot without a separate `enable`. If the generator finds a mistake, the service does
not appear: look at `journalctl -b | grep -i quadlet` or run `/usr/lib/systemd/system-generators/podman-system-generator
--dryrun` to see why. The exact generator path and its behavior on RHEL 10: *needs real-VM verification*.
Rootless Quadlet files go to `~/.config/containers/systemd/` and are managed with `systemctl --user`.

### Looking inside and cleaning up

Learn to read a container before you trust it. `podman inspect web` prints the full configuration as JSON (use
`--format` for one field), `podman top web` shows its processes as the host sees them, and `podman logs -f web` follows
its output. A container that exits at once usually has no foreground process or a wrong command; `podman ps -a` shows the
exit code and `podman logs` the reason. Unused images and stopped containers accumulate: `podman rm -a` removes stopped
containers, `podman image prune` removes dangling images and `podman system df` shows how much space storage uses.
Rootless storage lives in the user's home directory, rootful storage in `/var/lib/containers`; on a small lab disk
that directory is the first place to look when a pull fails with "no space left on device".

### Tags and updates

An image name without a tag means `latest`, which changes over time. For servers, pin a version tag in the Quadlet file
(`Image=registry.access.redhat.com/ubi10/httpd-24:latest`) so that a restart does not silently bring a different version, and update by
changing the tag, running `podman pull` and restarting the service. Quadlet can also pull automatically with
`AutoUpdate=registry` together with the `podman-auto-update.timer`, which is convenient but means unreviewed changes in
production. Which tags exist and what they contain is decided by the image's publisher, not by RHEL.

## Visualize

```flow
title: From image to service
steps:
  - { title: "Pull and try", text: "podman run --rm ... to check the image works" }
  - { title: "Data", text: "bind mount with :Z, or a named volume" }
  - { title: "Quadlet file", text: "/etc/containers/systemd/NAME.container" }
  - { title: "Start", text: "systemctl daemon-reload ; systemctl start NAME.service" }
  - { title: "Open", text: "firewall-cmd --permanent --add-port ; --reload" }
  - { title: "Prove", text: "reboot ; curl http://localhost:PORT/" }
```

```layers
title: What a container still needs from the host
layers:
  - { title: "Image", text: "pulled from a registry; no registry means no start" }
  - { title: "SELinux", text: "container_t may use only container_file_t on bind mounts (:Z)" }
  - { title: "Network", text: "published port plus a firewall rule on the host" }
  - { title: "systemd", text: "the Quadlet unit that starts it at boot" }
```

## Commands

| Task | Command |
|---|---|
| Run | [[cmd:podman]] `podman run -d --name web -p 8081:8080 IMAGE` |
| List / logs | `podman ps -a` , `podman logs web` |
| Shell inside | `podman exec -it web sh` |
| Remove | `podman stop web ; podman rm web` |
| Service from a Quadlet file | [[cmd:systemctl]] `systemctl daemon-reload ; systemctl start web.service` |
| Open the port | [[cmd:firewall-cmd]] `firewall-cmd --permanent --add-port=8081/tcp` |
| Test | [[cmd:curl]] `curl -s http://localhost:8081/` |

## Annotated Output

```annotated
command: podman ps
output: |
  CONTAINER ID  IMAGE                             COMMAND               CREATED        STATUS        PORTS                 NAMES
  3f1a2b4c5d6e  registry.access.redhat.com/ubi10/httpd-24:latest    run-httpd           2 minutes ago  Up 2 minutes  0.0.0.0:8081->8080/tcp  web
notes:
  - { line: 2, text: "`Up` is running; `0.0.0.0:8081->8080/tcp` means host port 8081 goes to port 8080 in the container." }
```

## Verify

- `podman ps` shows the container up with the expected port mapping.
- `curl -s http://localhost:PORT/` returns the expected page; from another host the firewall rule is proven.
- `systemctl is-active NAME.service` is `active`, and still so after a reboot.
- `ls -Zd` on the bind-mounted directory shows `container_file_t`.

## Common Mistakes

> [!MISTAKE]
> Bind-mounting a directory without `:Z`. The container starts, then answers 403 or "Permission denied" because
> SELinux hides the files from `container_t`.

- **Storing data inside the container** and losing it on `podman rm`.
- **Using `:Z` on a shared or system directory**, which relabels it for one container.
- **Forgetting the host firewall** for a published port.
- **Editing the generated unit** instead of the Quadlet file; it is regenerated at the next `daemon-reload`.
- **Treating containers as exam content**: they are not on the EX200 list.

## Why Did This Fail?

```diagnose
symptom: "The container runs and curl localhost:8081 works, but the page returns 403 Forbidden. The files are world-readable."
steps:
  - { check: "What label does the bind-mounted directory have?", run: "ls -Zd /srv/web /srv/web/index.html", look_for: "var_t or default_t instead of container_file_t" }
  - { check: "Is SELinux denying the container?", run: "ausearch -m avc -ts recent", look_for: "container_t denied read" }
cause: "The directory was mounted without :Z and still carries a label the container process may not read."
fix: "semanage fcontext -a -t container_file_t '/srv/web(/.*)?' ; restorecon -Rv /srv/web  (or add :Z to the Volume= line) ; restart the container"
```

## Exam Focus

> [!EXAM]
> Containers are not an EX200 objective in RHEL 10. The overlap with the exam is the same as for the web server: services,
> labels, ports and persistence.

## Lab

Run a web container from a Quadlet file with a bind-mounted site, open the port and survive a reboot.

::lab[POD-01]

::lab[INT-17]

## Quiz

::quiz

## Summary

- Podman runs containers without a daemon, rootless by default; images are pulled from a registry.
- Published ports (`-p`) still need a firewall rule; bind mounts need `:Z` or a `container_file_t` label.
- A Quadlet `.container` file in `/etc/containers/systemd/` becomes a systemd service at `daemon-reload`.
- Data worth keeping lives on a bind mount or a volume, not inside the container.

## Cheat Sheet

```bash
podman pull IMG ; podman run -d --name web -p 8081:8080 -v /srv/web:/var/www/html:Z IMG
podman ps -a ; podman logs web ; podman exec -it web sh ; podman stop web ; podman rm web
# Quadlet: /etc/containers/systemd/web.container ([Container] Image= PublishPort= Volume=, [Install] WantedBy=multi-user.target)
systemctl daemon-reload ; systemctl start web.service ; systemctl is-active web.service
firewall-cmd --permanent --add-port=8081/tcp ; firewall-cmd --reload
```
