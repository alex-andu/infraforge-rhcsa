---
id: users-groups
title: Users, groups and sudo
summary: Create, modify and delete local users and groups, set passwords and aging, and delegate root with sudo - with the checks that prove it worked.
order: 2
modules: [users]
objectives: [USERS-01, USERS-02, USERS-03, USERS-04, TOOLS-05]
commands: [useradd, usermod, userdel, groupadd, gpasswd, passwd, chage, id, getent, visudo, sudo, su]
---

## Do it

### Users

| Task | Command |
|---|---|
| Create a user (home, UPG, default shell) | `useradd maria` |
| Fixed UID, comment, shell, extra group | `useradd -u 2001 -c "Maria Pop" -s /bin/bash -G operators maria` |
| Service account without interactive login | `useradd -r -s /sbin/nologin svc-backup` |
| User whose home is elsewhere | `useradd -m -d /srv/home/joe joe` (then `restorecon -Rv /srv/home`, see Traps) |
| Show the defaults used by useradd | `useradd -D; grep -v '^#' /etc/login.defs \| grep -E 'UID_MIN\|PASS_\|UMASK'` |
| ADD a supplementary group | `usermod -aG wheel maria` |
| Replace ALL supplementary groups | `usermod -G operators,finance maria` |
| Change shell / comment / primary group | `usermod -s /sbin/nologin bob; usermod -c "Bob Ionescu" bob; usermod -g finance bob` |
| Change UID (files in home follow) | `usermod -u 2050 bob` |
| Rename a login and move its home | `usermod -l robert -d /home/robert -m bob` |
| Lock / unlock the password | `usermod -L bob; usermod -U bob` |
| Delete a user, keep / remove home and mail | `userdel bob; userdel -r bob` |
| Files left behind by deleted users | `find / -xdev \( -nouser -o -nogroup \) 2>/dev/null` |

### Groups

| Task | Command |
|---|---|
| Create a group with a fixed GID | `groupadd -g 3000 operators` |
| System group | `groupadd -r backupsvc` |
| Rename / change GID / delete | `groupmod -n ops operators; groupmod -g 3100 ops; groupdel ops` |
| Add one member / remove one member | `gpasswd -a maria operators; gpasswd -d maria operators` |
| Set the full member list | `gpasswd -M maria,dan,ioana operators` |

### Passwords and aging

| Task | Command |
|---|---|
| Set interactively | `passwd maria` |
| Set non-interactively (portable) | `echo 'maria:Rhcsa-2026!' \| chpasswd` |
| Set from stdin with passwd | `echo 'Rhcsa-2026!' \| passwd --stdin maria` (check `passwd --help` lists `--stdin`) |
| Force a change at next login | `chage -d 0 maria` (or `passwd -e maria`) |
| Max 90 days, min 7, warn 14, inactive 5 | `chage -M 90 -m 7 -W 14 -I 5 maria` |
| Account expires on a date / never | `chage -E 2026-12-31 maria; chage -E -1 maria` |
| Lock / unlock / status | `passwd -l maria; passwd -u maria; passwd -S maria` |
| Defaults for accounts created from now on | `vim /etc/login.defs` (`PASS_MAX_DAYS 90`, `PASS_MIN_DAYS 7`, `PASS_WARN_AGE 14`) |
| Defaults for useradd (shell, home base, inactive) | `useradd -D -s /bin/bash; cat /etc/default/useradd` |

### Privileged access with sudo

| Task | Command |
|---|---|
| Full sudo through the wheel group | `usermod -aG wheel maria` (RHEL sudoers already has `%wheel ALL=(ALL) ALL`) |
| Edit a drop-in safely | `visudo -f /etc/sudoers.d/operators` |
| A group may run anything | `%operators ALL=(ALL) ALL` |
| Without a password | `%operators ALL=(ALL) NOPASSWD: ALL` |
| One user, one command, as root | `deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart httpd` |
| Several commands | `helpdesk ALL=(root) /usr/sbin/useradd, /usr/sbin/usermod` |
| Check the syntax of everything | `visudo -c` |
| Correct mode for a drop-in | `chmod 0440 /etc/sudoers.d/operators` |

### Switching users

| Task | Command |
|---|---|
| Become a user with a full login environment | `su - maria` |
| Run one command as a user | `su - maria -c 'id; touch ~/test'` |
| Root shell through sudo / run as another user | `sudo -i; sudo -u maria whoami` |

