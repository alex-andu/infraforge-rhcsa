# Decisions

Settled choices. Do not reopen them without a new reason from Alex. The original V1 decision table, with its
reasoning, is in [IMPLEMENTATION_PLAN](IMPLEMENTATION_PLAN.md) §2.

## Product and scope

| Decision | Detail |
|---|---|
| Standalone product | Built from scratch. Take **nothing** from `alex-andu/infraforge-vcf`: no code, patterns, content or design. Alex said: "nu lua nimic din infraforge-vcf". |
| Exam target | RHEL 10 EX200. The objective list in `content/objectives.yaml` is copied verbatim from redhat.com. Ids are stable; never reuse a retired id. |
| Containers | Not on the RHEL 10 objective list, so not taught as exam material. Alex asked for them (2026-10-07), so they exist only as Beyond RHCSA content: lesson `containers-podman`, lab POD-01 (`requires: [internet]`), never in a mock exam. |
| Beyond material | Marked `beyond: true`. It is left out of the COMPLETE rule and of exam readiness. |
| Language | Romanian UI: menus, buttons, server status and error messages, with diacritics. Lessons, quizzes, commands, labs, exams, check labels, objectives, glossary and `docs/` stay in English, so terminology matches man pages and EX200. |
| COMPLETE chapter | Needs theory, commands, visuals, verification, common failures, a guided lab, an independent lab, a troubleshooting lab, a quiz, a cheat sheet and EX200 mapping. Computed in `server/content/completeness.ts`; a test fails if any chapter is incomplete. |
| Delivery | One PR per stage or fix, on a fresh branch from main. Alex merges. Never create GitHub repos or publish anything externally without explicit authorization. |
| Third-party books | The RHEL 9 study guide Alex uploaded is copyrighted. Use it only to check topic coverage, and write every lesson, question, lab and exam task in our own words. |
| Guidance style | When Alex runs commands on their infrastructure, guide one step at a time and wait for their output. Never send all the steps at once. |

## Architecture and technology

| Decision | Choice |
|---|---|
| Runtime | Node 22 + TypeScript everywhere (Fastify 5, `tsx`, zod). React 19 + Vite + xterm.js in the browser; Vitest for tests. |
| Storage | SQLite through `node:sqlite`. Progress is kept on the server, not in the browser. |
| Content | YAML and Markdown in `content/`, validated by zod at boot and by `npm run content:check`. Adding a lab never changes source code. |
| Answers | Never sent to the browser before an attempt. Quiz grading, hints and solutions are gated on the server. |
| Grading | Typed state checks: a read-only shell probe runs as root and its output is evaluated in TypeScript. A reboot pass re-checks persistent items. Grading is always on the final state, never on the commands typed. |
| Command drills | Graded by matching the answer against regexes, with a literal `example` that must pass its own patterns. They are not run on a sandbox VM. |
| Analytics | Deterministic: decaying evidence and priors, no ML ([MASTERY](MASTERY.md)). Every recommendation states its reason. |
| Exam composition | Mocks 1-4 are fixed `compose: {tasks}` lists. MOCK-05 is `compose: {random}`, drawn per attempt and stored in `generated_exams`. Exam tasks declare `needs`/`uses` so random draws never conflict. |
| Lab VM access | A cloud-init user `infraforge` holds the platform's key and has sudo. The key never reaches the browser, and the terminal opens `sudo -i`. |
| Addressing | Static IPs from the configured pool, set through cloud-init `ipconfig0`. Lab VMs do not use DHCP. |
| Network labs | The management NIC belongs to the platform; learners configure extra NICs. The QEMU guest agent is the fallback channel. |
| Reset | Roll back to the Proxmox snapshot `ifr-baseline`. If that fails, destroy and recreate. |
| Clones | Linked clones (`full=0`) on `local-lvm`. |
| Console-only nodes | `ssh: false` + `requires: [console]` for boot and emergency labs. The workspace offers a forced restart. |
| Panel layout | Panel widths and collapsed state are kept per browser in localStorage under `ifr-panel:<key>` (`web/src/components/Panels.tsx`). |

## Infrastructure (Alex's lab, set up 2026-10-07)

| Decision | Choice |
|---|---|
| Where things run | The platform runs in LXC CT 106 on prox-host-00 (10.10.20.99:8081). Lab VMs run on **prox-host-01** (10.10.10.100). |
| Lab network | vmbr0 + VLAN 20 on prox-host-01, preferred over an isolated bridge. VLAN 20 was added, tagged, on MikroTik port ether17. Lab VMs can reach the LAN and the internet (`lab.internet: true`); Alex accepted this. |
| Proxmox access | Least-privilege token `infraforge@pve!labs`, role InfraForgeLabs. ACLs on the pool, `local-lvm`, `/nodes/prox-host-01`, `/sdn/zones/localnetwork/vmbr0` and `/vms/8000`. TLS is verified against host-01's CA. |
| Packages | A local HTTP mirror of the RHEL 10.2 DVD on CT 106. Clones are never registered with Red Hat, just as the exam provides local repositories. |
| Console | A separate password-based user, because Proxmox rejects API tokens on the termproxy websocket. |

## Tried and rejected

| Tried | Why rejected / what replaced it |
|---|---|
| Reusing infraforge-vcf code | Alex forbade it. |
| Assuming the two Proxmox hosts form a cluster, and copying host-00's CA | They are not clustered, so TLS failed with "unable to verify the first certificate". Use host-01's own CA. |
| VLAN 20 on vmbr0/vmbr1 before the switch was changed | Traffic failed because port ether17 did not carry VLAN 20. Fixed on the MikroTik. |
| Capacity check on `MemFree` | It under-reports free memory on Linux and blocked labs. Use `MemAvailable` (`available`), PR #6. |
| Power reset with a `timeout` parameter | Proxmox's `/status/reset` rejects it (HTTP 400). Removed in PR #7. |
| Registering lab clones with Red Hat | Not needed and not exam-like. Replaced by the local DVD mirror. |
| Template DNS from the FortiGate DHCP | It hands out a wrong DNS (10.10.20.10). Lab VMs use static cloud-init DNS 10.10.10.200. |
| Using API tokens for the serial console | Not supported by Proxmox. Replaced by the console-only user. |
| Writing RHEL 9 material as-is | RHEL 10 dropped module streams, ifcfg/network-scripts, `podman generate systemd` (use Quadlet), `subscription-manager attach` (Simple Content Access) and `ping6`-style advice. Always write for RHEL 10. |
| `pkill -f server/main.ts` in the same shell as other commands | It kills its own shell (exit 144). Run it separately. |
