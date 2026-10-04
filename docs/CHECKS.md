# Grading checks

InfraForge grades the **state** of the lab machines, never the commands a learner typed. Each task lists checks;
each check runs a read-only probe on a node over SSH (or through the guest agent when the learner broke SSH),
and compares what it observes with what the task requires. The report shows, for every check, the expected and the
observed value.

## How a grade is computed

1. **Live pass.** Every check of every task runs against the running system.
2. **Reboot pass** (labs with `grading.reboot: true`, and every mock exam). The platform reboots the nodes, waits
   until SSH answers and `systemctl is-system-running` reports `running` or `degraded`, and runs every check again
   except those marked `persistent: false`.
3. **Final result.** A persistent check passes only if it passed in **both** passes. A check that passed live and
   failed after the reboot is reported as *lost on reboot*, which is the most common real-exam failure. If a node
   does not come back, every persistent check fails with "system did not come back after reboot".
4. **Scores.** A task scores the weighted share of its checks that passed (`weight`, default 1). The lab or exam
   score is the points-weighted average of the task scores (tasks without `points` weigh equally); it passes at
   `pass_score`.

Probes never change the system, with two deliberate exceptions: `autofs_mount` and `file_contains` on an automount
path access the path, which triggers the mount, exactly as a user would.

## Common fields

Every check accepts:

| Field | Meaning |
|---|---|
| `type` | the check type (below) |
| `node` | which node to inspect; default: the first node of the topology |
| `id` | stable id within the task; default `type-N` |
| `label` | text shown in the report; generated when omitted |
| `section` | report section; derived from the type when omitted |
| `persistent` | re-check after the reboot (default `true`) |
| `weight` | relative weight within the task (default 1) |

String parameters may contain lab facts such as `{{servera.disk1}}` (see [LAB_AUTHORING](LAB_AUTHORING.md)).

## Check types

| Type | Parameters (bold = required) | Report section |
|---|---|---|
| `user_exists` | **user**, uid, shell, home, comment, primary_group | Users & Groups |
| `user_absent` | **user**, home_removed | Users & Groups |
| `group_exists` | **group**, gid | Users & Groups |
| `group_absent` | **group** | Users & Groups |
| `group_member` | **user**, **group**, member | Users & Groups |
| `password_aging` | **user**, max_days, min_days, warn_days, inactive_days, expire_date, must_change | Users & Groups |
| `password_set` | **user** | Users & Groups |
| `password_matches` | **user**, **password** | Users & Groups |
| `sudo_privilege` | **user**, command, all, nopasswd, allowed | Privileged Access |
| `sudoers_valid` | (none) | Privileged Access |
| `login_defs` | **key**, **value** | Users & Groups |
| `path_exists` | **path**, kind | Files |
| `path_absent` | **path** | Files |
| `owner` | **path**, user, group | Permissions |
| `mode` | **path**, **mode** | Permissions |
| `file_contains` | **path**, **pattern**, negate, fixed | Files |
| `symlink` | **path**, **target** | Files |
| `hardlink` | **path**, **other** | Files |
| `output_file` | **path**, **reference**, sort, ignore_blank | Command Output |
| `umask` | **user**, **value** | Permissions |
| `archive` | **path**, compression, contains | Files |
| `command` | **run**, as_user, expect_exit, stdout_regex, stdout_equals | System |
| `service` | **unit**, active, enabled | Services |
| `default_target` | **target** | Boot |
| `package` | **name**, installed | Software |
| `repo` | **baseurl**, enabled, gpgcheck | Software |
| `flatpak_remote` | **name**, url | Software |
| `flatpak_app` | **ref**, installed | Software |
| `cron` | **user**, **pattern** | Scheduling |
| `timer` | **unit**, active, enabled | Scheduling |
| `tuned_profile` | **profile** | System |
| `chrony_source` | **server** | System |
| `journal_persistent` | (none) | Logging |
| `kernel_arg` | **arg**, present | Boot |
| `nm_connection` | **name**, device, method4, address4, gateway4, dns4, address6, method6, autoconnect | Network |
| `ip_address` | **device**, **cidr** | Network |
| `hostname` | **name** | Network |
| `resolves` | **name**, address | Name Resolution |
| `route` | **destination**, via | Network |
| `tcp_reachable` | **host**, **port**, from, expect | Network |
| `http` | **url**, from, status, body_regex | Service Reachability |
| `firewall_running` | (none) | Firewall |
| `firewall_service` | **service**, zone, runtime, permanent, allowed | Firewall |
| `firewall_port` | **port**, protocol, zone, runtime, permanent, allowed | Firewall |
| `firewall_default_zone` | **zone** | Firewall |
| `selinux_mode` | runtime, config | SELinux |
| `selinux_file_type` | **path**, **setype**, recursive | SELinux |
| `selinux_default_type` | **path**, **setype** | SELinux |
| `selinux_port` | **port**, protocol, **setype** | SELinux |
| `selinux_boolean` | **name**, **value** | SELinux |
| `selinux_process_type` | **process**, **setype** | SELinux |
| `partition_table` | **disk**, table | Partitions |
| `partition` | **disk**, number, min_mib, max_mib, parttype, name | Partitions |
| `partition_count` | **disk**, **count** | Partitions |
| `filesystem` | **device**, **fstype**, fs_label | File Systems |
| `mount` | **mountpoint**, fstype, source, options, mounted | Mounts |
| `fstab` | **mountpoint**, by, fstype, options, source | Persistence |
| `fstab_valid` | (none) | Persistence |
| `swap` | device, min_mib, active, in_fstab | Swap |
| `pv` | **device**, vg, present | LVM |
| `vg` | **vg**, pvs, min_mib, pe_size_mib, present | LVM |
| `lv` | **vg**, **lv**, size_mib, min_mib, max_mib, extents, tolerance_pct, present | LVM |
| `fs_size` | **mountpoint**, **min_mib** | File Systems |
| `autofs_mount` | **path**, fstype, source | autofs |
| `ssh_key_login` | **from_user**, **to_host**, **to_user** | SSH |
| `sshd_option` | **option**, **value** | SSH |
| `script` | **path**, as_user, **runs** | Scripts |

