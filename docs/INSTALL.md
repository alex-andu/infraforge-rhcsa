# Installation

InfraForge RHCSA is one Node.js service. It serves the web application, the API and the browser terminal, keeps all
state in one SQLite file, and talks to Proxmox VE and to the lab VMs. Lessons, quizzes, command drills and the
glossary work without any lab infrastructure; labs and mock exams need Proxmox (see [PROXMOX](PROXMOX.md)).

## Requirements

| What | Version / size |
|---|---|
| Node.js | 22.5 or newer (uses the built-in `node:sqlite`) |
| OS for the server | any Linux; a small VM or container is enough (1 vCPU, 1 GiB RAM) |
| Network | HTTPS to the Proxmox API (port 8006) and SSH (port 22) to the lab network |
| Proxmox VE | 8.1 or newer (9.x supported), one node with room for the lab VMs (2 GiB RAM and 2 vCPU per lab VM by default) |
| RHEL 10 | one prepared template VM, see [RHEL_TEMPLATE](RHEL_TEMPLATE.md) |

The InfraForge server must be able to reach the lab VMs' addresses directly on port 22. The usual layout is an
isolated lab bridge on Proxmox with the InfraForge server having one leg in it (or a route to it).

## Install from source

```bash
git clone <your copy of the repository> infraforge-rhcsa
cd infraforge-rhcsa
npm ci
npm run build                     # validates all content, type-checks, builds the web app into dist/
cp infraforge.config.example.yaml infraforge.config.yaml
$EDITOR infraforge.config.yaml    # Proxmox endpoint, pool, template VMIDs, lab network
export PVE_TOKEN_SECRET='…'       # see PROXMOX.md; never put it in the YAML file
npm start
```

Open `http://<server>:8080`. The first visit asks you to create the administrator account. The administrator sees
**Settings → Lab infrastructure**, which lists what is missing from the configuration, tests whether the Proxmox API
answers (and with which version), shows the mapped template profiles, and lists orphaned lab VMs.

Without a `proxmox` section or without `PVE_TOKEN_SECRET`, the server still starts. Labs then show a plain "not
configured" notice that says what is missing; nothing pretends to provision.

## Run as a systemd service

`deploy/infraforge-rhcsa.service` runs the server as an unprivileged user with the secret in an environment file:

```bash
sudo useradd --system --home /opt/infraforge-rhcsa --shell /sbin/nologin infraforge
sudo cp -r . /opt/infraforge-rhcsa && sudo chown -R infraforge: /opt/infraforge-rhcsa
sudo install -m 0600 -o root -g root /dev/null /etc/infraforge-rhcsa.env
echo 'PVE_TOKEN_SECRET=…' | sudo tee /etc/infraforge-rhcsa.env >/dev/null
sudo cp deploy/infraforge-rhcsa.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now infraforge-rhcsa
```

## Run with Docker or Podman

```bash
docker build -t infraforge-rhcsa .
cp infraforge.config.example.yaml infraforge.config.yaml   # edit it
echo 'PVE_TOKEN_SECRET=…' > .env && chmod 600 .env
docker compose up -d
```

`compose.yaml` mounts the configuration read-only and keeps `/data` in a named volume. The container must be able to
reach the lab network; use host networking or attach it to a network routed to the lab bridge.

## HTTPS

Put a reverse proxy (nginx, Caddy, HAProxy) in front for TLS, then set `server.secure_cookies: true` and
`server.trust_proxy: true`. The proxy must pass WebSocket upgrades for `/ws/` (the browser terminal and the serial console).

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 1h;
}
```

## Checks before the first lab

1. `npm run content:check` prints `0 errors`.
2. Settings → Lab infrastructure shows no configuration problems, the Proxmox API as reachable with its version, and
   every template profile mapped.
3. Start **USR-01** (the shortest lab). The status line goes through cloning, configuring, starting, waiting for SSH,
   preparing and snapshot; the terminal opens as root on servera.
4. Click **Check with reboot** without doing anything: the report must show failed checks, and the VM must come back.
5. Destroy the environment and confirm the VM is gone from the pool in the Proxmox UI.

## Development

```bash
npm run dev          # API with reload on :8080 and Vite on :5173 (proxying /api and /ws)
npm test             # unit tests, content rendering tests
IFR_IT=1 npm test    # also the lab engine lifecycle against a local sshd and a fake Proxmox (needs root and sshd)
```
