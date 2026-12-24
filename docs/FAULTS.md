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
   injected once per environment and reset is fast and exact. When any component of the lab is `volatile: true`
   (its effect lives only in memory, such as a runtime-only firewall rule, a transient host name or a running
   process, or it would make the next boot fail, such as a broken fstab entry), the snapshot includes the VMs'
   memory, so Reset resumes the running scenario instead of booting it.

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

| File | Component | Kind | What it does | Parameters |
|---|---|---|---|---|
| `accounts.yaml` | `sudoers-dropin` | setup | sudoers drop-in file | name, content |
| `accounts.yaml` | `acct-tar-backup` | setup | tar backup of existing paths | path, sources, compression |
| `accounts.yaml` | `shell-startup-line` | fault | Line appended to a user's shell startup file | user, file, line |
| `accounts.yaml` | `user-shell` | fault | Wrong login shell for a user | user, shell |
| `accounts.yaml` | `file-truncated` | fault | File emptied (truncated) | path |
| `accounts.yaml` | `account-expired` | fault | User account expired | user, date |
| `accounts.yaml` | `user-groups-replaced` | fault | Supplementary groups replaced instead of appended | user, groups |
| `accounts.yaml` | `script-crlf` | fault | Script with Windows (CRLF) line endings | path |
| `exam.yaml` | `exam-boolean-runtime` | fault (volatile) | SELinux boolean set without -P | name, value |
| `exam.yaml` | `exam-mount-no-fstab` | fault (volatile) | File system mounted by hand, no /etc/fstab entry | disk, size_mib, fstype, fs_label, mountpoint, seed |
| `exam.yaml` | `exam-swap-no-fstab` | fault (volatile) | Swap partition activated by hand, no /etc/fstab entry | disk, size_mib |
| `exam.yaml` | `exam-service-not-enabled` | fault (volatile) | Service started but not enabled | unit |
| `exam.yaml` | `exam-hostname-transient` | fault (volatile) | Host name set at runtime only | name |
| `network.yaml` | `nm-static-profile` | setup | Static NetworkManager profile on a secondary interface | name, device, address4, address6, dns4, autoconnect |
| `network.yaml` | `hosts-entry` | fault | Wrong /etc/hosts entry | address, names |
| `network.yaml` | `nm-profile-modify` | fault | NetworkManager profile property changed | name, property, value, down |
| `network.yaml` | `firewall-runtime-only` | fault (volatile) | Firewall service allowed at runtime only | service, zone |
| `network.yaml` | `firewall-port-wrong-zone` | fault | Port opened in the wrong firewall zone | port, protocol, zone |
| `network.yaml` | `ssh-key-refused` | fault | Key login refused: drop-in disables pubkeys, group-writable home, wrong SELinux type on authorized_keys | user, dropin |
| `network.yaml` | `fstab-line` | fault (volatile) | Verbatim /etc/fstab line for a mount point | mountpoint, line |
| `network.yaml` | `autofs-map` | setup | autofs master entry and map | root, map, entries, master, options, enable |
| `network.yaml` | `net-autofs-missing-map` | fault | autofs master entry points to a missing map | master, wrong_map |
| `nfs.yaml` | `nfs-export` | setup | NFS server export | dir, clients, message, subdirs, options |
| `processes.yaml` | `background-process` | setup (volatile) | Background processes for process-management exercises | name, source, arg, user, nice, count |
| `processes.yaml` | `tuned-stopped` | setup | tuned switched off with a non-recommended profile | profile |
| `recovery.yaml` | `lv-extended-no-fs` | fault | Logical volume extended without its file system | vg, lv, mountpoint, add_mib |
| `recovery.yaml` | `lv-renamed` | fault (volatile) | Logical volume renamed under a path-based fstab entry | vg, old_lv, new_lv, mountpoint |
| `recovery.yaml` | `rec-team-accounts` | setup | Team accounts with fixed UIDs and GID | group, gid, users, password |
| `recovery.yaml` | `root-password-unknown` | setup | Root password nobody knows | (none) |
| `services.yaml` | `unit-masked` | fault | systemd unit stopped, disabled and masked | unit |
| `services.yaml` | `crontab-entry` | fault | User crontab written straight into the spool | user, content |
| `services.yaml` | `repo-file` | fault | Repository definition with given values | id, name, baseurl, enabled, gpgcheck, gpgkey, file |
| `services.yaml` | `dnf-exclude` | fault | Package exclusion in the DNF main configuration | packages, comment, file |
| `storage.yaml` | `data-partition` | setup | Existing data partition | disk, size_mib, fstype, fs_label, mountpoint, seed |
| `storage.yaml` | `lvm-volume` | setup | Existing LVM volume | disk, part_mib, vg, lv, lv_mib, fstype, mountpoint, seed |
| `storage.yaml` | `fstab-broken-entry` | fault (volatile) | Broken /etc/fstab entry | mountpoint, wrong_type |
| `system.yaml` | `local-users` | setup | Local user accounts | users, group, password |
| `system.yaml` | `sshd-password-auth` | setup | SSH password authentication enabled | file |
| `system.yaml` | `file-content` | setup | File with content | path, content, owner, group, mode, dir_mode |
| `system.yaml` | `directory` | setup | Directory with ownership and mode | path, owner, group, mode |
| `system.yaml` | `failing-service` | setup | Service with a broken executable | name |
| `system.yaml` | `default-target` | setup | Default boot target | target |
| `system.yaml` | `stopped-service` | setup | Service stopped and disabled | unit |
| `system.yaml` | `selinux-permissive` | fault | SELinux switched to permissive | (none) |
| `system.yaml` | `symlink` | setup | Symbolic link | path, target |
| `system.yaml` | `sample-archive` | setup | Sample application archive | path, compression, setting |
| `system.yaml` | `user-files` | setup | Files scattered across the system for one user | user, paths, decoy |
| `system.yaml` | `log-messages` | setup (volatile) | Messages in the system log | tag, facility, lines |
| `system.yaml` | `file-mode` | fault | Wrong file mode | path, mode, owner |
| `system.yaml` | `acl-mask-narrowed` | fault | ACL entry that a chmod has capped through the mask | path, user, perms, mode |
| `time.yaml` | `chrony-server` | setup | Lab NTP server | stratum |
| `time.yaml` | `timezone` | setup | Time zone | zone |
| `web.yaml` | `httpd-site` | setup | Apache web site | docroot, port, content, label, firewall, start |
| `web.yaml` | `tcp-service` | setup | Small TCP/HTTP service | name, port, directory, message |
| `web.yaml` | `httpd-content-moved` | fault | Web content moved from root's home | docroot, content |
| `web.yaml` | `selinux-port-missing` | fault | Web port without SELinux label | port |
| `web.yaml` | `httpd-config-typo` | fault | Misspelled httpd directive | file, line |
| `web.yaml` | `firewall-service-removed` | fault | Firewall service removed | service |
| `sets.yaml` | `raw-partitions` | setup | GPT label with equal-sized empty partitions (disk, count, size_mib, prefix) | disk, count, size_mib, prefix |
| `sets.yaml` | `vg-lv` | setup | Volume group and one mounted logical volume (fstab by UUID, seed file) on given partitions | pvs, vg, lv, lv_mib, fstype, mountpoint, seed |
| `sets.yaml` | `swap-on` | setup | Swap area on a partition, optionally in fstab, active or not | device, in_fstab, active |
| `sets.yaml` | `nfs-mount` | setup | NFS share mounted on the client, optionally in fstab | source, mountpoint, options, in_fstab |
| `sets.yaml` | `nm-dummy-profile` | setup | NetworkManager profile on a virtual `dummyN` interface with static addresses | name, ifname, address4, address6, dns4, autoconnect, up |
| `sets.yaml` | `firewall-open` | setup | Services and ports already open in a zone (runtime and permanent) | zone, services, ports |
| `sets.yaml` | `selinux-fcontext-rule` | setup | Local `semanage fcontext` rule, optionally applied with restorecon | path_regex, setype, apply |
| `sets.yaml` | `selinux-port-rule` | setup | Local `semanage port` rule | port, protocol, setype |
| `sets.yaml` | `selinux-mislabel` | fault | Files with a wrong SELinux type (chcon) | path, setype |

The definitions in `content/components/` are the reference; this table is a summary.
