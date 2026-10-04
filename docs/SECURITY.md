# Security model

InfraForge gives learners root on real virtual machines. The design keeps that power inside the lab VMs and keeps
every infrastructure credential on the server.

## Secrets

| Secret | Where it lives | Who uses it |
|---|---|---|
| Proxmox API token secret | environment variable `PVE_TOKEN_SECRET` | the server, for Proxmox REST calls |
| Console user password | environment variable `PVE_CONSOLE_PASSWORD` (optional) | the server, to obtain short-lived console tickets |
| Lab SSH private key | `<data_dir>/lab_ed25519`, mode 0600, generated on first start | the server, to reach lab VMs |
| Red Hat credentials | **nowhere in InfraForge** | only you, on the template console while building it |

- None of these is ever sent to the browser. The browser talks only to the InfraForge API and to its WebSocket
  endpoint; the server opens SSH sessions and console websockets on the learner's behalf and relays the terminal
  stream.
- The configuration file holds no secrets and can be committed to a private infrastructure repository.
- The repository contains no credentials. Do not add any: no tokens in examples, no activation keys in cloud-init
  snippets, no passwords in lab files beyond the throw-away lab user passwords that the scenarios set inside the VMs.
- Rotate the Proxmox token by creating a new one, updating `PVE_TOKEN_SECRET`, restarting, and deleting the old
  token (`pveum user token remove infraforge@pve labs`).

## Least privilege on Proxmox

The API token has a dedicated role scoped to the lab pool, the lab storage, the node (audit only), the lab bridge
and the template; see [PROXMOX](PROXMOX.md). It cannot touch VMs outside the pool, change cluster settings or read
other storage. In addition, the platform itself:

- only allocates VMIDs inside `vmid_min … vmid_max`,
- tags every VM it creates (`infraforge`, `ifr-<id>`) and only destroys VMs that are recorded in its database or
  are tagged orphans in its range and pool,
- caps concurrent environments (`max_instances`), keeps a free-memory reserve, and destroys expired environments.

## Lab isolation

- Put lab VMs on an isolated bridge or VLAN with no route to production networks or the internet. Learners are
  root; assume anything reachable from the lab network will be probed. If you enable `lab.internet` for the Flatpak
  labs, allow only outbound HTTPS (ideally only to Flathub) and keep production networks unreachable.
- The InfraForge server needs SSH to the lab network; the lab network does **not** need to reach the server.
  Firewall that direction off where you can.
- Each environment belongs to one user. API calls and terminal connections for an environment are refused for any
  other user (administrators included, unless they use the orphan tools).
- Clones are not registered with Red Hat and do not receive automatic package upgrades.

## Web application

- Local accounts with scrypt-hashed passwords; random 256-bit session ids in `HttpOnly`, `SameSite=Strict` cookies
  (`Secure` when `server.secure_cookies` is set). Sessions expire after `session_ttl_hours`.
- Five failed sign-ins for one account from one address lock that pair for five minutes.
- The first visitor creates the administrator; only administrators create further accounts. Set up the
  administrator immediately after installation, before exposing the server.
- Serve over HTTPS through a reverse proxy in any shared deployment.
- Request bodies are capped at 256 KiB. All content (lessons, labs) is server-side data validated at start-up;
  Markdown is rendered from the repository's own content only.

## Learning integrity

- Lab solutions and troubleshooting diagnoses are returned by the API only after the learner has submitted the lab
  for grading at least once. Hints are revealed one at a time and recorded.
- Mock exams have no hints and no solutions during the attempt, cannot be reset, and are submitted automatically
  when the time is over.
- The curriculum is written against Red Hat's published objectives. It does not use exam dumps or reproduce real
  exam questions.
- No lesson, hint or solution teaches disabling SELinux or the firewall as a fix; labs that could be "solved" that
  way check that SELinux is still enforcing.

## Shell safety

Every value that reaches a lab VM's shell from content or configuration is validated against a type (user name,
path, port, device…) and single-quoted. Check probes are read-only. See [FAULTS](FAULTS.md) and
[CHECKS](CHECKS.md).

## Reporting a problem

If you find a way to reach a secret from the browser, to act on another user's environment, or to touch Proxmox
objects outside the lab pool, treat it as a security bug: stop exposing the server and fix it before further use.
