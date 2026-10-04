---
id: bootloader
title: Kernel arguments and the boot loader
module: troubleshooting
minutes: 40
level: intermediate
summary: Understand how GRUB 2 and Boot Loader Specification entries start RHEL, change kernel arguments persistently with grubby, choose the default kernel, adjust menu settings in /etc/default/grub and regenerate the configuration, and verify what actually booted.
objectives: [DEPLOY-06]
skills: [boot]
commands: [grubby, grub2-mkconfig, uname]
labs: [BOOT-02, TRB-04]
terms: [grub, kernel-command-line, initramfs, kernel]
related: [boot-troubleshooting, dnf-repositories, tuning]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "grubby(8) manual page", url: "https://man7.org/linux/man-pages/man8/grubby.8.html" }
  - { title: "GNU GRUB manual", url: "https://www.gnu.org/software/grub/manual/grub/grub.html" }
  - { title: "Boot Loader Specification", url: "https://uapi-group.org/specifications/specs/boot_loader_specification/" }
---

## Introduction

The boot loader is the first program of yours that runs: GRUB 2 shows a menu, loads a kernel and an initramfs, and
passes the kernel a command line. Changing that command line is how you switch on features (`audit=1`), set a serial
console, or reserve memory for crash dumps; choosing the default entry decides which installed kernel runs after a
reboot. The objective *Modify the system bootloader* expects persistent changes - and a wrong change can make the
machine unbootable, so knowing how to verify before rebooting is part of the skill.

## Objectives

After this lesson you can:

- Describe the RHEL boot loader layout: GRUB 2, `/etc/default/grub`, BLS entries in `/boot/loader/entries/`, `grub.cfg` and `grubenv`.
- Add and remove kernel arguments for one or all kernels with `grubby` (EX200: *Modify the system bootloader*).
- List boot entries and set the default kernel.
- Change menu settings such as the timeout and regenerate the configuration with `grub2-mkconfig`.
- Confirm the running kernel and its arguments after a reboot.

## Theory

### The pieces

| Path | Role |
|---|---|
| `/etc/default/grub` | Global settings: `GRUB_TIMEOUT`, `GRUB_CMDLINE_LINUX` (default arguments for new kernels), `GRUB_DEFAULT` |
| `/boot/loader/entries/*.conf` | One **Boot Loader Specification (BLS)** file per installed kernel: title, kernel, initrd, `options` (its arguments) |
| `/boot/grub2/grub.cfg` | Generated GRUB script that reads the BLS entries; never edit it by hand |
| `/boot/grub2/grubenv` | Small saved state, including `saved_entry` (the default) and, on older layouts, `kernelopts` |
| `/boot/efi/EFI/redhat/` | On UEFI systems, the GRUB binary and a stub `grub.cfg` that points to `/boot/grub2/grub.cfg` |

Because each kernel has its own BLS file, kernel arguments are a per-entry property. That is why the right tool is
**grubby**, which edits those entries (and keeps `/etc/default/grub` in step when you target `ALL`), rather than a
hand-edited `grub.cfg`.

### Kernel arguments with grubby

```console
# grubby --info=ALL                                     # every entry: index, kernel, args, root, initrd, title
# grubby --info=DEFAULT                                 # only the default entry
# grubby --update-kernel=ALL --args="audit=1"           # add to every kernel
# grubby --update-kernel=ALL --remove-args="rhgb quiet" # remove from every kernel
# grubby --update-kernel=/boot/vmlinuz-$(uname -r) --args="console=ttyS0,115200"   # one kernel only
```

`--update-kernel=ALL` also updates `GRUB_CMDLINE_LINUX` so that kernels installed later inherit the change. Arguments
take the form `name` or `name=value`; to change a value, remove the old one and add the new one, or simply add
`name=newvalue` (grubby replaces an existing argument with the same name).

The running system shows its actual command line in `/proc/cmdline`. Comparing it with `grubby --info=DEFAULT` tells
you whether a change is already active (no) and what the next boot will use (the grubby output).

### Default kernel

After a kernel update the newest kernel becomes the default. To boot another one by default:

```console
# grubby --default-kernel
/boot/vmlinuz-6.12.0-55.el10.x86_64
# grubby --set-default=/boot/vmlinuz-6.12.0-40.el10.x86_64
# grubby --default-index
1
```

`--set-default-index=N` does the same by position (0 is the first entry in the menu).

### Menu settings and grub2-mkconfig

Settings that belong to the menu itself - how long it waits (`GRUB_TIMEOUT`), whether it is hidden, the terminal
(`GRUB_TERMINAL`, `GRUB_SERIAL_COMMAND`) - live in `/etc/default/grub` and take effect only after regenerating the
GRUB configuration:

