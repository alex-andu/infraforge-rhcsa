# Backup and restore

## What to back up

| Item | Where | Why |
|---|---|---|
| Database | `<data_dir>/infraforge.db` (+ `-wal`, `-shm` while running) | users, lesson progress, quiz and drill answers, every lab and exam attempt with its full grading report, running environments |
| Lab SSH key | `<data_dir>/lab_ed25519` and `.pub` | lets the server reach running lab VMs; a new key is generated if it is missing, but running environments then become unreachable |
| Configuration | `infraforge.config.yaml` | infrastructure settings (contains no secrets) |
| Secrets | your secret store / `/etc/infraforge-rhcsa.env` | `PVE_TOKEN_SECRET`, `PVE_CONSOLE_PASSWORD`; back them up the way you back up other credentials, never next to the database |
| Content | the git repository | lessons, labs and exams are code; your own additions belong in git |
| RHEL template | Proxmox (`vzdump` of the template VM) | rebuilding it takes time and a registered system |

Lab VMs themselves are disposable and are **not** backed up. Exclude the lab pool from Proxmox backup jobs.

## Database backup while running

The database uses WAL mode. Copying the file while the server writes can produce a torn copy; use SQLite's online
backup instead:

```bash
sqlite3 /opt/infraforge-rhcsa/data/infraforge.db ".backup '/var/backups/infraforge/infraforge-$(date +%F).db'"
sqlite3 /var/backups/infraforge/infraforge-$(date +%F).db 'PRAGMA integrity_check;'   # prints ok
```

Or stop the service for a moment and copy the data directory. A daily timer is enough for a training platform;
keep a few generations.

## Restore

```bash
sudo systemctl stop infraforge-rhcsa
sudo cp /var/backups/infraforge/infraforge-2026-10-04.db /opt/infraforge-rhcsa/data/infraforge.db
sudo rm -f /opt/infraforge-rhcsa/data/infraforge.db-wal /opt/infraforge-rhcsa/data/infraforge.db-shm
sudo chown infraforge: /opt/infraforge-rhcsa/data/infraforge.db
sudo systemctl start infraforge-rhcsa
```

After a restore, environments recorded as running may no longer exist on Proxmox, and VMs created after the backup
are unknown to the database. Destroy stale environments from the workspace (or let them expire): destroying one
whose VM no longer exists just marks it destroyed. **Settings → Lab infrastructure → Orphaned VMs** lists tagged VMs
in the pool that no environment owns, so you can delete them.

## Upgrades

1. Back up the database.
2. `git pull`, `npm ci`, `npm run build`.
3. Restart the service. Schema migrations run at start-up.

Changing a lab's tasks or checks in a way that changes their meaning should bump the lab's `version`; earlier
attempts keep the version they were graded against.
