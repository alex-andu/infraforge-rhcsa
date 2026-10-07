---
id: kernel-modules
title: Kernel modules and installed kernels
module: services
minutes: 35
level: advanced
beyond: true
summary: Beyond RHCSA - list, inspect, load and unload kernel modules, pass module parameters, load modules at boot or keep them from loading, and know which kernels are installed and which one boots by default.
objectives: [DEPLOY-06]
skills: [kernel-modules]
commands: [modprobe, grubby, dnf, uname]
labs: [KMOD-01]
terms: [kernel-module, modprobe-d]
related: [bootloader, dnf-repositories, systemd-services]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "modprobe(8) manual page", url: "https://man7.org/linux/man-pages/man8/modprobe.8.html" }
  - { title: "modules-load.d(5) manual page", url: "https://man7.org/linux/man-pages/man5/modules-load.d.5.html" }
  - { title: "modprobe.d(5) manual page", url: "https://man7.org/linux/man-pages/man5/modprobe.d.5.html" }
---

## Introduction

> [!BEYOND]
> Kernel modules are not an EX200 objective, but the exam's boot and bootloader tasks (`grubby`, kernel arguments)
> and every driver problem you meet in production rest on them. This lesson shows how the running kernel gets its
> drivers and how you control that.

The Linux kernel is built from a small core plus **modules**: drivers and features (file systems, network and storage
drivers, firewall helpers) that are loaded when needed and can be unloaded again. Most are loaded automatically by
udev when hardware appears or by the kernel when a feature is first used. As administrator you step in when a module
must be loaded at every boot, must be given a parameter, or must be kept out.

## Objectives

After this lesson you can:

- List loaded modules and read what a module provides and accepts.
- Load and unload modules with their dependencies.
- Make a module load at boot, set its parameters permanently, and block one from loading.
- Show the running kernel and the installed kernels, and choose the default one.

## Theory

### The running kernel and its modules

`uname -r` prints the running kernel's version. The modules for each installed kernel live in
`/lib/modules/VERSION/`. Modules are loaded **per running kernel**: after a kernel update and reboot, the modules of
the new kernel are used. This also means a module can fail to load because the packages that provide it match a
different kernel version.

```console
# uname -r
# lsmod | head
# modinfo loop
```

`lsmod` shows loaded modules, their size and "used by" count; it reads `/proc/modules`. `modinfo MODULE` shows the
file, licence, description, dependencies (`depends:`) and parameters (`parm:`); `modinfo -p MODULE` prints only the
parameters. If `modinfo` cannot find a module, it is not part of the installed kernel packages. On RHEL 10, some
rarely used modules are in the separate `kernel-modules-extra` package, so a missing driver is often a missing
package: *needs real-VM verification* for any specific module you rely on.

### Loading and unloading

```console
# modprobe dummy                  # load, with dependencies
# modprobe dummy numdummies=2     # load with a parameter
# modprobe -r dummy               # unload (fails while it is in use)
```

Use `modprobe`, not `insmod`/`rmmod`: modprobe resolves dependencies using `modules.dep`. A module that shows a non-zero
"used by" count cannot be removed until its users are. Loading a module this way lasts until the next reboot.

### Load at boot

systemd's `systemd-modules-load.service` reads `/etc/modules-load.d/*.conf` early in boot; each file lists module names,
one per line:

```text
# /etc/modules-load.d/dummy.conf
dummy
```

Use a descriptive file name and keep one purpose per file, like any drop-in.

### Parameters and blocking

Options for a module are written to `/etc/modprobe.d/NAME.conf` and apply every time the module is loaded, by hand,
by udev or by modules-load.d:

```text
# /etc/modprobe.d/dummy.conf
options dummy numdummies=2
```

To keep a module from being loaded automatically, add `blacklist NAME`. A blacklist only stops *alias-based*
automatic loading; `modprobe NAME` or a dependency can still load it. To prevent every load, replace the module with
a command that fails: `install NAME /bin/false`. `modprobe -c` prints the effective configuration, which is how you
check that your file is read. If a driver is needed in early boot, the initramfs may contain a copy of the old
configuration; rebuild it with `dracut -f` when you change a module needed to reach the root file system. That
step, and the exact effect of a blacklist on RHEL 10, are *needs real-VM verification*.

### Installed kernels

New kernel packages are installed beside the old ones (up to `installonly_limit` in `/etc/dnf/dnf.conf`, three by
default), so a failed update can be undone by booting the previous one. `rpm -q kernel-core` lists the installed
versions, `grubby --default-kernel` prints the default one, and `grubby --set-default /boot/vmlinuz-VERSION` chooses
another. `grubby --info=ALL` shows every entry with its arguments. A kernel update takes effect only after a reboot;
until then `uname -r` still shows the old version.

```console
# dnf install -y kernel         # installs the newest kernel beside the current one
# rpm -q kernel-core
# grubby --default-kernel
```

### Parameters on the kernel command line

Modules can also receive parameters from the boot loader: an argument of the form `module.parameter=value` on the kernel
command line applies to that module when it loads, and to built-in code that has the same name. This is useful when the
parameter is needed before `/etc` is readable, for example for a storage driver in the initramfs. Add it with
`grubby --update-kernel=ALL --args="dummy.numdummies=2"` and remove it with `--remove-args`. For ordinary modules,
`/etc/modprobe.d` is cleaner because it does not depend on the boot entry and is visible to configuration management.

### Diagnosing a module that will not load

