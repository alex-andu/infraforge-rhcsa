# Content status

State on 2026-10-07 (main `82131be`). The counts come from the content loader (`npm run content:check`: 0 errors,
0 warnings). "Verified" means the item ran on a real RHEL 10 VM. Everything else has passed only the schema and
cross-reference checks, `bash -n` rendering and the Proxmox test double.

## RHCSA theory modules (15 chapters, 39 lessons)

All 15 chapters meet the COMPLETE rule. Each lesson has the full section structure (Introduction → Cheat Sheet).
The words/questions column gives each lesson's word count and its number of quiz questions.

| # | Chapter | Lessons (words / quiz questions) | Lab track |
|---|---|---|---|
| 1 | RHEL 10 fundamentals | rhel-overview 2051/6, shell-basics 2635/7, documentation 1725/6 | TOOL-01, DOC-01, FUND-01, FUND-02 |
| 2 | Essential tools | files-and-links 2175/7, redirection-grep 2190/7, text-processing 1882/7, archives 1853/6 | TOOL-01…05 |
| 3 | Users, groups, privileged access | users-groups 2531/8, passwords-sudo 2544/8 | USR-01 ✅ verified, USR-02, USR-03, INT-15 (not run on a VM) |
| 4 | Permissions | permissions ~3837/15 | PERM-01…05, INT-15 |
| 5 | Running systems | processes 2100/7, systemd-services 2301/8, tuning 1707/5, scheduling 1925/7, time-sync 1776/5 | PROC-01, SYS-01…04, TUNE-01, SCHED-01, TIME-01 |
| 6 | Software management | dnf-repositories 1796/6, flatpak 1763/5 | SW-01…05 (SW-03 ✅ verified) |
| 7 | Networking and SSH | networkmanager 2092/8, ssh-keys 2019/8 | NET-01…03, SSH-01 |
| 8 | firewalld | firewalld 1759/7 | FW-01…03 |
| 9 | SELinux | selinux-fundamentals 2249/8, selinux-troubleshooting 2171/7, selinux-policy-modules (Beyond) 1844/4, apache-vhosts (Beyond) | SEL-01…03, SEL-TRB-01 |
| 10 | Partitions, file systems, swap | partitions-filesystems 2241/7, persistent-mounts-swap 1994/7 | STG-01, STG-05, STG-06, TRB-01 |
| 11 | LVM | lvm 2048/8, lvm-snapshots (Beyond) 1683/4 | LVM-01…04 |
| 12 | NFS and autofs | nfs-autofs 1938/7 | NFS-01…03, AUTOFS-01 |
| 13 | Shell scripting | scripting-basics 2271/7, scripting-automation 1928/6 | SCRIPT-01…04 |
| 14 | Logs, boot, troubleshooting | troubleshooting-method 1807/5, logs-journal 1923/6, boot-troubleshooting 2869/8, bootloader 1697/5 | TRB-01…04 (TRB-04 ✅ verified), LOG-01, BOOT-02…04 |
| 15 | Exam preparation | exam-strategy 1828/5 | EXAM-01, EXAM-02, INT-01…14 |