```console
# sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=10/' /etc/default/grub
# grub2-mkconfig -o /boot/grub2/grub.cfg
```

On RHEL 9.3 and later (including RHEL 10), `/boot/grub2/grub.cfg` is the right output path on both BIOS and UEFI
systems; the EFI partition only holds a small stub that loads it. If you change `GRUB_CMDLINE_LINUX` by hand, add
`--update-bls-cmdline` so that existing BLS entries receive the new arguments as well - or, simpler, use grubby.

### One-time changes and recovery

Pressing `e` at the GRUB menu edits the selected entry for **this boot only** - the way to add `rd.break`,
`systemd.unit=rescue.target` or `init=/bin/bash` in an emergency (see the boot troubleshooting lesson). Nothing typed
there is saved. Conversely, a bad persistent argument (for example a wrong `root=`) can be undone at the menu for one
boot, after which you fix it with grubby. Before rebooting after any boot loader change, run `grubby --info=DEFAULT`
and read the line twice.

### Common kernel arguments

You do not need to memorise kernel parameters for the exam - the task gives you the exact string - but recognising
the usual ones helps you avoid removing something important:

| Argument | Meaning |
|---|---|
| `ro` | mount the root file system read-only at first (systemd remounts it read-write) |
| `root=UUID=…` or `root=/dev/mapper/…` | the root file system |
| `rd.lvm.lv=VG/LV` | logical volumes the initramfs must activate to find root and swap |
| `resume=…` | swap device for hibernation |
| `crashkernel=…` | memory reserved for kdump |
| `console=tty0 console=ttyS0,115200n8` | where kernel and boot messages are printed (last one is the main console) |
| `rhgb quiet` | graphical boot splash and fewer messages - safe to remove when you want to see boot output |
| `audit=1`, `audit_backlog_limit=N` | enable kernel auditing early, size of its buffer |
| `systemd.unit=rescue.target`, `rd.break`, `init=/bin/bash` | recovery - use for one boot only |

Removing `root=` or the `rd.lvm.lv=` entries of an LVM root makes the system unbootable; the dracut emergency shell
that appears then is the symptom. If that happens, edit the entry at the menu for one boot, restore the argument
with grubby once the system is up, and verify with `grubby --info=ALL`.

### Kernel arguments and other tools

Some features have their own interface that edits kernel arguments for you: tuned's `bootloader` plugin, `fips-mode-setup`,
`kdumpctl` (crashkernel). Prefer them when a task names them; otherwise grubby is the general tool. Whatever edits
the arguments, the verification is the same: `grubby --info=ALL` before the reboot, `/proc/cmdline` after it.

## Visualize

```flow
title: Boot sequence and where you can change it
steps:
  - { title: "Firmware", text: "BIOS or UEFI loads GRUB" }
  - { title: "GRUB menu", text: "GRUB_TIMEOUT, default entry; 'e' edits for one boot" }
  - { title: "BLS entry", text: "/boot/loader/entries/*.conf: kernel, initrd, options (grubby)" }
  - { title: "Kernel + initramfs", text: "the command line in /proc/cmdline" }
  - { title: "systemd", text: "default target, units" }
```

```layers
title: Who edits what
layers:
  - { title: "grubby", text: "BLS entries: kernel arguments, default kernel" }
  - { title: "/etc/default/grub + grub2-mkconfig", text: "menu settings, defaults for new kernels" }
  - { title: "GRUB editor (e)", text: "one boot only - recovery" }
  - { title: "/boot/grub2/grub.cfg", text: "generated - never by hand" }
```

## Commands

| Task | Command |
|---|---|
| Show entries | [[cmd:grubby]] `grubby --info=ALL` |
| Add an argument everywhere | `grubby --update-kernel=ALL --args="audit_backlog_limit=8192"` |
| Remove an argument | `grubby --update-kernel=ALL --remove-args="quiet"` |
| Default kernel | `grubby --default-kernel`, `grubby --set-default=/boot/vmlinuz-…` |
| Menu timeout | `GRUB_TIMEOUT=10` in `/etc/default/grub` |
| Regenerate configuration | [[cmd:grub2-mkconfig]] `grub2-mkconfig -o /boot/grub2/grub.cfg` |
| What is running now | [[cmd:uname]] `uname -r`, `cat /proc/cmdline` |

```console
# grubby --update-kernel=ALL --args="audit_backlog_limit=8192"
# grubby --info=DEFAULT | grep ^args
args="ro console=tty0 console=ttyS0,115200n8 audit_backlog_limit=8192"
# grep -c audit_backlog_limit /proc/cmdline
0
# systemctl reboot
...
# grep -o 'audit_backlog_limit=[0-9]*' /proc/cmdline
audit_backlog_limit=8192
```

