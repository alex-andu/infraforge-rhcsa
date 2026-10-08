# Authoring labs, lessons and exams

All learning content is data under `content/`. The server validates it at start-up and refuses to start on errors;
`npm run content:check` runs the same validation, and `npm test` additionally renders every lab's scripts and
checks with sample lab facts and syntax-checks them with `bash -n`.

```
content/
  objectives.yaml        EX200 (RHEL 10) objectives, verbatim, with ids such as STOR-05
  skills.yaml            skills the mastery model tracks, each mapped to objectives
  curriculum.yaml        modules, lesson order, planned lessons, practice tracks
  templates.yaml         VM template profiles (CPU, RAM, extra disks, NICs)
  lessons/*.md           lessons (Markdown with front matter)
  quizzes/*.yaml         one quiz per lesson
  commands/*.yaml        command reference and drills
  glossary/*.yaml        terms used by [[term]] links and hover cards
  components/*.yaml      scenario components: setup and fault injectors (see FAULTS.md)
  labs/*.yaml            labs
  exam-tasks/*.yaml      exam-style task catalog (short tasks, no hints)
  exams/*.yaml           mock exams: hand-written, a fixed list of catalog tasks, or a random draw
  cheatsheets/*.md       one cheat sheet per area (front matter lists the Learn chapters it covers)
  errors/*.yaml          error / symptom library: messages, causes with evidence, fix, verify
  cases/*.yaml           "Why did this fail?" case studies
  reference/*.md         quick-reference pages (ports, paths, config files, logs, commands, the lab itself)
```

## Labs

A lab is a YAML file named after its id (`content/labs/LVM-01.yaml`). The schema is `Lab` in
`shared/schema.ts`; this is the shape:

```yaml
id: STG-05                       # MODULE-NN; stable, used in history and analytics
title: Persistent mounts by UUID and label
version: 1                       # bump when tasks or checks change meaning
mode: independent                # guided | assisted | independent | troubleshooting | exam-task | command
level: intermediate              # foundation | intermediate | advanced
minutes: 30
summary: One sentence for the catalog.
story: |                         # optional context shown in the briefing
  …
objectives: [STOR-05, FS-01]     # ids from objectives.yaml
skills: [fstab, filesystems]     # ids from skills.yaml
commands: [blkid, findmnt]       # ids from content/commands
prerequisites: [STG-01]
learning: [What the learner will be able to do, …]
topology:
  nodes:
    - { name: servera, template: rhel10-rhcsa-storage, role: File server }
    - { name: serverb, template: rhel10-rhcsa-base, role: NFS server, terminal: false }
    # ssh: false keeps the terminal but offers only the serial console (boot-recovery labs; needs requires: [console])
requires: []                     # console, repo and/or internet, when the lab cannot work without them
setup:                           # components that build the starting state
  - { node: servera, component: data-partition, with: { disk: "{{servera.disk1}}", size_mib: 1024, mountpoint: /archive } }
faults: []                       # components that break something (troubleshooting labs)
tasks:
  - id: by-uuid
    title: /archive mounts by UUID
    description: |               # the requirement, as the learner reads it
      …
    skills: [fstab]
    steps: []                    # guided labs: explained steps
    hints: []                    # assisted/troubleshooting: up to 6, from concept to near-complete command
    help:                        # optional collapsed help panel (see below); on every task of a lab or on none
      hints: []                  # up to 4, from concept to command family; they must not give the answer away
      explanation: …             # may show the solution and say why it works
    checks:                      # state checks, see CHECKS.md
      - { type: fstab, mountpoint: /archive, by: uuid, fstype: xfs }
diagnosis: …                     # troubleshooting labs: the "Why did this fail?" explanation
grading: { reboot: true, pass_score: 100 }
solution: |                      # shown only after a graded attempt
  …
```

### Help panel

`help` is an optional block on a task. The lab workspace shows it behind a **Arată ajutorul / Ascunde ajutorul**
button (collapsed by default) with two parts: numbered *Indicii* (hints that point at the concept and the command
family but never contain the full answer) and an *Explicație* (which may contain the solution and the reason it
works). It is static: unlike `hints` it is not revealed step by step, not counted as hints used and not shown in
exams. A lab either gives `help` to every task or to none (`content:check` enforces this). The task-set labs
`SET-01..SET-40` use it.

### Modes

| Mode | Learner sees | Mastery dimension |
|---|---|---|
| `guided` | every step with the command, expected output and why | guided |
| `assisted` | the requirement; hints on request, each one more concrete | guided |
| `independent` | the requirement only | independent |
| `troubleshooting` | symptoms and a story; hints on request; afterwards the diagnosis | troubleshooting |
| `exam-task` | one exam-style requirement, no hints | independent |
| `command` | a short task around one command | commands |

### Lab facts