## Notes on specific checks

- `password_matches` hashes the expected password with the salt and algorithm of the user's `/etc/shadow` entry
  on the node (the system's `crypt(3)` through `python3`, so yescrypt and SHA-512 both work; `openssl passwd` as a
  fallback for SHA-based hashes) and compares. The password is not shown in the report.
- `sudo_privilege` asks `sudo -l -U user` and, with `command`, tests that exact command. `all: true` requires an
  `ALL` rule; `nopasswd: true` requires `NOPASSWD`.
- `output_file` runs the `reference` command on the node and compares its output with the learner's file line by
  line (sorted unless `sort: false`, blank lines ignored by default). The reference is computed at grading time,
  so it is correct for that particular VM.
- `selinux_default_type` asks the policy what `restorecon` would apply (including local `semanage fcontext`
  rules); `selinux_file_type` checks the label currently on disk. Use both when a task requires a persistent rule.
- `mount` checks the live mount table; `fstab` checks the configuration; `fstab_valid` runs `findmnt --verify`.
  Persistent-mount tasks normally use all three plus a reboot.
- `lv` accepts `size_mib` with `tolerance_pct` (rounding to extents) or an exact `extents` count.
- `http` and `tcp_reachable` can run `from` another node, which is how "reachable from other machines" is graded
  (firewall included).
- `script` runs the learner's script with each set of `args`/`stdin`, with a 20-second timeout per run, and checks
  the exit status and stdout.
- `command` is the escape hatch: a shell probe whose exit status (and optionally stdout) decides. Prefer a typed
  check; use `command` only for properties no typed check covers, and give it a `label`.

## Adding a check type

1. Add its parameter schema to `CheckDefs` in `shared/checks.ts`.
2. Implement it in `server/grading/checks.ts`: `group`, `label`, a read-only `probe` (bash) and a pure `evaluate`
   that turns the probe output into pass/fail with observed and expected text. Quote every parameter with `shq`.
3. Add a sample to `SAMPLES` in `server/grading/checks.test.ts` (its probe is syntax-checked with `bash -n`) and unit
   tests for `evaluate` with real command output captured on RHEL 10.
