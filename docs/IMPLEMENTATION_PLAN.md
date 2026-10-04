# InfraForge RHCSA — Implementation Plan

Status: V1 build plan, written 2026-10-04. Greenfield project (no code is reused from other InfraForge products).

## 1. Audit result

There is no existing RHCSA codebase: `alex-andu/infraforge-rhcsa` was created empty for this product. Everything below
is new. The plan therefore starts from the hardest constraint — real RHEL 10 VMs graded by state — and builds the
learning layer around it.

Official target verified on redhat.com (EX200 page, 2026-10-04): the exam is based on **RHEL 10**, has no internet
access, no documentation other than what is on the system, and "configurations must persist after reboot without
intervention". The RHEL 10 objective list is stored verbatim in `content/objectives.yaml`.

Objectives on the RHEL 10 list that the original build brief did not name, and that the curriculum therefore adds:
`at`/`cron`/systemd timers, tuning profiles (`tuned`), interrupting the boot process, process scheduling (nice),
preserving journals, time service clients (chrony), bootloader changes, IPv6 addressing, VFAT file systems.
Container management is **not** on the RHEL 10 list and is not taught as exam material.

## 2. Architecture

```
Browser (React SPA, xterm.js)
   │  HTTPS (session cookie)            WebSocket (terminal)
   ▼                                        ▼
InfraForge server (Node 22, Fastify) ── Terminal gateway ── SSH ──► lab VM
   │  content loader (YAML/Markdown, zod-validated at start)
   │  SQLite (node:sqlite): users, progress, lab instances, attempts, checks, jobs
   │  Lab Orchestrator (async jobs, persisted state machine)
   │     ├─ Proxmox client (REST, API token, least privilege)  ──► Proxmox VE
   │     ├─ IPAM (static addresses from a configured lab pool, injected via cloud-init)
   │     ├─ Executor (SSH as the lab admin user; QEMU guest agent as fallback)
   │     ├─ Scenario components (declarative setup + fault injectors, rendered to shell)
   │     └─ Grader (typed state checks, reboot/persistence pass, human-readable report)
   └─ Learning engine (pure functions): skill mastery, objective readiness, exam readiness, recommendations
```

Decisions:

| Decision | Choice | Why |
|---|---|---|
| Runtime | Node 22 + TypeScript end to end | One language for engine, grader, UI; `ssh2` and WebSockets are mature in Node. |
| HTTP | Fastify 5 | Schema-friendly, fast, first-class WebSocket plugin. |
| Storage | SQLite via `node:sqlite` | Single file, no native build, trivial backup. Progress lives on the server, not in the browser. |
| Content | YAML + Markdown in `content/`, validated with zod at boot and in CI | Labs, faults, quizzes, objectives are data. Adding a lab never touches source code. |
| Answers | Never sent before an attempt | Quiz grading and lab solutions/hints are served by the API with server-side gating. |
| Lab VM access | cloud-init user `infraforge` with the platform's public key, `sudo` | The platform key never reaches the browser; the learner terminal opens `sudo -i` so the learner works as root like in the exam. |
| Addressing | Static IPs from a configured pool, set through cloud-init `ipconfig0` | Deterministic, no DHCP dependency, works for multi-node labs, nothing hardcoded. |
| Network labs | Management NIC stays platform-owned; learner configures the extra NIC(s) | The terminal and grader survive a learner breaking their own network config. Guest-agent exec is the fallback channel. |
| Reset | Proxmox snapshot `ifr-baseline` taken after scenario preparation; rollback + boot. Fallback: destroy and recreate | Snapshot is fast and exact; recreate covers storages without snapshot support. |
| Clones | Linked clones by default (`full=0`), full clone configurable | Space-efficient; templates must live on a storage that supports linked clones. |
| Packages in labs | A local repository mirror on the lab network (`lab.repoBaseUrl`) | Clones are never registered with Red Hat; mirrors the exam, which also gives local repo URLs. |
| Console | Optional Proxmox serial console (termproxy) using a dedicated console-only PVE user | Needed for emergency-mode and boot labs. Proxmox does not accept API tokens on the console websocket (bug 6079), so this uses a ticket from a separate low-privilege account; disabled unless configured. |
| Recommendations | Deterministic rules with a stated reason | Transparent; no pretend AI. |