Known content defects:
- The umask arithmetic is wrong in 4 places ([CURRENT_STATE](CURRENT_STATE.md#known-bugs-and-issues)).
- Several RHEL 10 defaults have not been checked on a real VM.

Planned growth is in the gap reports at `/mnt/project-files/infraforge-rhcsa-content/book-gaps/`: one per book
chapter pair, each gap with a priority and the target file. They found:
- **Ch. 1-2 (fundamentals):** gaps in `chattr`/`lsattr`, the chmod `=` operator, sed/awk, virtual consoles and
  aliases.
- **Ch. 3-4 (networking and software):** netmask/broadcast, IPv6 notation, a repository from the ISO, package
  groups and rpm modes.
- **Ch. 5-6 (boot and users):** no high-priority gaps. Missing are journal boot offsets, `shutdown`, /etc/skel,
  sudoers aliases and other login.defs keys.
- **Ch. 7-8 (storage and security):** mount options, fdisk/gdisk, swap files, `xfs_repair`, autofs built-in maps,
  and firewalld zone binding in the lesson.
- **Ch. 9-10 and the sample exams:** no boot or recovery exam task, no `at` exam task, autofs for an ISO, and login
  records.

## Labs

| Kind | Count | Notes |
|---|---|---|
| Guided | 21 | step-by-step |
| Assisted | 28 | hints, no steps (SET-31 is one of them) |
| Independent | 62 | no steps; 39 of them are task sets (SET-01..40 except SET-31) with 20 or more independent tasks each |
| Troubleshooting | 17 | fault injectors plus a diagnosis block |
| Exam tasks | 78 | 6 for each of the 13 categories in `ExamTaskCategory` (`shared/schema.ts`); each one can also run alone as a lab |
| Mock exams | 5 | MOCK-01 beginner, MOCK-02 intermediate, MOCK-03 realistic, MOCK-04 difficult, MOCK-05 random |

The labs are built from 82 scenario components (setup and fault scripts) and graded with 67 check types
([CHECKS](CHECKS.md), [FAULTS](FAULTS.md)).

- **Task sets:** SET-01..40 give 20 or more independent tasks each (809 tasks in total). Groups and mount points are
  per task, so one wrong task does not spoil the others. None has run on a real VM yet.
  Each task also has a collapsible help block (hints and explanation), 1577 hints in total.
- **Verified on a real VM:** USR-01, TRB-04 (console, root password recovery) and SW-03 (local repo).
- **Next to verify:** one guided and one troubleshooting lab per chapter.
- **Never run anywhere real:** every mock exam.
- **Not in the catalog yet:**
  - a one-time `at` job task
  - a lab for a repository built from the installation ISO
- **Unused lab mode:** `command` exists in the schema, but no content uses it.

## Quizzes

- 276 questions over 39 quiz files, one per lesson.
- Types: single, multi, command (regex answers with a literal `example`) and order. Kinds: concept, command,
  output, scenario, order.
- Thinnest quizzes, with 4-5 questions each: tuning, time-sync, flatpak, troubleshooting-method, bootloader,
  exam-strategy and the two Beyond lessons.
- Answers are graded on the server and never sent before an attempt.

## Glossary

- 150 terms: `content/glossary/terms.yaml` plus `permissions-extra.yaml`, `network-extra.yaml` and `software-extra.yaml` (software, logrotate, atd) and `beyond-extra.yaml` (web, kernel modules, Cockpit, containers). The loader reads every `*.yaml` file in that folder.
- Lessons link to terms with `[[term]]`, which shows a hover definition. Unresolved links fail `content:check`.
- **Missing terms:**
  - software terms: package, repository, dependency, gpg key, package group, nvra
  - time terms: chronyd, ntp, time zone, rtc
  - mount option and file attribute

## Commands

- 141 commands in 10 files under `content/commands/`, each with purpose, syntax, options, examples with output,
  verification, mistakes, related commands, an exam note and drills.
- **Missing entries** (from the gap reports):
  - shutdown, fdisk, gdisk
  - chattr, lsattr, alias, diff
  - nmtui, subscription-manager, createrepo_c
  - pvremove, vgremove, vgreduce, resize2fs, xfs_admin, wipefs, partprobe
  - matchpathcon, last

## Interactive components

| Component | Where | Status |
|---|---|---|
| Lesson Markdown extensions | `web/src/components/Markdown.tsx` | Done: callouts (NOTE, TIP, WARNING, EXAM, BEYOND, MISTAKE); `console` blocks that copy only the commands; diagrams (`flow`, `layers`, `annotated`, `diagnose`); `[[term]]` and `[[cmd:x]]` hovers; `::lab[ID]` cards |
| Quiz player | `web/src/components/Quiz.tsx` | Done |
| Command drills | Commands page | Done, graded by regex (not on a VM) |
| Lab workspace | `web/src/pages/Workspace.tsx` | Done: task panel, SSH terminal per VM, serial console, topology, status and events, progressive hints, Reset, Check, Check with reboot, forced restart. Resizable and collapsible panels (PR #8). |
| Grading report | `web/src/components/Report.tsx` | Done: live and persistence sections, observed values |
| Universal search, printable cheat sheets, error library, case studies, reference pages | Library and Reference pages | Done |

## Progress and adaptive learning

All of it is deterministic ([MASTERY](MASTERY.md)) and done:
- Mastery per skill and per objective in six dimensions: theory, commands, guided, independent, troubleshooting and
  exam. Evidence decays with a 45-day half-life, and priors keep scores cautious when there is little evidence.
- Objective readiness and exam readiness. Exam readiness is capped at 60% without a mock exam, and at 80% when the
  last mock exam is older than 30 days.
- Recommendations from deterministic rules, each showing its reason.
- Lesson completion, quiz and drill history, lab attempts (hints, resets, score, persistence) and mock-exam history
  with a skill breakdown.

Not built: spaced-repetition scheduling of quiz questions, and any adaptive choice of the next question. Nobody has
asked for them.