## Annotated Output

```annotated
command: grubby --info=DEFAULT
output: |
  index=0
  kernel="/boot/vmlinuz-6.12.0-55.el10.x86_64"
  args="ro console=tty0 console=ttyS0,115200n8 audit_backlog_limit=8192"
  root="UUID=5f3c1a0e-7b2d-4c8e-9a61-2d4b8f0c3e17"
  initrd="/boot/initramfs-6.12.0-55.el10.x86_64.img"
  title="Red Hat Enterprise Linux (6.12.0-55.el10.x86_64) 10.0 (Coughlan)"
notes:
  - { line: 1, text: "Position in the menu; `--set-default-index=0` would select this entry." }
  - { line: 3, text: "The arguments the **next** boot of this entry will use - not necessarily what is running now (`/proc/cmdline`)." }
  - { line: 4, text: "The root file system, by UUID. A wrong value here makes the system drop to the dracut emergency shell." }
  - { line: 5, text: "The initramfs that matches this kernel version; regenerated by dracut when kernels are installed." }
```

## Verify

- `grubby --info=ALL | grep args` shows the argument on every entry (or on the one the task named).
- `grubby --default-kernel` is the kernel the task wants.
- `grep GRUB_TIMEOUT /etc/default/grub` and `grep 'set timeout' /boot/grub2/grub.cfg` agree after `grub2-mkconfig`.
- After rebooting: `cat /proc/cmdline` and `uname -r`.

## Common Mistakes

> [!MISTAKE]
> Editing `/boot/grub2/grub.cfg` or a BLS file with a typo and rebooting without checking. Use grubby, then read
> `grubby --info=DEFAULT` before you reboot.

- **Changing only `/etc/default/grub`** and expecting existing kernels to get the new `GRUB_CMDLINE_LINUX`.
- **Forgetting `grub2-mkconfig`** after changing `GRUB_TIMEOUT`.
- **Editing at the GRUB menu** and believing the change is permanent.
- **Updating one kernel** when the task says "all kernels" (`--update-kernel=ALL`).
- **Using quotes wrongly**: `--args=console=ttyS0,115200` works; spaces between several arguments need quotes.

## Why Did This Fail?

```diagnose
symptom: "You set GRUB_TIMEOUT=10 in /etc/default/grub, but the menu still disappears after 1 second."
steps:
  - { check: "What does the generated configuration say?", run: "grep -n 'set timeout' /boot/grub2/grub.cfg", look_for: "set timeout=1 - the old value" }
  - { check: "Is the menu hidden by a saved flag?", run: "grub2-editenv list", look_for: "menu_auto_hide=1" }
cause: "/etc/default/grub is only an input: grub.cfg was not regenerated (and/or menu_auto_hide hides the menu)."
fix: "grub2-mkconfig -o /boot/grub2/grub.cfg (and grub2-editenv - unset menu_auto_hide if needed), then check grub.cfg again."
```

## Exam Focus

> [!EXAM]
> Persistent kernel argument: `grubby --update-kernel=ALL --args="…"`, verify with `grubby --info=ALL`. Menu setting:
> `/etc/default/grub` + `grub2-mkconfig -o /boot/grub2/grub.cfg`. Reboot once to prove it, then check `/proc/cmdline`.

- Never remove `ro`, `root=` or the console arguments you did not add.

## Lab

Add a kernel argument to every kernel, lengthen the boot menu timeout, and prove both after a reboot.

::lab[BOOT-02]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[TRB-04]

## Quiz

::quiz

## Summary

- GRUB reads BLS entries (`/boot/loader/entries/`), one per kernel, each with its own `options`.
- grubby adds/removes arguments (`--update-kernel=ALL --args/--remove-args`) and sets the default kernel.
- `/etc/default/grub` holds menu settings and defaults for new kernels; apply with `grub2-mkconfig -o /boot/grub2/grub.cfg`.
- The GRUB editor is for one boot only; `/proc/cmdline` shows what really booted.

## Cheat Sheet

```bash
grubby --info=ALL ; grubby --info=DEFAULT ; grubby --default-kernel ; grubby --default-index
grubby --update-kernel=ALL --args="name=value" ; grubby --update-kernel=ALL --remove-args="quiet rhgb"
grubby --set-default=/boot/vmlinuz-VERSION ; grubby --set-default-index=1
vim /etc/default/grub   # GRUB_TIMEOUT=10
grub2-mkconfig -o /boot/grub2/grub.cfg ; grub2-editenv list
cat /proc/cmdline ; uname -r ; ls /boot/loader/entries/
```
