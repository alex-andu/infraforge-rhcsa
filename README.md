# InfraForge RHCSA

Hands-on preparation platform for the **Red Hat Certified System Administrator (EX200)** exam on
**Red Hat Enterprise Linux 10**. Learners read deep lessons, drill commands, and practise on real RHEL 10 virtual
machines that InfraForge creates on Proxmox VE. Labs are graded on the final **state** of the machines, after a
reboot where the task demands persistence, never on the commands typed.

## What is in V1

| Area | Contents |
|---|---|
| Curriculum | 15 modules mapped to the official RHEL 10 EX200 objectives; 35 full lessons (2 of them Beyond RHCSA) (theory, diagrams, annotated output, verification, common mistakes, "Why did this fail?", exam focus, cheat sheet) |
| Practice | 230 quiz questions, 126 commands with examples and drills, 131 glossary terms with hover definitions |
| Labs | 66 labs on real VMs: every chapter has a guided, an independent and a troubleshooting lab (plus assisted ones), and the exam-preparation chapter has a guided exam walk-through, five integrated assignments and a lost-on-reboot troubleshooting lab |
| Exam tasks | 72 short exam-style tasks without hints in 12 areas (users, permissions, files, packages, systemd, networking, SELinux, firewall, storage, LVM, NFS, shell), each practised alone on a real VM |
| Mock exams | Practice exams 1-4 from beginner to difficult (12-17 tasks, one or two VMs, 120-180 minutes) and Practice exam 5, a new random draw from the task catalog for every attempt; all timed, without hints, graded after a reboot with a skill breakdown |
| Reference | 14 printable cheat sheets (one per chapter, plus an exam verification checklist), a searchable error and symptom library (63 entries with causes, evidence, fix and verification), 27 "Why did this fail?" case studies and 10 quick-reference pages, including how the lab environment and grading work |
| COMPLETE rule | every Learn chapter shows whether it has theory, commands, visuals, verification, common failures, guided, independent and troubleshooting labs, a quiz, a cheat sheet and EX200 mapping; all 15 chapters are COMPLETE |
| Grading | 67 state check types (users, permissions, services, SELinux, firewalld, networking, storage, LVM, NFS, autofs, scripts…) with live and post-reboot passes |
| Analytics | six-dimension skill mastery, objective readiness, capped exam readiness, deterministic recommendations ([MASTERY](docs/MASTERY.md)) |
| Workspace | tasks, browser terminal per VM (and optional serial console), topology and status, progressive hints, Reset, Check, Check with reboot |

Content that goes beyond EX200 is marked **Beyond RHCSA**. The curriculum is written against Red Hat's published
objectives and does not use exam dumps.

## Quick start

```bash
npm ci
npm run build
cp infraforge.config.example.yaml infraforge.config.yaml   # Proxmox endpoint, pool, template VMIDs, lab network
export PVE_TOKEN_SECRET='…'                                # never in a file in this repository
npm start                                                  # http://localhost:8080
```

Lessons, quizzes, drills and the glossary work immediately. Labs and mock exams need Proxmox VE and a prepared
RHEL 10 template; until both are configured, the app says exactly what is missing instead of starting anything.

## Documentation

| Guide | For |
|---|---|
| [INSTALL](docs/INSTALL.md) | running the server (source, systemd, Docker/Podman, HTTPS) |
| [PROXMOX](docs/PROXMOX.md) | pool, least-privilege API token, lab network, console user |
| [RHEL_TEMPLATE](docs/RHEL_TEMPLATE.md) | building the RHEL 10 template, subscription rules, repository mirror |
| [LAB_AUTHORING](docs/LAB_AUTHORING.md) | writing labs, exams, lessons and quizzes |
| [CHECKS](docs/CHECKS.md) | grading model and every check type |
| [FAULTS](docs/FAULTS.md) | setup components and fault injectors |
| [MASTERY](docs/MASTERY.md) | how mastery, readiness and recommendations are computed |
| [SECURITY](docs/SECURITY.md) | secrets, isolation, least privilege |
| [BACKUP](docs/BACKUP.md) | backup, restore and upgrades |

The same guides are readable inside the app under **Documentație și configurare**.

## Language

The interface (menus, buttons, status and error messages) is in Romanian. Technical content stays in English:
lessons, quizzes, commands, labs, exams, check labels, objective text and these docs, so terminology matches RHEL
man pages and the EX200 objectives.

## Development

```bash
npm run dev               # API on :8080 with reload, Vite on :5173
npm run content:check     # validate all content and cross-references
npm test                  # unit tests + rendering of every lab's scripts and checks (bash -n)
IFR_IT=1 npm test         # also the lab lifecycle against a local sshd and a Proxmox test double
```

Stack: Node 22, TypeScript, Fastify, SQLite (`node:sqlite`), ssh2, React 19, xterm.js, Vite, Vitest.