## 3. Data model (SQLite)

`users`, `sessions`, `lesson_progress`, `quiz_attempts`, `quiz_answers`, `lab_instances` (one per provisioned
environment, with `state`, `stage`, VM ids, IPs, expiry), `lab_nodes` (VMID/IP per node), `lab_attempts` (start,
finish, duration, hints, resets, score, pass, persistence result), `lab_checks` (per check result, phase
`live`/`reboot`), `lab_events` (observability log per instance), `jobs` (async operations), `mock_exam_attempts`,
`task_marks` (mock exam task status), `settings`.

Content types (files, not tables): Course, Module, Lesson, ExamObjective, Skill, Command, LabDefinition,
TroubleshootingScenario (lab with `mode: troubleshooting` + diagnosis), Quiz, MockExam, GlossaryTerm,
ScenarioComponent, TemplateProfile.

## 4. Lab engine

Lifecycle states: `pending → provisioning → preparing → ready → running → grading → passed|failed`, plus
`resetting`, `destroying`, `destroyed`, `error`. Every transition is persisted and logged with instance id and VMIDs.

createLab (validate capacity → allocate VMIDs/IPs → linked clone per node → add disks/NICs → cloud-init → tags)
→ startLab → wait ready (Proxmox status, TCP 22, SSH, `cloud-init status --wait`) → prepareLab (hostname, /etc/hosts,
scenario components, faults) → snapshot → ready. gradeLab (live checks → optional reboot → wait for new boot id →
persistence checks) → record attempt. resetLab (rollback snapshot or recreate). destroyLab (stop + delete with purge).
A reaper destroys expired instances and lists orphan VMs (tagged `infraforge` but unknown to the database).

## 5. Grading

Typed check primitives (users, groups, password aging, sudo, files, modes, ownership, services, targets, packages,
repos, firewalld, SELinux mode/context/fcontext/port/boolean, partitions, filesystems, labels, mounts, fstab, swap,
LVM PV/VG/LV, NetworkManager profiles, addresses, routes, DNS, hostname, SSH key login, HTTP reachability, cron,
timers, tuned, chrony, journal persistence, autofs, file content, command output). Each check renders a read-only
shell probe, runs it as root on the target node, and evaluates the output in TypeScript (unit-tested). Results are
grouped and shown as ✓/✗ with the observed value. Reboot validation re-runs checks marked persistent after a real
reboot and reports a separate **Persistence Check** section.

## 6. Learning layer

Curriculum (15 modules), lessons in the 13-part structure (Introduction → Cheat sheet), quizzes graded server-side,
Command Mastery (command reference + progressive challenges graded on a real sandbox VM), Skill tree with six
dimensions (theory, commands, guided labs, independent labs, troubleshooting, exam), objective tracker, exam readiness
(weighted, capped until a mock exam exists, decays with age), deterministic recommendations, universal search, glossary
with hover definitions, Beyond RHCSA marking.

## 7. Delivery order (vertical slice first)

1. Content schemas + EX200 objectives + skills + curriculum skeleton; server boot, auth, SQLite.
2. Proxmox client, IPAM, executor, orchestrator, grader, reboot pass, terminal gateway — with unit tests and a
   Proxmox API contract test double for lifecycle tests. Clear "not configured" state when Proxmox is absent.
3. UI shell, dashboard, Learn, lesson renderer, lab workspace (task panel, terminal, topology, status, Hint/Reset/Check).
4. First proof labs (USR-01, PERM-01, SYS-01, NET-01, SSH-01, FW-01, SEL-01, SEL-TRB-01, STG-01, STG-05, LVM-01, LVM-02,
   NFS-01, AUTOFS-01, TRB-01) + lessons for those areas.
5. Skills, objectives tracker, readiness, recommendations, Command Mastery, mock exam framework.
6. Documentation: install, Proxmox integration, RHEL 10 template preparation, lab authoring, checks, faults, backup,
   security.
7. Verification on Alex's Proxmox with real RHEL 10 templates (needs the environment; see README "What is needed").
