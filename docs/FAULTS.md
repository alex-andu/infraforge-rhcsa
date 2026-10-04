# Scenario components and fault injectors

Labs build their starting state from reusable **components** in `content/components/*.yaml`. A `setup` component
creates something the learner works with (users, a web site, a data partition, an NFS export); a `fault` component
breaks something in a realistic way for troubleshooting labs. Both are short bash scripts with typed, validated
parameters.

## How components run

1. After the VMs are up and prepared, the platform runs the lab's `setup` list, then its `faults` list, in order,
   as root on the named node (`node:`; default the first node).
2. Every `{{param}}` in the script is replaced by the **shell-quoted** value after validation against the
   parameter's type. Lab facts such as `{{servera.disk1}}` are resolved first. A value that fails validation stops
   provisioning with a clear error; nothing unvalidated ever reaches a shell.
3. Scripts run with `set -euo pipefail`. A non-zero exit stops provisioning and the environment shows the error.
4. If the component has a `verify` probe, it runs next and must exit 0. For faults this proves the fault really
   exists, so a learner never "fixes" a scenario that was never broken.
5. The platform then snapshots the VMs (`ifr-baseline`). **Reset** rolls back to that snapshot, so faults are
   injected once per environment and reset is fast and exact.

## Parameter types

| Type | Accepts |
|---|---|
| `name` | user, group, VG/LV and similar names: letters, digits, `_ . -`, up to 64 characters |
| `path` | absolute path, no `..` |
| `device` | `/dev/...` path, no `..` |
| `int`, `port`, `octal`, `bool` | numbers, 1–65535, `0755`-style modes, `true`/`false` |
| `unit` | systemd unit names |
| `ipv4`, `cidr4`, `url` | addresses, networks, http(s)/nfs URLs |
| `string` | one line, up to 1024 characters |
| `text` | multi-line text, up to 64 KiB |

Parameters are required unless they have a `default` or `required: false`.

## Writing a component

```yaml
components:
  - id: fstab-broken-entry
    kind: fault
    title: Broken /etc/fstab entry
    description: >
      What it does and why it is realistic. Shown to authors, never to learners.
    params:
      mountpoint: { type: path }
      wrong_type: { type: name, default: ext4 }
    script: |
      mp={{mountpoint}}
      …
    verify: |
      ! findmnt --verify >/dev/null 2>&1
```

Guidelines:

- **Realistic causes.** A fault should be something an administrator could plausibly do: a typo in fstab, content
  moved instead of copied (wrong SELinux context), a port changed without its label, a service whose binary moved.
- **Idempotent.** Scripts may run again on a recreated environment; check before you add.
- **No hidden state.** Do not leave marker files that reveal the fault; the learner must find it from evidence.
- **Never weaken security as a side effect.** No `setenforce 0`, no disabled firewall, unless that *is* the fault the
  lab asks the learner to correct.
- **Fail loudly.** If a required package is missing from the template, exit with a message pointing to
  [RHEL_TEMPLATE](RHEL_TEMPLATE.md).

## Available components

| Component | Kind | What it does | Parameters |
|---|---|---|---|
| `local-users` | setup | creates users (optionally in a supplementary group) with a password | users, group, password |
| `sshd-password-auth` | setup | enables SSH password authentication through a drop-in | file |
| `file-content` | setup | writes a file with owner, group and mode | path, content, owner, group, mode, dir_mode |
| `directory` | setup | creates a directory with owner, group and mode | path, owner, group, mode |
| `default-target` | setup | sets the default boot target | target |
| `stopped-service` | setup | stops and disables a unit | unit |
| `failing-service` | setup | installs a service whose executable is wrong, so it fails with status 203/EXEC | name |
| `httpd-site` | setup | Apache site on a document root and port, optionally labelled, opened and started | docroot, port, content, label, firewall, start |
| `tcp-service` | setup | small HTTP service on a port, as a systemd unit | name, port, directory, message |
| `data-partition` | setup | partition + file system + seed data, mounted from fstab | disk, size_mib, fstype, fs_label, mountpoint, seed |
| `lvm-volume` | setup | PV/VG/LV + file system + seed data, mounted from fstab | disk, part_mib, vg, lv, lv_mib, fstype, mountpoint, seed |
| `nfs-export` | setup | NFS server export (NFSv4 plus mountd/rpc-bind for showmount), optional per-user subdirectories | dir, clients, message, subdirs, options |
| `fstab-broken-entry` | fault | corrupts a mount's fstab entry (UUID, type) and removes its mount point | mountpoint, wrong_type |
| `selinux-permissive` | fault | switches SELinux to permissive now and in the configuration | (none) |
| `httpd-content-moved` | fault | moves the site's index.html from /root into the document root, keeping the `admin_home_t` context | docroot, content |
| `selinux-port-missing` | fault | removes the `http_port_t` label from a port and restarts httpd, which then cannot bind | port |

The definitions in `content/components/` are the reference; this table is a summary.