Start with the kernel's own message: `modprobe NAME` prints the reason, and `journalctl -k | tail` or `dmesg` has details.
"Module NAME not found in directory /lib/modules/VERSION" means the module is not shipped for this kernel (check for a
`kernel-modules-extra` package and for a mismatch between `uname -r` and the installed packages). "Operation not
permitted" or "Key was rejected by service" points to Secure Boot refusing an unsigned module. "Resource temporarily
unavailable" or "Device or resource busy" on removal means something still uses it; `lsmod` shows the "used by" column.
In a lab VM Secure Boot is normally off, so the first two causes are the realistic ones.

### Why this matters for the exam topics

The EX200 boot tasks never ask you to build a module, but they do ask you to change what the kernel starts with: kernel
arguments, the default kernel, a different target. Knowing that arguments can reach modules, that a new kernel carries its
own module set and that nothing persistent happens without a file or a boot entry, helps you answer "make it permanent"
correctly. The same habit applies here as everywhere in this course: change the live state, write the persistent
configuration, then reboot and check.

## Visualize

```flow
title: Module at every boot, with a parameter
steps:
  - { title: "Inspect", text: "modinfo -p NAME shows the parameters it accepts" }
  - { title: "Load now", text: "modprobe NAME option=value, check with lsmod" }
  - { title: "Persist the load", text: "echo NAME > /etc/modules-load.d/NAME.conf" }
  - { title: "Persist the option", text: "options NAME option=value in /etc/modprobe.d/NAME.conf" }
  - { title: "Prove it", text: "reboot, then lsmod and /sys/module/NAME/parameters" }
```

```layers
title: Where module behaviour comes from
layers:
  - { title: "Kernel command line", text: "NAME.option=value via grubby --args (applies at boot to built-in and modules)" }
  - { title: "/etc/modprobe.d", text: "options, blacklist, install rules" }
  - { title: "/etc/modules-load.d", text: "modules to load at boot" }
  - { title: "/lib/modules/VERSION", text: "the module files of the running kernel" }
```

## Commands

| Task | Command |
|---|---|
| Running kernel | `uname -r` |
| Loaded modules | [[cmd:modprobe]] `lsmod` |
| Module information | `modinfo -p loop` |
| Load / unload | `modprobe NAME` / `modprobe -r NAME` |
| Effective configuration | `modprobe -c \| grep NAME` |
| Installed kernels | `rpm -q kernel-core` |
| Default boot kernel | [[cmd:grubby]] `grubby --default-kernel` |

## Annotated Output

```annotated
command: lsmod | grep dummy
output: |
  dummy                  12288  0
notes:
  - { line: 1, text: "Module name, size in bytes, and how many other modules or users hold it. 0 means it can be unloaded." }
```

## Verify

- `lsmod | grep NAME` shows the module loaded; `cat /sys/module/NAME/parameters/PARAM` shows the value in use (when the module exports it).
- `modprobe -c | grep NAME` shows your `options` or `blacklist` lines.
- After a reboot without any manual `modprobe`, the module is loaded and the parameter has the intended value.
- `uname -r` equals the kernel you expected to boot.

## Common Mistakes

> [!MISTAKE]
> Loading a module with `modprobe` and stopping there. It is gone after the next reboot; the load needs
> `/etc/modules-load.d/`, and parameters need `/etc/modprobe.d/`.

- **Using `insmod`** and getting "Unknown symbol" errors: it ignores dependencies.
- **Blacklisting a module another module depends on** and wondering why it still loads.
- **Editing `/etc/modprobe.conf`**, a file this system does not read; use `/etc/modprobe.d/*.conf`.
- **Expecting a new kernel after `dnf install kernel`** without rebooting.

## Why Did This Fail?

```diagnose
symptom: "modprobe dummy numdummies=2 reports success, but after a reboot only one dummy interface exists."
steps:
  - { check: "Is the module loaded at boot, and with which parameter?", run: "lsmod | grep dummy; ip -br link | grep -c dummy; modprobe -c | grep dummy", look_for: "no options line for dummy in the effective configuration" }
  - { check: "Where did the command-line parameter go?", run: "ls /etc/modprobe.d /etc/modules-load.d", look_for: "no files for dummy" }
cause: "The load and the parameter were given on the command line only; nothing persistent describes them."
fix: "echo dummy > /etc/modules-load.d/dummy.conf ; echo 'options dummy numdummies=2' > /etc/modprobe.d/dummy.conf ; reboot and check."
```

## Exam Focus

> [!EXAM]
> Not an EX200 objective. The related exam skills are kernel arguments with `grubby` and booting an installed
> kernel; this lesson explains where those arguments end up.

## Lab

Load a module with a parameter at every boot, keep another one out, and check the installed kernels.

::lab[KMOD-01]

## Quiz

::quiz

## Summary

- Modules belong to the running kernel; `lsmod`, `modinfo` and `modprobe` inspect and change them live.
- Persist loading in `/etc/modules-load.d/*.conf` and options or blocking in `/etc/modprobe.d/*.conf`.
- `blacklist` stops automatic loading only; `install NAME /bin/false` blocks it completely.
- Kernels are installed beside each other; a new one needs a reboot, `grubby` chooses the default.

## Cheat Sheet

```bash
uname -r ; lsmod | grep NAME ; modinfo -p NAME
modprobe NAME option=value ; modprobe -r NAME
echo NAME > /etc/modules-load.d/NAME.conf
echo 'options NAME option=value' > /etc/modprobe.d/NAME.conf
echo 'blacklist NAME' > /etc/modprobe.d/blacklist-NAME.conf ; modprobe -c | grep NAME
rpm -q kernel-core ; grubby --default-kernel ; grubby --info=ALL
```
