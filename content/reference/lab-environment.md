---
id: lab-environment
title: How the lab environment works
summary: What happens when you start a lab, which machines you get and how you reach them, what Reset and the forced restart do, and exactly how grading and persistence validation work.
order: 100
group: platform
---

## In one minute

Every lab and mock exam runs on **fresh RHEL 10 virtual machines** created for you on the platform's Proxmox VE
server. You get a root shell in the browser, you change the machines however you like, and the platform grades the
**state** of the machines (users, files, services, mounts, labels...), never the commands you typed. Labs that say
so, and every exam-style task and mock exam, are graded **after a reboot**, so only what is persistent counts.

```flow
title: Life of a lab environment
steps:
  - { title: "Start", text: "clone the RHEL 10 template" }
  - { title: "Prepare", text: "network, disks, host names, the lab's scenario" }
  - { title: "Baseline snapshot", text: "what Reset returns to" }
  - { title: "You work", text: "browser terminal, root" }
  - { title: "Grade", text: "optional reboot, then state checks" }
  - { title: "Delete", text: "by you, or when it expires" }
```

## The machines

| What | Details |
|---|---|
| Operating system | RHEL 10 from a prepared template: a minimal server install plus the tools the objectives need (man pages and `/usr/share/doc` included). |
| Names | `servera`, `serverb`... with full names in the lab domain (shown in the workspace as *fqdn*). The lab hosts are in `/etc/hosts` on every machine. |
| Network | The **first interface** is the platform's management link: a static address, DNS and gateway. Never change it; grading and your terminal use it. Labs about networking give you a **second interface** to configure, and the workspace lists the free addresses you may use on it. |
| Extra disks | Storage labs add empty disks. Their device names (`/dev/vdb`, `/dev/sdb`...) are shown in the workspace and written into the task text; always check with `lsblk` before you partition anything. |
| Software | Packages come from the template. Labs that install software use the platform's local package mirror when one is configured (the lab says so). Flatpak labs that need Flathub only run where the lab network may reach the internet. |
| Registration | Lab clones are not registered with Red Hat and do not install updates on their own. |

## Your access

- The **terminal** tab opens an SSH session to the machine and gives you a **root** shell (the platform logs in with
  its own key and runs `sudo -i`). Use `su - USER` to test as another user.
- Some machines are helpers (for example an NFS server or a time server) and have no terminal: you use them only
  through the network, as you would at the exam.
- Boot-level labs (interrupting GRUB, resetting the root password) use the **serial console** tab instead. There the
  **forced restart** (*repornire forțată*) button power-cycles the machine so you can catch the boot menu, exactly like pressing reset on
  a physical server.
- The passwords you need (for users you create, or the root password in recovery labs) are always in the task text.
  The platform never shows its own keys or tokens.

## Reset, expiry and deleting

| Action | What it does |
|---|---|
| **Reset** (*Resetează*) | Rolls every machine back to the baseline snapshot taken right after the scenario was prepared: your changes are gone, the lab's starting state (and its faults) is back. Labs whose starting state lives only in memory (a runtime-only firewall rule, a running process) are snapshotted with RAM so Reset restores that too. Mock exams cannot be reset. |
| **Expiry** | Environments are deleted automatically after a time limit (shown in the workspace) so that machines are not left running. Grade before it expires. |
| **Delete** (*Șterge mediul*) | Destroys the machines immediately. Your graded attempts stay in your history. |
| Limits | Each user may run a few environments at once, and the server refuses new ones when its memory is low. Delete environments you no longer need. |

## How grading works

1. **Optional reboot.** When the lab (or exam) is graded with a reboot, the platform restarts every machine and waits
   until it is back and SSH answers. A machine that does not come back (for example because of a broken
   `/etc/fstab`) fails every check on it: exactly what would happen at the exam.
2. **State checks.** Each task has typed checks that read the machine: `id`, `getent`, `stat`, `findmnt`,
   `systemctl is-enabled`, `firewall-cmd --permanent --list-all`, `ls -Z`, `semanage`, file contents... Any correct
   way of reaching the state passes. A check that can only be true at runtime is marked as such; everything else
   must hold after the reboot.
3. **Report.** For every check you see what was expected, what was observed and, when it failed, the most likely
   reason. Hints and the reference solution appear only after you have submitted at least once; mock exams show no
   hints at all and reveal the solution only after grading.

**Quick check** (*Verificare rapidă*, in labs) runs the checks without a reboot so you can see where you stand; it is
not the final grade. **Check with reboot** (*Verifică cu repornire*) is the real grade.

## What "persistence validation" means

A change is *persistent* when it is stored where the system reads it at boot:

| Runtime only (lost at reboot) | Persistent |
|---|---|
| `systemctl start` | `systemctl enable` (and start, for "now") |
| `firewall-cmd --add-port=...` | `--permanent` (then `--reload`), or `--runtime-to-permanent` |
| `mount /dev/x /mnt` | an `/etc/fstab` line (verify with `findmnt --verify` and `mount -a`) or a mount unit |
| `swapon /dev/x` | an `/etc/fstab` swap line |
| `ip addr add` | an `nmcli` connection profile with `autoconnect yes` |
| `hostname NAME` | `hostnamectl set-hostname NAME` |
| `chcon -t TYPE` | `semanage fcontext -a -t TYPE 'PATH(/.*)?'` + `restorecon -Rv PATH` |
| `setsebool NAME on` | `setsebool -P NAME on` |
| `setenforce 1` | `SELINUX=enforcing` in `/etc/selinux/config` |
| `sysctl -w` / tuned runtime | files in `/etc/sysctl.d/`, `tuned-adm profile NAME` |
| a journal in `/run/log/journal` | `Storage=persistent` or an existing `/var/log/journal` |

> [!EXAM]
> Reboot once yourself before you submit, then check every task again. It costs two minutes and catches the
> mistakes that otherwise cost a whole task.

See also the [exam verification checklist](/cheatsheets/exam-checklist) and the
[Why did this fail?](/why) case studies.

## Safety rules the platform enforces

- SELinux must stay **enforcing** and firewalld must stay **running**: tasks that could be "solved" by disabling them
  check that they are still on.
- The machines are isolated on a lab network. Treat them as disposable: break them, reset them, delete them.