Text, check parameters and component parameters can use facts that exist only once the VMs are running. Unknown
facts are a test failure, so typos are caught before a lab reaches a learner.

| Fact | Value |
|---|---|
| `{{servera.name}}`, `{{servera.hostname}}`, `{{servera.fqdn}}` | `servera`, `servera.<domain>` |
| `{{servera.ip}}` | management address of the node |
| `{{servera.disk1}}` … | extra disks in profile order, e.g. `/dev/sdb` (discovered by serial number) |
| `{{servera.nic1}}`, `{{servera.nic2}}` … | interface names, discovered by MAC; `nic1` is the management interface |
| `{{servera.spare_ip2}}` … | a free address on the lab network reserved for the node's second NIC |
| `{{lab.domain}}`, `{{lab.gateway}}`, `{{lab.dns}}`, `{{lab.prefix}}` | lab network settings |
| `{{lab.repo_url}}`, `{{lab.baseos_url}}`, `{{lab.appstream_url}}` | local repository mirror (labs with `requires: [repo]`) |

### Console-only nodes

A node with `ssh: false` gets no SSH shell, only the Proxmox serial console, and the workspace shows a **forced
restart** button for it (a Proxmox `reset`, the equivalent of the reset button). Use it for labs where logging in is
the problem to solve, such as a root password reset: the learner restarts the node, edits the boot entry in GRUB and
recovers the system without the root shell the platform normally provides. The platform's own SSH access (grading,
setup) is not affected. Such labs must declare `requires: [console]`.

NIC 1 is how the platform reaches the VM. Never ask learners to reconfigure it; use a second NIC
(`rhel10-rhcsa-network` profile) for networking tasks.

### Rules for good labs

- **Grade state, never commands.** Ask for a result the system can show (`findmnt`, `ss`, `semanage port -l`), not
  for a command to be typed. Any correct way to reach the state must pass.
- **Persistence is part of the task.** Use `grading.reboot: true` whenever the requirement says "persistent",
  "at boot" or "after a reboot", and leave `persistent: false` only on checks that are runtime-only by nature.
- **Prove data survived.** Storage labs seed data with the setup components; add a `file_contains` check so that a
  learner who recreates the file system fails.
- **Hints go from concept to command.** First the idea, then the subsystem, then the command family, then a
  near-complete command. Never more than six.
- **SELinux stays enforcing.** Labs whose fix could be "disable SELinux" must check `selinux_mode` enforcing in both
  runtime and configuration.
- **Original scenarios only.** Write against the published objectives. Never reproduce exam questions or content
  from exam dumps.
- **Faults must be real.** Each fault component has a `verify` probe; the platform refuses to start a troubleshooting
  lab whose fault did not take effect.

## Exam-task catalog

`content/exam-tasks/*.yaml` hold short exam-style tasks (`ExamTask` schema in `shared/schema.ts`): one requirement
with exact values, no hints, no steps, state checks graded after a reboot, and a solution shown only after a graded
attempt. Each task has a `category` (users, permissions, files, packages, systemd, networking, selinux, firewall,
storage, lvm, nfs, shell, boot), a `level`, `points` and `minutes`. The catalog page (`/exam-tasks`) lists them by
category.

Every task is used two ways, without extra authoring:

- **Alone.** The loader turns it into an `exam-task` lab with the same id (`labFromTask` in
  `server/content/compose.ts`): servera on `rhel10-rhcsa-base`, plus what `needs` asks for.
- **In mock exams.** Fixed exams list task ids; generated exams draw tasks at random for every attempt.

Because tasks are combined, each one must stand alone:

- `needs` declares the extra disks (highest `disk` index used), the second NIC and the helper node serverb. The
  loader rejects a task that refers to `{{servera.disk2}}`, `{{servera.nic2}}` or serverb without asking for it.
- `uses` lists every shared resource the task changes (`hostname`, `default-target`, `tuned`, `journald`, `chrony`,
  `sshd`, `httpd`, `repos`, `login-defs`, `selinux-mode`, `umask-default`, `autofs-master`, `firewall-default-zone`,
  `kernel-args`, `grub`). Disks and the second NIC are added automatically from the facts the task uses. Two tasks
  that share a resource are never drawn together, and a fixed exam that lists two of them fails validation.
- Names (users, groups, paths, ports, volume groups, mount points) are unique across the whole catalog.
- Setup and faults never change global state that another task relies on (SELinux mode, firewalld, NIC 1, SSH).

## Mock exams

`content/exams/*.yaml` take one of three shapes:

1. **Hand-written** (`MockExam` schema): like a lab, without modes, hints or steps, with `instructions`, `minutes`,
   `pass_score` and per-task `points` and `objectives`.
