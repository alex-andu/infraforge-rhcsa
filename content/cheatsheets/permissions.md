---
id: permissions
title: Permissions and umask
summary: Ownership, rwx in octal and symbolic form, setuid, setgid and sticky bits, the umask and how to make it stick, and a method for "Permission denied".
order: 3
modules: [permissions]
objectives: [TOOLS-10, FS-05, SEC-02]
commands: [ls, stat, chmod, chown, chgrp, umask, find, su, id]
---

## Do it

### Read what is there

| Task | Command |
|---|---|
| Mode and owner of a directory itself | `ls -ld /srv/finance` |
| Octal + symbolic + owner in one line | `stat -c '%a %A %U:%G %n' /srv/finance/*` |
| Every directory on the path (missing `x`?) | `namei -l /srv/finance/q3/report.ods` |
| Who the user is, which groups | `id dave` |
| An ACL is present (`+` after the mode) | `getfacl /srv/finance` |

### Ownership

| Task | Command |
|---|---|
| Owner and group | `chown maria:finance /srv/finance/budget.ods` |
| Group only / recursively | `chgrp finance /srv/finance; chgrp -R finance /srv/finance` |
| Owner recursively | `chown -R apache:apache /srv/uploads` |

### Modes

| Octal | Symbolic | Typical use |
|---|---|---|
| `640` | `u=rw,g=r,o=` | config file readable by the group |
| `750` | `u=rwx,g=rx,o=` | directory the group may enter and list |
| `770` | `u=rwx,g=rwx,o=` | team directory |
| `600` / `700` | `u=rw,go=` / `u=rwx,go=` | private file / private directory |
| `755` / `644` | `u=rwx,go=rx` / `u=rw,go=r` | public directory / public file |

| Task | Command |
|---|---|
| Set exactly | `chmod 750 /srv/reports` |
| Change only some bits | `chmod g+w,o-rwx /srv/reports/summary.txt` |
| Make a script executable | `chmod u+x /usr/local/bin/backup.sh` (or `chmod 755`) |
| Recursive, execute only on directories | `chmod -R g+rwX,o-rwx /srv/finance` |

| Bit | On a file | On a directory |
|---|---|---|
| `r` | read content | list names |
| `w` | change content | create, delete, rename entries (needs `x` too) |
| `x` | execute | enter, reach anything inside |

### Special bits

| Bit | Octal | Symbolic | Effect | `ls` shows |
|---|---|---|---|---|
| setuid | `4xxx` | `u+s` | program runs as the file owner | `-rwsr-xr-x` |
| setgid on a directory | `2xxx` | `g+s` | new files inherit the directory's group | `drwxrws---` |
| sticky on a directory | `1xxx` | `+t` | only the owner (or root) may delete a file | `drwxrwxrwt` |

```bash
# Team directory: group-owned, group-writable, files inherit the group, no access for others
mkdir -p /srv/finance
chgrp finance /srv/finance
chmod 2770 /srv/finance
# Drop box: everyone may write, nobody deletes the files of others
chmod 1777 /srv/dropbox      # or 1770 for a group-only drop box
```

### umask (default permissions)

| umask | New files | New directories |
|---|---|---|
| `0022` | `644 rw-r--r--` | `755 rwxr-xr-x` |
| `0002` | `664 rw-rw-r--` | `775 rwxrwxr-x` |
| `0027` | `640 rw-r-----` | `750 rwxr-x---` |
| `0077` | `600 rw-------` | `700 rwx------` |

| Task | Command |
|---|---|
| Show (octal / symbolic) | `umask; umask -S` |
| Set for this shell only | `umask 0027` |
| Persistent for one user | `echo 'umask 0027' >> /home/alice/.bashrc` |
| Persistent for all users | `echo 'umask 0027' > /etc/profile.d/umask-local.sh` (or `UMASK` in `/etc/login.defs`) |
| Where the current default comes from | `grep -i umask /etc/login.defs /etc/profile /etc/bashrc /etc/profile.d/*.sh` |

## Verify

| Check | Command | Look for |
|---|---|---|
| Modes and owners | `stat -c '%a %U:%G %n' /srv/finance` | `2770 root:finance` |
| setgid works | `su - maria -c 'touch /srv/finance/t; ls -l /srv/finance/t'` | group `finance`, not `maria` |
| Sticky bit works | `su - dave -c 'rm /srv/dropbox/maria-file'` | `Operation not permitted` |
| The user can (or cannot) do it | `su - dave -c 'cat /srv/finance/q3/report.ods > /dev/null' && echo ok` | `ok`, or the expected denial |
| Persistent umask | `su - alice -c umask` | `0027` in a fresh login shell |
| New file modes | `su - alice -c 'touch ~/u.txt; mkdir ~/u.d; ls -ld ~/u.txt ~/u.d'` | `-rw-r-----` and `drwxr-x---` |
| Nothing too open left behind | `find /srv/finance -perm -o+w` | no output |

## Make it persistent

- Modes and owners are stored in the inode: `chmod`/`chown` survive reboots, but `mv` keeps the old owner and mode
  (and the old SELinux label) while `cp` creates a new file owned by you with umask-based mode.
- setgid on a directory affects only files created **after** it is set: fix existing content with `chgrp -R`.
- The umask is a property of each process. It persists only through startup files: `~/.bashrc` (one user),
  `/etc/profile.d/*.sh` or `UMASK` in `/etc/login.defs` (everyone). Services take theirs from the unit (`UMask=`).

## Traps

- `chmod -R 770 dir` makes every file executable. Use `chmod -R u=rwX,g=rwX,o= dir`.
- Testing as root proves nothing: root bypasses the mode checks. Test with `su - user -c '...'`.
- "Permission denied" on a file with the right mode: a parent directory lacks `x` for that user. Run `namei -l`.
- Capital `S` or `T` in `ls` means the special bit is set but the underlying `x` is missing: add `x`.
- `chmod 770` on a directory keeps an existing setgid bit (GNU chmod); clear it with `chmod g-s` or `chmod 00770`.
- A user just added to the group is still denied in an old session: groups are read at login. Log in again.
- `umask 027` typed at the prompt is gone at the next login. Put it in a startup file and check with a fresh `su -`.
- An ACL (`+` in `ls -l`) can grant or block more than the mode shows: read `getfacl`.
- Mode is right and it still fails for a service: check SELinux labels (`ls -Z`, `ausearch -m AVC -ts recent`), never disable SELinux.

## Where to look

- Man pages: `chmod(1)`, `chown(1)`, `umask` in `bash(1)` (`help umask`), `namei(1)`, `login.defs(5)`, `getfacl(1)`.
- `info coreutils 'File permissions'` explains symbolic modes, `X` and the special bits in detail.
- Glossary: [[permission-bits]], [[octal-mode]], [[special-bits]], [[setuid]], [[setgid]], [[sticky-bit]], [[umask]], [[acl]].
- Commands: [[cmd:chmod]], [[cmd:chown]], [[cmd:chgrp]], [[cmd:umask]], [[cmd:stat]], [[cmd:find]], [[cmd:su]].
- Lesson: [Permissions, special bits and umask](/learn/permissions).

::lab[PERM-02]

::lab[PERM-03]

::lab[PERM-04]
