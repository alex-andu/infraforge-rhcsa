---
id: users-groups
title: Local users and groups
module: users
minutes: 40
level: foundation
summary: How Linux identifies users and groups, where accounts are stored, and how to create, modify and delete users and group memberships precisely.
objectives: [USERS-01, USERS-03]
skills: [users, groups]
commands: [useradd, usermod, userdel, groupadd, groupmod, groupdel, gpasswd, id, getent, last, su]
labs: [USR-01, USR-02, INT-09]
terms: [uid, gid, primary-group, supplementary-group, user-private-group, gecos, system-account, nologin-shell, login-defs, shadow-file]
related: [passwords-sudo, permissions]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "useradd(8) manual page", url: "https://man7.org/linux/man-pages/man8/useradd.8.html" }
  - { title: "usermod(8) manual page", url: "https://man7.org/linux/man-pages/man8/usermod.8.html" }
---

## Introduction

Every process on a Linux system runs as some user, and every file belongs to some user and some group. Before you
can reason about permissions, sudo, SSH keys, NFS ownership or SELinux, you need a precise picture of what an
account actually *is*: a few lines in a handful of text files, and above all a number.

This lesson builds that picture. You will learn where accounts live, why the kernel only cares about numbers, how a
user's primary group differs from supplementary groups, and how to create, change and remove accounts so that the
result is exactly what a requirement asks for - the right UID, the right comment, the right shell and the right group
memberships. On the exam these tasks look easy, which is precisely why points are lost on them: one missing `-a`
silently removes a user from every other group, and one forgotten `-r` leaves a home directory owned by a number.

## Objectives

After this lesson you can:

- Explain what UIDs and GIDs are and where they are stored (`/etc/passwd`, `/etc/group`, `/etc/shadow`, `/etc/gshadow`).
- Create users with a fixed UID, comment, home directory, login shell and supplementary groups (EX200: *Create, delete, and modify local user accounts*).
- Distinguish primary and supplementary groups and change memberships without removing existing ones (EX200: *Create, delete, and modify local groups and group memberships*).
- Create accounts that cannot log in interactively, and remove accounts cleanly.
- Verify every change with `id` and `getent` instead of trusting that a command "worked".

## Theory

### Users are numbers

The kernel does not know user names. A process carries a numeric **[[uid]]** and a set of **[[gid|GIDs]]**, and a
file's inode stores one owner UID and one group GID. Names exist for humans: tools such as `ls` translate numbers to
names by looking them up. If you delete an account, its files do not disappear - `ls -l` simply shows the bare number,
and if a new account later receives that UID, it silently becomes the owner of those files.

On RHEL, the ranges are defined in [[login-defs|/etc/login.defs]]:

- UID 0 is root. Permission checks are mostly bypassed for UID 0 (SELinux still applies).
- UIDs below 1000 are reserved for [[system-account|system accounts]] that run services - `apache`, `chrony`, `sshd`.
- UIDs from 1000 (`UID_MIN`) upwards are regular users. `useradd` picks the next free number in this range unless you specify one.

Fixed UIDs matter whenever files travel between systems: NFS shares, restored backups and copied disk images all
carry numeric ownership. That is why requirements often say "create the user with UID 2001" - the number, not the
name, decides who owns the data on the other side.

### Where accounts are stored

Four files describe local accounts:

- `/etc/passwd` - one line per user, world-readable: `name:x:UID:GID:comment:home:shell`. The `x` says the password hash lives elsewhere.
- [[shadow-file|/etc/shadow]] - password hashes and aging data, readable only by root.
- `/etc/group` - one line per group: `name:x:GID:member1,member2`. The member list contains *supplementary* members only.
- `/etc/gshadow` - group passwords and group administrators (rarely used).

The fifth field of `/etc/passwd`, the [[gecos|GECOS]] comment, is free text that normally holds the full name. The
sixth is the home directory and the seventh the login shell - the program started when the user logs in.

You can read these files directly, but the reliable way to query accounts is [[cmd:getent]], because it asks every
account source configured in `/etc/nsswitch.conf` (local files, and on enterprise systems also LDAP or IdM through
SSSD). What `getent passwd maria` prints is what the system will actually use.

