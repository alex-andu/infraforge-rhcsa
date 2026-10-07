# InfraForge RHCSA

RHCSA (EX200, RHEL 10) learning platform: lessons, quizzes, command drills, and labs on real RHEL 10 VMs on Proxmox
VE. Labs are graded on the final machine state, including after a reboot.

Read first: [docs/CURRENT_STATE.md](docs/CURRENT_STATE.md) (status, run/deploy commands, next tasks),
[docs/DECISIONS.md](docs/DECISIONS.md) (settled choices, rejected approaches), and
[docs/CONTENT_STATUS.md](docs/CONTENT_STATUS.md).

## Rules

- **Separate project.** Never read, copy or port anything from `alex-andu/infraforge-vcf`.
- **Language.**
  - UI strings and user-facing server messages are Romanian, with diacritics.
  - Everything in `content/` and `docs/` is English.
  - Alex often writes in Romanian; answer in Romanian.
- **RHEL 10.** Write for RHEL 10, not RHEL 9: keyfile NetworkManager profiles, no module streams, Quadlet rather
  than `podman generate systemd`, Simple Content Access. Don't state a RHEL 10 default you have not confirmed on a
  real system; flag it instead.
- **Copyrighted sources.** Use third-party books, including the uploaded study guide, only as topic checklists.
  Write all lessons, questions, labs and exam tasks in our own words.
- **Never fake it.** Never fake provisioning, terminals or grading.
  - Proxmox and the lab VMs are not reachable from cloud sessions.
  - Alex runs the commands on their infrastructure and pastes the output back.
  - Guide one step at a time and wait for the output.
- **Secrets.**
  - Never ask for, accept or commit secrets. `PVE_TOKEN_SECRET` and `PVE_CONSOLE_PASSWORD` live only in
    `/etc/infraforge-rhcsa.env` on the server; Alex enters them with `read -s`.
  - Never create GitHub repositories or publish anything externally without explicit authorization.
- **Git.**
  - Every change goes on a fresh branch from `main`, then a PR. Alex merges.
  - Content changes keep `npm run content:check` at 0 errors.
  - Code changes pass `npm run typecheck` and `npx vitest run`.
- **Authoring formats.**
  - Labs, exams, lessons and quizzes: [docs/LAB_AUTHORING.md](docs/LAB_AUTHORING.md).
  - Check types: [docs/CHECKS.md](docs/CHECKS.md).
  - Components and faults: [docs/FAULTS.md](docs/FAULTS.md).
  - Content is data; adding a lab must not need source changes unless a new check type is required.
# Context Management

- Do not scan the entire repository by default.
- Start with files directly relevant to the current task.
- Use targeted search before opening large files.
- Treat completed modules as stable unless tests indicate otherwise.
- Do not regenerate existing educational content.
- Do not modify unrelated modules.
- Keep implementation scope narrow.
- Update docs/CURRENT_STATE.md after completing meaningful work.
  # Project State

The authoritative project status is in:
docs/CURRENT_STATE.md

Architecture decisions:
docs/DECISIONS.md

Curriculum/content completion:
docs/CONTENT_STATUS.md

Do not store transient project history in CLAUDE.md.
## Commands

```bash
npm run dev            # API :8080 + Vite :5173
npm run content:check  # validate content and cross-references
npm run typecheck
npx vitest run
npm run build          # content:check + typecheck + vite build
```
