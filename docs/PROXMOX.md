# Proxmox VE integration

InfraForge creates every lab VM by cloning a prepared RHEL 10 template on one Proxmox VE node, configures it with
cloud-init, prepares the scenario over SSH, takes a baseline snapshot for **Reset**, and destroys the VM when the
learner finishes or the environment expires. This page sets up the Proxmox side with the least privilege that
allows that.

## What the platform does on Proxmox

| Step | API call | Privilege |
|---|---|---|
| Capacity check | `GET /nodes/{node}/status` | `Sys.Audit` on the node |
| List its own VMs, find orphans | `GET /cluster/resources?type=vm` | `VM.Audit` on the pool |
| Clone the template | `POST /nodes/{node}/qemu/{template}/clone` (with `pool`) | `VM.Clone` on the template, `VM.Allocate` on the pool, `Datastore.AllocateSpace` on the storage |
| CPU, memory, extra disks, NICs, cloud-init, tags | `POST /nodes/{node}/qemu/{vmid}/config` | `VM.Config.CPU`, `VM.Config.Memory`, `VM.Config.Disk`, `VM.Config.Network`, `VM.Config.Cloudinit`, `VM.Config.Options`, `VM.Config.HWType` (serial port); `SDN.Use` on the bridge (Proxmox VE 8+) |
| Start, stop, shutdown, reboot, reset (the learner's "forced restart" on the serial console) | `POST …/status/*` | `VM.PowerMgmt` |
| Baseline snapshot, reset | `POST …/snapshot`, `…/rollback` | `VM.Snapshot`, `VM.Snapshot.Rollback` (labs whose scenario lives in memory, such as runtime-only changes, take the snapshot with RAM: plan storage for the VM's memory size per such lab) |
| Fallback channel when SSH is broken by the learner | `POST …/agent/exec`, `GET …/agent/exec-status`, `agent/ping`, `agent/network-get-interfaces` | Proxmox VE 9: `VM.GuestAgent.Audit` and `VM.GuestAgent.Unrestricted`; Proxmox VE 8: `VM.Monitor` |
| Destroy | `DELETE /nodes/{node}/qemu/{vmid}?purge=1` | `VM.Allocate` |
| Task progress | `GET /nodes/{node}/tasks/{upid}/status` and `/log` | none beyond owning the task |

The platform never touches VMs outside the configured pool and VMID range, and it only offers to delete an orphan
when the VM carries the `infraforge` tag, is in the range, and no environment in the database owns it.

## 1. Pool, user, role and API token

Run on the Proxmox node as root (adjust names; the ones below match `infraforge.config.example.yaml`):

```bash
pveum pool add infraforge-labs --comment "InfraForge RHCSA lab VMs"

# Proxmox VE 9
pveum role add InfraForgeLabs --privs "VM.Allocate VM.Clone VM.Audit VM.PowerMgmt VM.Snapshot VM.Snapshot.Rollback \
  VM.Config.CPU VM.Config.Memory VM.Config.Disk VM.Config.Network VM.Config.Cloudinit VM.Config.Options VM.Config.HWType \
  VM.GuestAgent.Audit VM.GuestAgent.Unrestricted Datastore.AllocateSpace Datastore.Audit Sys.Audit SDN.Use"
# Proxmox VE 8: replace "VM.GuestAgent.Audit VM.GuestAgent.Unrestricted" with "VM.Monitor"

pveum user add infraforge@pve --comment "InfraForge RHCSA lab orchestrator"
pveum user token add infraforge@pve labs --privsep 1 --comment "InfraForge RHCSA server"
```

The last command prints the token **secret** once. Store it only in the server's environment (`PVE_TOKEN_SECRET`,
see [SECURITY](SECURITY.md)). The token id is `infraforge@pve!labs`.

With `--privsep 1` the token has its own ACL, so grant the role to the token (not only to the user) on exactly the
objects it needs:

```bash
T='infraforge@pve!labs'
pveum acl modify /pool/infraforge-labs           --tokens "$T" --roles InfraForgeLabs
pveum acl modify /storage/local-lvm              --tokens "$T" --roles InfraForgeLabs
pveum acl modify /nodes/pve                      --tokens "$T" --roles InfraForgeLabs
pveum acl modify /sdn/zones/localnetwork/vmbr1   --tokens "$T" --roles InfraForgeLabs
pveum acl modify /vms/8000                       --tokens "$T" --roles InfraForgeLabs   # the template, unless it is in the pool
```

A privilege-separated token only has the rights that **both** the user and the token have. Grant the same ACLs to
`infraforge@pve` itself (`--users infraforge@pve`) or the token gets nothing.

Do not give the token `Administrator`, `PVEAdmin` or rights on `/`: the platform does not need them, and the
token is the most valuable secret on the InfraForge server.

## 2. Lab network

Lab VMs get static addresses from `lab.networks.<name>.pool_start … pool_end` through cloud-init. Use an isolated
bridge (or a VLAN) that:

- the InfraForge server can reach on TCP 22 (it grades over SSH and runs the browser terminal through it);
- has a gateway and DNS server at the configured addresses, if labs need packages from a local repository mirror;
- has **no route to your production networks**. Learners are root on the lab VMs.

A minimal isolated bridge on the Proxmox node (`/etc/network/interfaces`):

```text
auto vmbr1
iface vmbr1 inet static
    address 10.20.0.1/24
    bridge-ports none
    bridge-stp off
    bridge-fd 0
```

If the InfraForge server runs as a VM on the same node, give it a second NIC on `vmbr1`. Addresses outside the
pool range (gateway, InfraForge server, repository mirror) must not overlap with the pool.

The Proxmox node itself can serve as gateway and DNS for the lab network (dnsmasq or unbound bound to `vmbr1`), but
most labs do not need internet access. The Flatpak labs install applications from Flathub; they are enabled only
when you set `lab.internet: true`, which you should do only if the lab network has a filtered route to the internet.
RHEL clones are never registered with Red Hat (see
[RHEL_TEMPLATE](RHEL_TEMPLATE.md)); package installation in labs uses a local mirror if you configure one.

## 3. Templates

Prepare one RHEL 10 template as described in [RHEL_TEMPLATE](RHEL_TEMPLATE.md), convert it to a template, and map
the template profiles to its VMID in `proxmox.templates`. All three profiles can point to the same VMID: the extra
disks and NICs that the storage and network profiles need are added to each clone, not to the template.

For `clone_mode: linked` the template must live on storage that supports linked clones (LVM-thin, ZFS, Ceph RBD,
or qcow2 on a directory storage). Linked clones are created on the template's storage; `proxmox.storage` is then
used for the extra lab disks. With `clone_mode: full`, clones are copied to `proxmox.storage` (slower, independent
of the template).

## 4. Serial console (optional)

Boot-level tasks (interrupting GRUB, `rd.break`, emergency mode) need a console, not SSH. With
`proxmox.console.enabled: true`, each clone gets a serial port and the workspace offers a **Console** tab. Proxmox
does not accept API tokens on its console websocket, so this uses a separate user that can do nothing but open
consoles:

```bash
pveum user add infraforge-console@pve --password '…'
pveum role add InfraForgeConsole --privs "VM.Console VM.Audit"
pveum acl modify /pool/infraforge-labs --users infraforge-console@pve --roles InfraForgeConsole
```

Set `proxmox.console.user: infraforge-console@pve` and `PVE_CONSOLE_PASSWORD` in the environment. The template's
kernel and GRUB must also use the serial line (see [RHEL_TEMPLATE](RHEL_TEMPLATE.md)). Labs that declare
`requires: [console]` cannot start while the console is disabled.

## 5. TLS

Prefer `ca_file` with the Proxmox cluster CA (`/etc/pve/pve-root-ca.pem` on the node) over `verify_tls: false`.

## 6. Capacity and limits

- `lab.max_instances` caps running environments for the whole server; a two-VM exam counts as one environment.
- `lab.memory_reserve_mib` refuses a new environment when the node's free memory would drop below it.
- `lab.default_expiry_minutes` destroys forgotten environments; the reaper runs every minute and also cleans up
  environments whose creation was interrupted by a server restart.
- VMIDs come only from `vmid_min … vmid_max`; a VMID already used by anything on the cluster is skipped.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `401 authentication failure` | wrong token id or secret, or the secret has a trailing newline |
| `403 Permission check failed (/vms/8000, VM.Clone)` | the token has no ACL on the template; see step 1 |
| `403 … SDN.Use` | missing ACL on `/sdn/zones/localnetwork/<bridge>` |
| Stuck at "Waiting for SSH" | the InfraForge server cannot reach the lab network, the template has no cloud-init drive, or the clone did not get the address (check `qm cloudinit dump <vmid> network`) |
| Agent fallback errors | `qemu-guest-agent` not installed/enabled in the template, or the agent option not enabled |