> [!WARNING]
> Never edit `/etc/passwd` or `/etc/shadow` with a plain editor while learning. A single malformed line can stop
> every login. Use the account tools, which lock the files and keep them consistent. (`vipw` and `vigr` exist for
> the rare cases where a manual edit is unavoidable.)

### Primary and supplementary groups

Each user has exactly one **[[primary-group]]**, stored as the GID in the passwd line. New files the user creates
belong to this group. In addition, a user can be a member of any number of **[[supplementary-group|supplementary groups]]**,
listed in `/etc/group`. Supplementary groups grant access - if a directory belongs to group `devteam` with `rwx`
for the group, every member of `devteam` can work in it - but they do not decide the group of new files.

RHEL uses **[[user-private-group|user private groups]]**: `useradd maria` creates a group called `maria` and makes
it maria's primary group. This keeps personal files private by default and lets shared access be granted
deliberately, through supplementary groups and setgid directories (see the [permissions lesson](/learn/permissions)).

Group membership is read when a session starts. If you add a user who is logged in to a group, `id maria` (which
reads the account database) shows the new group, but her running shells do not have it until she logs in again or
uses `newgrp`. Remember this when a test "fails" right after a membership change.

### What useradd does

`useradd` combines several steps. It picks or validates the UID, creates the private group, writes the passwd and
shadow lines (with a locked password - `!!` - until you set one), creates the home directory with the mode set by
`HOME_MODE` (0700 on RHEL), and copies the files from `/etc/skel` into it (default `.bashrc`, `.bash_profile` and
others). Defaults that are not in `/etc/login.defs` come from `/etc/default/useradd`, which you can display with
`useradd -D`.

Most attributes can be set at creation with one option each:

- `-u` UID, `-g` primary group, `-G` supplementary groups (comma-separated)
- `-c` comment, `-d` home directory, `-s` login shell
- `-e` account expiry date, `-r` system account

Setting everything at creation is faster and safer than fixing the account afterwards.

`/etc/skel` is only a template: files you add there appear in the home directories of users created **afterwards**; existing
homes are untouched. To see who is or was logged in, use `who` and `w` (now), `last` (history from /var/log/wtmp, newest
first, reboots included) and `lastlog` (last login per account).

### Accounts that must not log in

Service accounts own files and run processes but should never offer an interactive login. Give them the
[[nologin-shell|nologin shell]], `/sbin/nologin`: console logins, SSH logins and `su` all fail with a polite message,
while services that run under the account (started by systemd with `User=`) are unaffected. Locking the password
(`usermod -L`) is *not* equivalent - a locked password still allows SSH key logins.

### Changing and removing accounts

[[cmd:usermod]] changes any attribute after creation. The option that causes most mistakes is `-G`: on its own it
**sets** the supplementary group list exactly, removing every group that is not listed. To add a group, combine it
with `-a` (append): `usermod -aG operators maria`. [[cmd:gpasswd]] offers the same operations from the group's point
of view - `gpasswd -a user group` adds, `gpasswd -d user group` removes a single membership.

Changing a UID with `usermod -u` updates the ownership of files inside the home directory, but not files elsewhere on
the system; those keep the old number. Renaming with `usermod -l` changes the login name but not the home directory
or the private group name.

[[cmd:userdel]] removes the account. With `-r` it also removes the home directory and mail spool. Without `-r`, the
home directory stays behind, owned by a UID that no longer has a name. Files the user owned elsewhere always stay;
`find / -nouser` finds them.

Groups are managed with [[cmd:groupadd]] (create, `-g` for a fixed GID), `groupmod` (rename with `-n`, change the GID
with `-g`) and `groupdel`. A group cannot be deleted while it is some user's primary group.

### Keeping groups tidy: the commands behind the names

- `groupadd` **add**s a group, [[cmd:groupmod]] **mod**ifies one (`-n` new name, `-g` new GID) and [[cmd:groupdel]]
  **del**etes it. They edit `/etc/group` and `/etc/gshadow`; none of them touches files.
- A **GID** is what the filesystem stores. Renaming a group is therefore harmless, but changing its number or deleting it
  leaves files owned by a bare number. `find / -xdev -nogroup` finds them; re-own them with `chgrp -R NEWGROUP PATH`.
- `groupdel` refuses to remove a group that is still some user's **primary** group (`groupdel: cannot remove the primary group of user 'maria'`).
- [[cmd:last]] reads the login history from `/var/log/wtmp` (who logged in, from where, for how long). `who` shows only
  who is on *now*. Use `last USER` to check whether an account that should be retired was used recently.