2. **Fixed list** from the catalog: `compose: { tasks: [XT-USERS-01, ...] }`. The exam's topology, setup, faults,
   instructions and solution are built from the tasks (`examFromTasks`).
3. **Generated**: `compose: { random: { count: 15, max_per_category: 2, levels: [...] } }`. Each start draws a new
   set (`drawTasks`): one task per category first, then the rest, never two tasks with a common resource, never a
   task whose `requires` this server cannot meet. The draw is stored in `generated_exams` (id
   `MOCK-05-<seed>`), so results and history always show the exact tasks the learner had.

Every exam has a `difficulty` (beginner, intermediate, realistic, difficult, generated) that orders the simulator
page. Exams are always graded after a reboot and cannot be reset. Keep tasks independent so that one failure does
not cascade.

## Reference layer

- **Cheat sheets** (`content/cheatsheets/<id>.md`, `CheatSheetMeta`): `modules` names the Learn chapters the sheet
  covers; that is what satisfies the chapter's *Cheat Sheet* criterion. Sections: Do it, Verify, Make it persistent,
  Traps, Where to look. They print cleanly (the page has a print button).
- **Error library** (`content/errors/<area>.yaml`, `ErrorEntry`): the literal `messages` are indexed by the global
  search; `causes` are ordered most frequent first, each with `evidence` probes (`run` + `look_for`, plain text),
  a Markdown `fix`, a `verify` command and the `lesson`/`lab` that practises it. `never` names the tempting wrong fix.
- **Case studies** (`content/cases/<area>.yaml`, `CaseStudy`): story, what was done, what was observed, why, fix,
  verify and a one-line takeaway. `errors` and the error entries' `cases` link the two libraries.
- **Reference pages** (`content/reference/<id>.md`, `ReferenceMeta`): lookup tables grouped as system, commands or
  platform.

All of them use the same Markdown extensions as lessons; `server/content/reference.test.ts` checks that every
diagram block renders.

## The COMPLETE rule

A Learn chapter (curriculum module) is COMPLETE when it has: Theory (no planned lessons), Commands, Visuals (a
diagram block in every lesson's Visualize section), Verify, Common Failures (Common Mistakes and a diagnose block in
Why Did This Fail?), a guided, an independent and a troubleshooting lab (from the module's track or its lessons'
labs), a Quiz (at least 5 questions per lesson), a Cheat Sheet and an EX200 mapping. "Beyond RHCSA" lessons do not
count. `server/content/completeness.ts` computes it; the Learn page shows it per chapter, `content:check` warns and
the test suite fails when a chapter is not COMPLETE.

## Lessons

`content/lessons/<id>.md` starts with front matter (`id`, `title`, `module`, `minutes`, `level`, `summary`,
`objectives`, `skills`, `commands`, `labs`, `terms`, `related`, `sources`) followed by these `##` sections in this
order: Introduction, Objectives, Theory, Visualize, Commands, Annotated Output, Verify, Common Mistakes, Why Did This
Fail?, Exam Focus, Lab, Quiz, Summary, Cheat Sheet. Lessons under 1200 words of prose produce a warning.

Markdown extensions:

| Syntax | Renders as |
|---|---|
| `[[fstab]]`, `[[fstab\|/etc/fstab]]` | glossary link with hover definition |
| `[[cmd:findmnt]]` | link to the command reference |
| `::lab[STG-05]` | lab card |
| `::quiz` | the lesson's quiz |
| `> [!NOTE]`, `TIP`, `WARNING`, `EXAM`, `BEYOND`, `MISTAKE` | callouts (`BEYOND` marks material outside EX200) |
| ```` ```console ```` | terminal transcript; `$`/`#` lines are commands |
| ```` ```flow ```` | step diagram (`title`, `steps: [{title, text}]`) |
| ```` ```layers ```` | layer diagram (`title`, `layers: [{title, text}]`) |
| ```` ```annotated ```` | command output with numbered notes (`command`, `output`, `notes: [{line or match, text}]`) |
| ```` ```diagnose ```` | troubleshooting card (`symptom`, `steps: [{check, run, look_for}]`, `cause`, `fix`) |

Quizzes (`content/quizzes/<lesson>.yaml`) support `single`, `multi` (with `select`), `command` and `order`
questions. Command answers are regular expressions matched against the whole normalised answer; give an `example`
that the patterns accept whenever the first answer uses regex syntax. Question ids are global; use the lesson's
prefix.

## Workflow

```bash
npm run content:check              # schema, cross-references, objective coverage
npx vitest run server/content      # renders every component and check of every lab and exam (and sample draws)
npm run dev                        # read the lesson, start the lab against your Proxmox
```

Test every new lab end to end on real VMs: solve it the intended way, solve it another valid way, submit it
without doing anything, and submit it after breaking persistence (for example a runtime-only change). Each of the
four must grade the way a human examiner would.
