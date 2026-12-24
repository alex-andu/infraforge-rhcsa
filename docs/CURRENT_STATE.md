# Current state

Snapshot for a fresh working session. Last updated 2026-12-24 (main as of PR #14, plus depth batch 1, LVM, pending review).
Content numbers come from `npm run content:check`; test numbers from `npx vitest run`.

## Completed

- **Content depth batch 4 (SELinux and web, PR pending):** `matchpathcon` page; `setenforce`, `chcon`, `setsebool` with output; AVC field-by-field and message-to-fix tables in `selinux-troubleshooting`; quiz st-08..st-10; lab SEL-04 and component `httpd-api-proxy`. SEL-04 has not run on a real VM (see `docs/VM_VERIFICATION_PENDING.md`).
- **Depth batch 3 (users, sudo, permissions):** new pages for `groupmod`, `groupdel`, `last`; examples with output for `chage`, `chmod`, `setfacl`, `chattr`, `umask`; sudoers-line and permission-denied sections in the lessons; 6 quiz questions; troubleshooting lab INT-15 (not run on a VM, see `docs/VM_VERIFICATION_PENDING.md`).
- **Depth batch 1: LVM** (pending review). All LVM command pages rewritten (what the name stands for, arguments, options,
  output explained column by column, two or more drills each), new `lvreduce` page, `lvm` lesson with command-name logic, a
  worked example and a message-to-layer table, quiz lv-09..11, exam-style lab LVM-05. LVM-05 has never run on a real VM.
  The plan for the next batches is `/mnt/project-files/infraforge-rhcsa-content/plan-aprofundare-v2.md`; the level of
  detail to follow is `standard-detaliu.md` in the same folder.
- **40 task-set labs SET-01..SET-40** (PR #13): each has 20 or more
  independent tasks (SET-40 has 24), mostly mode `independent` (SET-31 is `assisted` with three hints per task), all
  graded with the existing check types and again after a reboot. Topics:
  - accounts, passwords, sudo, permissions, ACLs, files and links, text tools, grep, archives, shell environment,
    four scripting sets (SET-01..14)
  - systemd, boot, processes, tuning and time, logs, scheduling, SSH, rsync (SET-15..22)
  - packages and repositories (SET-23, 24), partitions, file systems, fstab, swap, LVM create and resize, mixed
    storage (SET-25..31)
  - NFS, autofs, NetworkManager, host names, firewalld (SET-32..36), SELinux contexts and ports/booleans (SET-37, 38),
    Apache (SET-39) and a 24-task marathon across all domains (SET-40)

  Nine new components in `content/components/sets.yaml` ([FAULTS](FAULTS.md)). Never run on a real VM: the items to
  confirm are collected in [VM_VERIFICATION_PENDING](VM_VERIFICATION_PENDING.md) under "Task sets".
- **Help panel for task sets.** Every task of SET-01..40 (809) carries a static `help:` block (1-3 hints that do not
  give the answer, plus an explanation that does). The lab page shows it behind a button, collapsed by default
  ("Arată ajutorul" / "Ascunde ajutorul"). It is separate from the progressive hints: opening it is not counted in
  `hints_used`, so mastery evidence is unchanged (counting it is an open choice). Not shown in mock exams. Schema
  `TaskHelp` in `shared/schema.ts`, authoring notes in [LAB_AUTHORING](LAB_AUTHORING.md), loader rule: all tasks of a
  lab have help or none. Tests: `server/views.test.ts`, fact resolution in `server/content/scenarios.test.ts`.
- **Umask explanations** fixed (PR #10, merged): the six places that
  subtracted digits now describe the mask as clearing bits, and quiz question pm-09 (umask 0033) covers an odd digit.
- **V1 platform** (PR #1): Fastify server, SQLite, auth, content loader with zod validation, Proxmox client, IPAM,
  lab orchestrator (clone → cloud-init → prepare → snapshot → grade → reset → destroy), grader with live and
  post-reboot passes, browser SSH terminal, mastery/readiness/recommendations, Romanian UI.
- **Content stages 1-4** (PRs #2-#5). Every one of the 15 chapters meets the COMPLETE rule. Totals:
  - 39 lessons, 6 of them Beyond RHCSA (about 59k words)
  - 279 quiz questions, 142 commands with drills and 150 glossary terms
  - 129 labs (89 plus the 40 task sets) and 78 exam tasks
  - 5 mock exams (MOCK-05 is generated for each attempt)
  - 14 cheat sheets, 63 error entries, 27 case studies and 10 reference pages

  See [CONTENT_STATUS](CONTENT_STATUS.md).
- **Depth batch 8 (software)**: dnf-repositories gained NVRA, a worked `dnf history` example, `rpm -V` reading and a message-layer-command table; five terms (package, repository, dependency, gpg-key, nvra); rpm/dnf cards got outputs; new practice lab SW-07 (Flatpak); 6 quiz questions. SW-07 not run on a real VM (see VM_VERIFICATION_PENDING).
- **TRB-04 and SW-03 verified on real RHEL 10 VMs** (2026-10-07, run by Alex). Both work as expected; no lab
  content changed. TRB-04 covers console-only root password recovery, SW-03 the local repository served from CT 106.
  Alex reported the result; no raw output is stored in the repo.
- **Real Proxmox integration** (2026-10-07), verified end to end with Alex. The platform runs in CT 106 on
  prox-host-00 and clones RHEL 10.2 template 8000 on prox-host-01. Lab USR-01 ran the full cycle: clone, terminal,
  check with reboot, destroy. Every row in Settings → Infrastructura de laborator is green.
- **Local package repository**: the RHEL 10.2 DVD BaseOS/AppStream is served from CT 106 at
  `http://10.10.20.99:8082` (`lab.repo_base_url`), so clones need no Red Hat registration.
- **Serial console** (Proxmox termproxy) through the console-only user `infraforge-console@pve`.
- **Fixes**:
  - PR #6: the capacity check uses `MemAvailable`, not `MemFree`.
  - PR #7: power reset no longer sends a `timeout` parameter.
- **UI**: the sidebar, the lab workspace task panel and the status/events panel can be resized and collapsed;
  their state is kept in localStorage (PR #8).

- **Content expansion, batch 1** (permissions, ACLs, file attributes): `permissions` lesson, commands `setfacl`,
  `getfacl`, `chattr`, `lsattr`, six quiz questions, three glossary terms, lab PERM-05 and the fault component
  `acl-mask-narrowed`. Not yet run on a real VM (see the verification list in the PR). The plan for the next
  batches is in `/mnt/project-files/infraforge-rhcsa-content/plan-extindere-workbooks.md`.

- **Content expansion, batch 2** (boot and targets): new exam-task category `boot` (XT-BOOT-01…06, solvable over SSH),
  console lab BOOT-03 (targets, rescue and emergency mode), command `shutdown`, three quiz questions and a "which
  stop point for which failure" table in `boot-troubleshooting`. Components `exam-boot-arg-added`,
  `exam-scheduled-reboot` and `root-password-lab`. Never run on a real VM.

- **Depth batch 7 (systemctl, boot, logs)**: `systemctl` card by subcommand families, unit-state tables in the systemd lesson, `dracut` card, richer `journalctl` card and a log-location map in the logs lesson; new labs BOOT-05 (exam-style root recovery with constraints) and INT-16 (exam-style service failure with layered causes, new component `gateway-service-broken`). Neither lab has run on a real VM (see docs/VM_VERIFICATION_PENDING.md).
- **Depth batch 10 (NFS and combined scenarios, last batch)**: `automount` card and a richer `showmount` card, map-line anatomy, direct versus indirect table, annotated `automount -m` output and a message-to-layer table in the NFS/autofs lesson, three new quiz questions; new labs AUTOFS-02 (assisted, direct and indirect maps), INT-17 (exam-style: LVM + Quadlet container + firewall, beyond RHCSA) and INT-18 (exam-style: broken repo, key, exclusion, service). None has run on a real VM (see docs/VM_VERIFICATION_PENDING.md).
- **Content expansion, batch 3**: troubleshooting labs BOOT-04 (pre-flight check before a scheduled reboot: default
  target, leftover kernel argument, mandatory mount of an optional disk) and SYS-04 (masked dependency, double
  `ExecStart=` in a drop-in, ordering vs requirement), with the component `shop-stack`. Never run on a real VM.

- **Content expansion, batch 4**: integrated lab families with a Guided, Assisted and Exam-style step each. Storage:
  INT-06, INT-07, INT-08 (partitions, swap partition and file, LVM, mount options, a disk with an old file system,
  `wipefs`). Users and permissions: INT-09, INT-10, INT-11 (accounts, `login.defs` defaults, chage, sticky and setgid
  folders, default ACLs, sudo drop-ins, offboarding). New component `old-filesystem`, command `wipefs`. Never run on a
  real VM.

- **Content expansion, batch 5**: network services family INT-12 (httpd on a new port through SELinux and firewall,
  guided), INT-13 (second SSH port and sshd hardening, assisted) and INT-14 (second interface that never becomes the
  default route, a zone-bound port, exam style); sshd hardening keywords in `ssh-keys`; netmask, prefix and broadcast
  arithmetic, IPv6 notation, `ipv4.never-default` and `connection.zone` in `networkmanager`; command `nmtui`; six
  quiz questions and two glossary terms. Never run on a real VM.

## Partially completed

- **Real-VM verification of content.** Only USR-01, TRB-04 and SW-03 have run on real RHEL 10. The other 63 labs, the 40 task-set labs, the 72 exam tasks and
  the mock exams have been tested only with these:
  - unit tests
  - `bash -n` rendering of every lab script and check
  - a Proxmox test double (`server/testing/fake-pve.ts`)

  Next to try: one guided and one troubleshooting lab per chapter (see Next tasks, item 2).
- **Content expansion from the RHEL 9 study guide Alex uploaded** (2026-10-07). The gap analysis is done; nothing
  is written yet.
  - Reports: `/mnt/project-files/infraforge-rhcsa-content/book-gaps/gaps-ch*.md` (a shared project folder, not in
    the repo).
  - Writer rules: `book-gaps/writer-brief.md`. The book is copyrighted: use it as a topic checklist only and never
    copy its text, exercises or exam tasks.

## Not started

- An exam-task category for boot and recovery (RUN-01/02/03, DEPLOY-06). Nothing yet: no task, no `at`-job task, and
  no `at_job` check type.
- Command drills graded on a real sandbox VM. Drills are graded by regex today (see Decisions).

## Known bugs and issues

- **RHEL 10 claims to check on a real VM.** Nobody has checked these:
  - the password hash prefix: `passwords-sudo.md` says `$6$`; RHEL 10 may default to yescrypt `$y$`
  - which of `last`, `lastlog` and `lastlog2` ship
  - cronie's behaviour when neither `cron.allow` nor `cron.deny` exists
  - root's default aliases
  - whether nano is installed by default
  - whether `ping6` still exists
- **Network (not code).** The FortiGate DHCP on VLAN 20 hands out DNS 10.10.20.10, which is wrong. Labs are
  unaffected because they use static cloud-init addresses with DNS 10.10.10.200. Lab VMs on VLAN 20 can reach the
  LAN and the internet; Alex accepted this.
- **Outdated docs.**
  - `docs/IMPLEMENTATION_PLAN.md` still says command challenges are graded on a sandbox VM.
  - `/mnt/project-files/infraforge-rhcsa-content/plan-continut.md` shows the 2026-10-04 gap table, which stages 1-4
    have since closed.

## Important technical constraints

- **Proxmox is unreachable from cloud sessions.** Anything that touches Proxmox or a lab VM is run by Alex, who
  pastes the output back. Never fake provisioning, terminals or grading.
- **Secrets stay in `/etc/infraforge-rhcsa.env` on CT 106** (mode 0600). This covers `PVE_TOKEN_SECRET` and
  `PVE_CONSOLE_PASSWORD`. Never ask for them in chat and never put them in the repo.
- **prox-host-01 is not clustered with prox-host-00.** Users, ACLs and the CA are separate on each host, and
  `ca_file` must be host-01's CA (`/etc/infraforge/pve-ca.pem` on the CT).
- **Lab network**: vmbr0 with VLAN tag 20 on prox-host-01.
  - Gateway 10.10.20.1, DNS 10.10.10.200.
  - Lab address pool 10.10.20.70-90; it is excluded from the FortiGate DHCP.
  - VMIDs 9000-9199 in pool `infraforge-labs`, linked clones on `local-lvm`.
- **Template 8000 `rhel10-rhcsa`**: RHEL 10.2, sealed, with a serial GRUB console and cloud-init on ide2. All three
  template profiles map to it.
- **prox-host-01 has 32 GB RAM**; `lab.max_instances` is 3.
- **Proxmox does not accept API tokens on the console websocket.** The console therefore uses a password-based user
  (`infraforge-console@pve`, role InfraForgeConsole: VM.Console and VM.Audit on `/pool/infraforge-labs`).

## Run and deploy commands

Development, in any checkout:

```bash
npm ci
npm run dev             # API :8080 with reload, Vite :5173
npm run content:check   # must report 0 errors
npm run typecheck
npx vitest run          # 687 passed, 9 skipped
IFR_IT=1 npm test       # + lab lifecycle against a local sshd (start it first: mkdir -p /run/sshd; /usr/sbin/sshd)
npm run build           # content:check + typecheck + vite build
```

The production deploy runs on CT 106: app in `/opt/infraforge-rhcsa`, port 8081, config
`/opt/infraforge-rhcsa/infraforge.config.yaml`, unit `deploy/infraforge-rhcsa.service`. After a merge to main:

```bash
cd /opt/infraforge-rhcsa && git pull && npm ci && npm run build \
  && chown -R infraforge: /opt/infraforge-rhcsa && systemctl restart infraforge-rhcsa
journalctl -u infraforge-rhcsa -f
```

The package repository on the CT is `systemctl status rhel10-repo` (python3 http.server serving `/srv/rhel10` on
port 8082).

## Next tasks, in priority order

1. ~~With Alex, run TRB-04 and SW-03 on real VMs.~~ Done 2026-10-07, both pass.
2. With Alex, smoke-test one lab per chapter on real VMs (guided, then troubleshooting), recording each result.
3. Run MOCK-01 end to end on real VMs, including the reboot grading pass.
4. Check the RHEL 10 claims listed under Known bugs on a lab VM, then correct the lessons.
5. Write the high-priority book gaps, in your own words (see `book-gaps/`):
   - netmask, prefix and broadcast basics
   - IPv6 notation rules
   - a local repository from the ISO, plus a new lab SW-06
   - `chattr`/`lsattr`
   - the chmod `=` operator
   - restrictive mount options
   - `fdisk`/`gdisk`
6. Add an exam-task category for boot and recovery, put root password recovery first in MOCK-03 and MOCK-04, and
   let MOCK-05 draw from the new category. The category needs `boot` added to `ExamTaskCategory` in
   `shared/schema.ts`.
7. Add an `at`-job exam task with an `at_job` check type, unit tests and an entry in `docs/CHECKS.md`.
8. Write the medium-priority book gaps chapter by chapter, and grow the thinnest quizzes (tuning, time-sync,
   flatpak, troubleshooting-method, bootloader, exam-strategy: 5 questions each).

### Content expansion, batch 6 (software)

SW-06 (own repository from a directory of RPMs with createrepo_c, `file://` baseurl, `rpm -V`, package groups); lesson
dnf-repositories gained sections on groups, repositories from a directory or DVD, and `rpm -V`; new command
`createrepo-c`, quiz dn-07/08, glossary `package-group` and `repodata`. Needs real-VM verification: see the lab solution.

### Content expansion, batch 7 (scheduling, logs, transfer)

SCHED-02 (at jobs per user, atrm, at.allow, atd enabled), LOG-02 (logrotate drop-in with dry run and forced rotation,
journald `SystemMaxUse` drop-in), TOOL-06 (rsync -a, trailing slash, -n, --delete). New component `queued-at-job`;
commands `at`, `logrotate`, `rsync`; lesson sections in scheduling, logs-journal and archives; quiz sc-09/10, lj-07/08,
ar-07; glossary `logrotate`, `atd`. No new check type was needed (`command` checks use `atq`). Needs real-VM verification:
see the lab solutions.

### Content expansion, batch 8 (storage and users extras)

STG-07 (grow a mounted ext4 partition with parted resizepart + resize2fs, relabel, `noexec,nosuid` in fstab); command
`resize2fs` (with tune2fs/xfs_admin); lesson sections on growing partitions, mount options, /etc/skel and who/last;
quiz pf-08/09, ug-09. Needs real-VM verification: see the STG-07 solution.

### Depth plan, batch 2 (partitions and mounts)

Command sheets `fdisk`, `gdisk`, `partprobe`, `xfs_repair`, `tune2fs` (real output from loop devices on Ubuntu, not RHEL);
lesson sections in partitions-filesystems (tool table, partprobe, worked example) and persistent-mounts-swap (fstab line
field by field, mount options table, worked example, message-to-layer table); glossary `mount-option`; quiz pf-10/11,
pms-08..10; lab STG-08 (two independent fstab faults, new fault `fstab-label-mismatch`). The plan's "partition not seen by
the kernel" fault was not built: it cannot be faked reliably. Needs real-VM verification: see
`docs/VM_VERIFICATION_PENDING.md`.

### Content expansion, batch 9 (Beyond RHCSA)

Four lessons flagged `beyond: true` (outside the COMPLETE rule): `apache-vhosts` (lab WEB-01), `kernel-modules` (KMOD-01),
`cockpit` (COCKPIT-01) and `containers-podman` (POD-01, Quadlet, UBI 10 httpd image, `requires: [internet]`). Each has a
quiz of five questions, glossary terms in `beyond-extra.yaml`, and a skill in the new BEYOND skill group. Commands
`apachectl`, `modprobe` (with lsmod/modinfo) and `podman` carry `beyond: true`. None of it is in a mock exam or exam-task
catalog. Never run on a real VM; each lab solution lists what to verify.

### Depth batch 6 (processes, services, scheduling, time)

Commands `top`, `pgrep`, `jobs` (jobs, bg, fg, nohup) and `timedatectl` rewritten to the LVM standard (the thinner
copies in `commands/admin.yaml` were removed); `chronyc` gained `-n`, `makestep`, an unreachable-source example and the
column table. Lessons: `processes` (column and state tables, worked example, message table, jobs example),
`time-sync` (`chronyc sources` columns, symptom table), `scheduling` (one access-control rule, cron/timer
translation table). New labs PROC-02 (guided) and TIME-02 (troubleshooting, fault `chrony-misconfigured`); glossary
`services-extra.yaml`; 6 new quiz questions. Item 12 (systemctl subcommand families, unit states) is not done in this batch; `systemd-services` is
left as it is. Nothing here has run on a real RHEL 10 VM; see `VM_VERIFICATION_PENDING.md`.
### Depth batch 5 (networking, SSH, firewall)

`nmcli` card extended (routes, `never-default`, object structure), new `dig` card, `ssh` card with `~/.ssh/config`. Lessons
`networkmanager` (static route word by word, diagnosis by layers), `ssh-keys` (refused-key table, StrictModes, client
config) and `firewalld` (source-bound zone example, rich rules word by word). New lab SSH-02 (fault component
`ssh-key-refused`: three independent causes); FW-03 gains a third task (a second wrong-zone port, no stray rules). Six new
quiz questions. Not run on a real VM; items are in `docs/VM_VERIFICATION_PENDING.md` (Batch 5).

### Depth batch 9 (fundamentals, text processing, scripting)

Command cards `find`, `grep`, `sed`, `awk`, `sort`, `uniq`, `tr` now have argument and regex-piece options and
examples with outputs taken from real runs on a sample log (GNU tools on Ubuntu, not RHEL). Lesson `text-processing`
gained "grep, sed and awk: three tools, three jobs", "Regular expressions piece by piece" and a worked example;
`scripting-automation` gained a script built step by step with `getopts`, exit codes and a concrete `set -e` case
(the script was run in bash and the exit codes are real). New guided lab TOOL-07 (incident log analysis); quiz
tp-08..10 and sa-07/08. Needs real-VM verification: see TOOL-07 in VM_VERIFICATION_PENDING.md.