One `/etc/group` line, field by field: `ledger:x:3100:fiona,hana` is `NAME:PASSWORD-PLACEHOLDER:GID:SUPPLEMENTARY-MEMBERS`.
The `x` means a group password, if any, would be in `/etc/gshadow`. Users whose *primary* group this is are not listed in the
last field; their primary group comes from the fourth field of `/etc/passwd`.

## Visualize

```layers
title: What an account is made of
layers:
  - title: /etc/passwd
    text: "name, UID, primary GID, comment, home, shell - world-readable"
  - title: /etc/shadow
    text: "password hash, aging, expiry - root only"
  - title: /etc/group and /etc/gshadow
    text: "group name, GID, supplementary members"
  - title: Home directory
    text: "/home/name, mode 0700, populated from /etc/skel"
  - title: The kernel's view
    text: "processes and files carry only numbers: UID and GIDs"
```

```flow
title: useradd -u 2001 -G operators maria
steps:
  - { title: "Check", text: "UID 2001 free? group operators exists?" }
  - { title: "Private group", text: "group maria created (GID 2001 if free)" }
  - { title: "Account", text: "passwd + shadow lines, password locked" }
  - { title: "Membership", text: "maria appended to operators in /etc/group" }
  - { title: "Home", text: "/home/maria from /etc/skel, mode 0700" }
```

## Commands

| Task | Command |
|---|---|
| Create a user with attributes | [[cmd:useradd]] `useradd -u 2001 -c "Maria Lopez" -s /bin/bash -G operators maria` |
| Add a supplementary group | [[cmd:usermod]] `usermod -aG wheel maria` |
| Remove one membership | [[cmd:gpasswd]] `gpasswd -d maria wheel` |
| Change the shell | `usermod -s /sbin/nologin olduser` |
| Delete user and home | [[cmd:userdel]] `userdel -r olduser` |
| Create a group with a GID | [[cmd:groupadd]] `groupadd -g 3000 operators` |
| Inspect | [[cmd:id]] `id maria`, [[cmd:getent]] `getent passwd maria`, `getent group operators` |
| Test as the user | [[cmd:su]] `su - maria -c 'id'` |

A complete onboarding sequence:

```console
# groupadd -g 3000 operators
# useradd -u 2001 -c "Maria Lopez" -s /bin/bash -G operators maria
# useradd -s /sbin/nologin backup-svc
# id maria
uid=2001(maria) gid=2001(maria) groups=2001(maria),3000(operators)
# getent passwd backup-svc
backup-svc:x:2002:2002::/home/backup-svc:/sbin/nologin
```

Adding a group to an existing account, and the mistake to avoid:

```console
# usermod -aG wheel maria
# id -Gn maria
maria operators wheel
# usermod -G wheel maria
# id -Gn maria
maria wheel
```

The last command dropped `operators`, because `-G` without `-a` replaces the list.

## Annotated Output

```annotated
command: getent passwd maria; getent group operators; id maria
output: |
  maria:x:2001:2001:Maria Lopez:/home/maria:/bin/bash
  operators:x:3000:maria
  uid=2001(maria) gid=2001(maria) groups=2001(maria),3000(operators)
notes:
  - { line: 1, text: "Fields: login, `x` (hash is in /etc/shadow), UID 2001, primary GID 2001, GECOS comment, home, shell." }
  - { line: 2, text: "The group line lists only **supplementary** members. maria is not listed in her own private group." }
  - { line: 3, text: "`gid=` is the primary group; `groups=` repeats it and adds every supplementary group." }
```

## Verify

Never assume an account command did what you meant - read the result back:

- `id USER` shows UID, primary group and all groups in one line. Compare every number and name with the requirement.
- `getent passwd USER` shows comment, home and shell.
- `getent group GROUP` shows the GID and the supplementary members.
- `ls -ld /home/USER` shows that the home directory exists with the right owner.
- `su - USER -c 'id; pwd'` proves the account can actually start a login shell (it fails for nologin accounts, which is what you want there).
- After deleting: `getent passwd USER` prints nothing and `ls -ld /home/USER` fails.

## Common Mistakes