## Verify

| Check | Command | Look for |
|---|---|---|
| UID, primary and supplementary groups | `id maria; id -Gn maria` | the exact UID/GID and every required group |
| passwd entry: comment, home, shell | `getent passwd maria` | `maria:x:2001:2001:Maria Pop:/home/maria:/bin/bash` |
| Group and its members | `getent group operators` | `operators:x:3000:maria,dan` |
| Password set, locked or not | `passwd -S maria` | `PS`/`P` = usable password, `LK`/`L` = locked, `NP` = none |
| Aging values | `chage -l maria` | Maximum 90, Minimum 7, Warning 14, expiry date |
| Home created with the right owner | `ls -ld /home/maria` | `drwx------. maria maria` |
| sudo rights as sudo sees them | `sudo -l -U maria` | the rule you wrote, with `NOPASSWD` if required |
| sudo really works for the user | `su - maria -c 'sudo -n true' && echo ok` | `ok` for NOPASSWD rules; otherwise test interactively |
| sudoers syntax | `visudo -c` | `parsed OK` for every file |
| Shell refuses login | `su - svc-backup` | `This account is currently not available.` |

## Make it persistent

- Everything here is written to files immediately and survives a reboot: `/etc/passwd`, `/etc/shadow`, `/etc/group`,
  `/etc/gshadow`, `/etc/sudoers`, `/etc/sudoers.d/*`.
- New group memberships apply to **new** logins only. A shell that was already open keeps its old groups: verify with
  `su - maria -c id` or a fresh SSH login, not in the old session.
- `/etc/login.defs` and `/etc/default/useradd` apply to accounts created **later**. Existing accounts change only
  with `chage`/`usermod`.
- `/etc/skel` is copied into a home only when the home is created.

## Traps

- `usermod -G group user` without `-a` silently removes every other supplementary group. Use `usermod -aG`.
- Editing `/etc/sudoers` with a plain editor and saving a syntax error breaks sudo. Always `visudo`, keep a root shell open, run `visudo -c`.
- A sudoers drop-in whose name contains a dot or ends in `~` (`operators.conf`) is silently ignored. Name it `operators`.
- Changing `PASS_MAX_DAYS` in `/etc/login.defs` does not touch existing users. Use `chage -M` on them.
- `-E` is the account expiry date; `-M` is the maximum password age. Read the task twice.
- A user created without a password has a locked password (`!!` in `/etc/shadow`) and cannot log in with one: set it.
- "No interactive shell" means `/sbin/nologin` (prints a message); check the task's exact path.
- `userdel` without `-r` keeps the home; a later user with the same UID inherits those files. Use `-r` when asked to remove the home.
- A home outside `/home` gets the wrong SELinux type: add a rule (`semanage fcontext -a -e /home /srv/home`) and `restorecon -Rv /srv/home`.
- A UID or GID required "exactly": check `getent passwd 2001` first, it must not already be taken.

## Where to look

- Man pages: `useradd(8)`, `usermod(8)`, `chage(1)`, `passwd(1)`, `gpasswd(1)`, `sudoers(5)` (section EXAMPLES), `visudo(8)`, `login.defs(5)`, `shadow(5)`.
- Files: `/etc/passwd`, `/etc/shadow`, `/etc/group`, `/etc/login.defs`, `/etc/default/useradd`, `/etc/skel/`, `/etc/sudoers`, `/etc/sudoers.d/`.
- Glossary: [[uid]], [[gid]], [[primary-group]], [[supplementary-group]], [[user-private-group]], [[nologin-shell]], [[shadow-file]], [[password-aging]], [[login-defs]], [[sudoers]], [[wheel-group]].
- Commands: [[cmd:useradd]], [[cmd:usermod]], [[cmd:userdel]], [[cmd:groupadd]], [[cmd:gpasswd]], [[cmd:passwd]], [[cmd:chage]], [[cmd:id]], [[cmd:getent]], [[cmd:visudo]], [[cmd:sudo]], [[cmd:su]].
- Lessons: [Local users and groups](/learn/users-groups), [Passwords, aging and sudo](/learn/passwords-sudo).

::lab[USR-01]

::lab[USR-02]

::lab[USR-03]