> [!MISTAKE]
> `usermod -G group user` without `-a` removes the user from every other supplementary group. Always type `-aG`.

- **Using `-g` instead of `-G`.** `-g` changes the primary group; the requirement "member of operators" means a supplementary group.
- **Spaces in group lists.** `-G wheel, operators` passes `operators` as a separate argument. Use `-G wheel,operators`.
- **Forgetting the password.** `useradd` leaves the password locked. A user who must log in needs `passwd` (see [Passwords and sudo](/learn/passwords-sudo)).
- **`userdel` without `-r`** when the task says "and their home directory".
- **Testing group access in an old session.** New memberships apply at the next login.
- **Setting the UID after creating files.** Files outside the home directory keep the old numeric owner.

## Why Did This Fail?

```diagnose
symptom: "A new team member gets 'Permission denied' in the shared directory although you added them to the group."
steps:
  - { check: "Is the user really a member?", run: "id -Gn alice; getent group devteam", look_for: "devteam in the list" }
  - { check: "Is the session older than the change?", run: "su - alice -c 'id -Gn'", look_for: "A fresh login shows the group; an old shell does not" }
  - { check: "Does the directory grant the group access?", run: "ls -ld /srv/devteam", look_for: "group devteam with rwx" }
cause: "Membership was added while the user was logged in; the running session still has the old group list."
fix: "Log out and in again (or `newgrp devteam` for one shell). Nothing needs to change on the server."
```

```diagnose
symptom: "useradd fails with: useradd: UID 2001 is not unique."
steps:
  - { check: "Who owns the UID?", run: "getent passwd 2001", look_for: "an existing account with that number" }
  - { check: "Is it a leftover?", run: "ls -ln /home", look_for: "a home directory owned by 2001" }
cause: "The UID is already assigned, possibly to an account created earlier with a different name."
fix: "Delete or renumber the old account only if the task allows it; otherwise ask for a different UID. Never create duplicate UIDs with -o."
```

## Exam Focus

> [!EXAM]
> Account tasks are quick points if you read every attribute. Before pressing Enter, check the command against the
> requirement: UID, comment, shell, primary vs supplementary group, home directory. After pressing Enter, prove it
> with `id` and `getent`.

- Create groups first, then users that reference them.
- "Member of" means supplementary: `-G` at creation, `-aG` afterwards.
- "Cannot log in interactively" means `-s /sbin/nologin`.
- "Remove the user and their home directory" means `userdel -r`.
- Accounts created now are what is graded; nothing about them needs a reboot, but they must still exist after one.

## Lab

Practise on a real RHEL 10 machine: create a group with a fixed GID, a user with exact attributes, a service account,
set a password policy, delegate sudo and remove a departed contractor.

::lab[USR-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[USR-02]

## Quiz

::quiz

## Summary

- The kernel identifies users and groups by number. Names are looked up in `/etc/passwd` and `/etc/group` (or other sources via nsswitch).
- Each user has one primary group (new files) and any number of supplementary groups (extra access). RHEL creates a private primary group per user.
- `useradd` sets everything at creation: `-u`, `-g`, `-G`, `-c`, `-d`, `-s`. The password stays locked until you set one.
- `usermod -aG` adds memberships; `-G` alone replaces them. `gpasswd -d` removes one membership.
- `/sbin/nologin` blocks interactive logins; a locked password does not block SSH keys.
- `userdel -r` removes the home directory too. Files elsewhere keep their numeric owner.
- Verify with `id`, `getent` and a real login (`su - user`).

## Cheat Sheet

```bash
groupadd -g 3000 operators                     # group with fixed GID
useradd -u 2001 -c "Full Name" -s /bin/bash -G operators maria
useradd -s /sbin/nologin svc-backup            # no interactive login
useradd -D                                     # show defaults
usermod -aG wheel maria                        # ADD a supplementary group
gpasswd -d maria wheel                         # remove one membership
usermod -s /bin/bash -c "New Comment" maria    # change shell / comment
usermod -L maria; usermod -U maria             # lock / unlock password
userdel -r olduser                             # delete user + home + mail
groupmod -n ops operators; groupdel ops        # rename / delete a group
id maria; id -Gn maria                         # verify identity and groups
getent passwd maria; getent group operators    # verify database entries
find / -nouser 2>/dev/null                     # files left by deleted users
```
