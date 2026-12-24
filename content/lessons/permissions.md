---
id: permissions
title: Permissions, special bits and umask
module: permissions
minutes: 50
level: foundation
summary: How Linux decides whether a process may read, write or execute a file, how to build shared and drop-box directories with setgid and sticky, how umask shapes new files, how ACLs and file attributes go beyond the basic bits, and a method for diagnosing permission problems.
objectives: [TOOLS-10, FS-05, SEC-02]
skills: [permissions, umask]
commands: [ls, stat, chmod, chown, chgrp, umask, su, find, setfacl, getfacl, chattr, lsattr]
labs: [PERM-01, PERM-02, PERM-03, PERM-04, PERM-05, INT-15]
terms: [permission-bits, octal-mode, special-bits, setuid, setgid, sticky-bit, umask, acl, inode, login-shell, primary-group, file-attribute, default-acl, acl-mask]
related: [users-groups, selinux-fundamentals]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "chmod(1) manual page", url: "https://man7.org/linux/man-pages/man1/chmod.1.html" }
  - { title: "GNU coreutils: Directories and the Set-User-ID and Set-Group-ID Bits", url: "https://www.gnu.org/software/coreutils/manual/html_node/Directory-Setuid-and-Setgid.html" }
---

## Introduction

Permissions are the first gate every file access passes through. They decide whether a team can collaborate in a
directory, whether an auditor can read a report, and whether a service can start its program. Most real permission
problems are not about the file at all but about a directory somewhere above it, about which of the three classes
applies to a user, or about the default permissions new files receive.

This lesson goes beyond memorising `chmod 755`. You will learn exactly how the kernel picks the permission class,
what read, write and execute mean on directories, how the setgid and sticky bits turn ordinary directories into
team workspaces and drop boxes, how the umask decides the permissions of new files, and a repeatable method for
diagnosing "Permission denied".

## Objectives

After this lesson you can:

- Read the type, permission bits, owner and group of any file in symbolic and octal form (EX200: *List, set, and change standard ugo/rwx permissions*).
- Change ownership and permissions, including setuid, setgid and sticky, with `chown`, `chgrp` and `chmod`.
- Build a collaborative directory where new files inherit the team's group, and a shared directory where users can only delete their own files.
- Explain and set the umask, and make a default permission policy persistent for a user (EX200: *Manage default file permissions*).
- Grant one extra user or group access with an ACL, including a default ACL for future files, and read the mask.
- Recognise and set the immutable and append-only file attributes, which bind root too.
- Find the real cause of a permission problem along the whole path (EX200: *Diagnose and correct file permission problems*).

## Theory

### Owner, group, others

Every [[inode]] stores an owner UID, a group GID and twelve permission bits. Nine of them are the familiar
[[permission-bits|rwx bits]] for three classes:

- **u** (user) - the owner of the file
- **g** (group) - members of the file's group
- **o** (others) - everyone else

When a process accesses a file, the kernel picks **exactly one** class, in this order: if the process's UID is the
owner, the owner bits apply; otherwise, if any of its groups matches the file's group, the group bits apply; otherwise
the others bits apply. The classes are not added together. A file with mode `0077` cannot be read by its owner even
though everyone else can - the owner matches first and gets `---`.

Root is the exception: for UID 0 the kernel skips read and write checks entirely, and allows execute if at least one
execute bit is set. Root is still subject to SELinux, which is a separate layer (see the
[SELinux lesson](/learn/selinux-fundamentals)).

### What r, w and x mean

On a **file**: `r` reads the content, `w` changes the content, `x` runs it as a program (scripts also need `r`,
because the interpreter must read them).

On a **directory** the same letters mean different things:

- `r` - list the names in it (`ls`).
- `w` - create, delete and rename entries in it. Deleting a file is a change to the directory, so it depends on the
  directory's `w`, not on the file's permissions.
- `x` - enter it (`cd`) and reach anything inside it by name. Without `x`, even a readable file inside cannot be opened.

Because of `x`, access to `/srv/reports/summary.txt` requires `x` on `/`, `/srv` and `/srv/reports`, plus `r` on the
file itself. A correct file inside an unreachable directory is still unreadable - the most common permission mistake.

### Reading the mode

`ls -l` prints ten characters: the type (`-` file, `d` directory, `l` symlink, `b`/`c` devices) followed by three
triplets. A trailing `.` means the file has an SELinux context and no extra ACL; a `+` means an [[acl|ACL]] adds
entries the triplets do not show.

In [[octal-mode|octal]], each triplet is a digit: r=4, w=2, x=1. `rwxr-x---` is 750, `rw-r--r--` is 644. [[cmd:stat]]
`-c %a` prints the octal mode directly, including the leading special-bit digit.

### The special bits

Three more bits form an optional leading octal digit - the [[special-bits|special bits]]:

- **[[setuid]] (4)** on an executable: it runs with the owner's UID. `/usr/bin/passwd` uses this to update `/etc/shadow`. Shown as `s` in the owner's x position.
- **[[setgid]] (2)** on a directory: new files and subdirectories inherit the **directory's group** instead of the creator's [[primary-group|primary group]], and new subdirectories inherit the setgid bit itself. Shown as `s` in the group's x position. On an executable it runs with the file's group.
- **[[sticky-bit|Sticky]] (1)** on a directory: in a directory everyone can write to, only a file's owner, the directory's owner and root may delete or rename it. Shown as `t` in the others' x position. `/tmp` is `1777`.

A capital `S` or `T` means the special bit is set but the underlying execute bit is not - usually a mistake on
directories, because without `x` nobody can enter them.

### Changing ownership and permissions

[[cmd:chown]] changes the owner (root only) and optionally the group: `chown alice:devteam file`. [[cmd:chgrp]]
changes only the group; a normal user may change a file's group to any group they are a member of. Both accept `-R`.

[[cmd:chmod]] accepts octal (`chmod 2770 dir`) or symbolic modes (`chmod g+s,o-rwx dir`). Symbolic modes change only
the bits you name, which makes them safer on existing files. The capital `X` adds execute only to directories (and to
files that already have execute for someone): `chmod -R g+rwX dir` gives a group full access to a tree without making
every document executable.

In symbolic mode the operator matters. `+` adds the named bits, `-` removes them and `=` **replaces** the whole class:
`chmod g=r file` leaves the group with exactly `r--`, whatever it had before, and `chmod o= file` clears the others
class. The class letters are `u`, `g`, `o` and `a` (all three). With no class at all, as in `chmod +x script.sh`, GNU
chmod acts like `a` but never sets a bit that the umask clears, so with a umask of `0027` it adds execute for the
owner and the group only. When a task says "exactly", prefer `=`.

One subtlety of GNU chmod: on directories, a short numeric mode such as `chmod 770` **preserves** existing setuid and
setgid bits. To clear setgid, use `chmod g-s` or a five-digit mode like `00770`. This protects team directories from
accidentally losing inheritance, but surprises people who expect octal modes to set every bit.

### Default permissions and the umask

New files are created with a requested mode - normally 666 for files and 777 for directories - from which the
**[[umask]]** removes bits. With umask `0022`, files get 644 and directories 755; with `0027`, files get 640 and
directories 750; with `0077`, both are private to the owner. Execute is never added to new regular files by the
umask; programs must be made executable explicitly.

The umask is a property of each process, inherited by its children. On RHEL 9 and 10 the default for both root and
regular users is 0022, set at login from `UMASK` in `/etc/login.defs`. Because it is per process, `umask 027` typed at
a prompt only affects that shell and what it starts. To make a value persistent:

- for one user, put `umask 0027` in that user's `~/.bashrc` (a [[login-shell|login shell]] reads `~/.bash_profile`, which sources `~/.bashrc`);
- for every user, put it in a script under `/etc/profile.d/` or change `UMASK` in `/etc/login.defs`.

Verify with a fresh login: `su - alice -c umask`.

### ACLs: access beyond one owner and one group

The owner, group and others triplets can name only one user and one group. When a single extra person or team needs
access (an auditor who must read a finance directory but belongs to no finance group), an [[acl|access control
list]] adds entries for specific users or groups without changing the owner, the group or the mode for others.
XFS supports ACLs without extra mount options.

```console
# setfacl -m u:audrey:r /srv/finance/q1.txt
# ls -l /srv/finance/q1.txt
-rw-rw----+ 1 fiona finance 88 Oct  4 10:20 /srv/finance/q1.txt
# getfacl /srv/finance/q1.txt
# file: srv/finance/q1.txt
# owner: fiona
# group: finance
user::rw-
user:audrey:r--
group::rw-
mask::rw-
other::---
```

The `+` after the mode bits tells you that an ACL exists. [[cmd:getfacl]] shows it and [[cmd:setfacl]] changes it:
`-m` adds or modifies entries (`u:NAME:PERMS`, `g:NAME:PERMS`), `-x` removes one, `-b` removes them all, `-R` recurses.
Use `X` instead of `x` in recursive grants so that only directories (and files that already run) get execute.

**The mask.** An ACL has a mask that caps the permissions of every named user, named group and the owning group. In
`ls -l` the group triplet of a file with an ACL is no longer the group's permission: it is the mask. A later
`chmod 640 file` therefore lowers the mask to `r--`, and every named entry with write is silently reduced.
`getfacl` shows the result as `#effective:`. After any `chmod` on a file with an ACL, look at the mask. Set it
explicitly with `setfacl -m m::rw file`. The owner entry and the others entry are not limited by the mask.

**Default ACLs.** `setfacl -R -m ...` changes only what exists today. For files created later, put a **[[default-acl|default ACL]]** on the
directory with `-d`:

```console
# setfacl -R -m u:audrey:rX /srv/finance/reports      # everything that exists now
# setfacl -d -m u:audrey:rX /srv/finance/reports      # everything created from now on
# getfacl /srv/finance/reports | grep default
default:user::rwx
default:user:audrey:r-x
default:group::rwx
default:mask::rwx
default:other::---
```

Both commands are usually needed. A default ACL only applies to directories, new subdirectories inherit it, and while
it exists the umask is not applied to new entries in that directory: the creating program's requested mode is
limited by the default entries instead. Copy an ACL with `getfacl a | setfacl --set-file=- b`.

### File attributes: restrictions that bind root

File attributes are flags kept with the file, below the permission bits. [[cmd:lsattr]] lists them and
[[cmd:chattr]] sets them. Two matter for administration:

- **Immutable (`i`)**: the file cannot be modified, renamed, deleted or linked, and its owner, mode and ACL are frozen too. Root gets *Operation not permitted* like everyone else until `chattr -i` is run.
- **Append-only (`a`)**: data can be added at the end (`>>`), but the file cannot be truncated, overwritten, renamed or deleted. This suits log files.

```console
# chattr +i /srv/app/app.conf
# rm -f /srv/app/app.conf
rm: cannot remove '/srv/app/app.conf': Operation not permitted
# echo test > /srv/app/app.conf
bash: /srv/app/app.conf: Operation not permitted
# lsattr /srv/app/app.conf        # an i appears among the dashes
# chattr -i /srv/app/app.conf
```

Do the other changes first. Because an immutable file refuses changes to its mode, owner and ACL, `setfacl` or
`chown` on it fails; set the attribute last. A [[file-attribute|file attribute]] is the answer whenever root cannot
change a file although the mode, the ACL and the mount all look fine. It is a property of the file, not of the
path, so a copy or a restore does not carry it.

### A method for "Permission denied"

1. Reproduce as the affected user, not as root: `su - dave -c 'cat /srv/reports/summary.txt'`. Root bypasses the checks you are trying to test.
2. Identify the user's groups: `id dave`.
3. Walk the path from `/` and check every directory for `x` for the class that applies: `namei -l /srv/reports/summary.txt` lists each component with its mode and owner.
4. Check the file itself for the needed bit, in the class that applies.
5. If the classic bits allow the access, look further: an ACL and its mask (`getfacl`, read `#effective`), SELinux (`ls -Z`, AVC messages), a read-only mount (`findmnt`), or file attributes (`lsattr`, especially when even root is refused).

### Worked example: from "Permission denied" to a fix

**Requirement.** Members of `design` (lena, omar) must edit files in `/srv/projects/design`. `kurt` joined the team
today but gets `Permission denied` when he opens `brand-guide.txt`.

1. **Reproduce as the affected user**, so you read the real error instead of guessing: `su - kurt -c 'cat /srv/projects/design/brand-guide.txt'`.
2. **Walk the path, top down.** `namei -l /srv/projects/design/brand-guide.txt` prints owner, group and mode of
   `/`, `srv`, `projects`, `design` and the file on one screen. Reading needs `x` on every directory and `r` on the file.
3. **Check the identity.** `id kurt` shows which groups he has *now*; a group added while he was logged in appears only after a new login.
4. **Check what the classes give him.** If kurt is neither the owner nor in the file's group, he is in *others*. If he is
   the owner, only the owner bits count, even when group and others have more.
5. **Look below the bits** only when 2-4 are fine: `getfacl` (read `#effective`), `lsattr`, `findmnt -T PATH` for `ro`, then SELinux (`ls -Z`).

| `namei -l` shows | Cause | Fix |
|---|---|---|
| `drwxr-xr-- root root /srv/projects` | kurt is in *others* and others lack `x` on a parent | `chmod o+x /srv/projects` (or an ACL for the group) |
| `drwxr-x--- root root .../design` | directory group is `root`, not `design` | `chgrp design /srv/projects/design` |
| `-rw------- kurt kurt brand-guide.txt` | the file belongs to one person, mode 600 | `chown :design FILE; chmod 660 FILE` |
| every line looks right | membership is stale, an ACL mask narrows the entry, or an attribute is set | `id`, `getfacl`, `lsattr` in that order |

Fix one cause at a time and re-test as kurt after each change; several overlapping causes look like a single problem
until the second one appears.

## Visualize

```flow
title: Which permission class applies?
steps:
  - { title: "UID = file owner?", text: "yes → owner bits only (even if group/others have more)" }
  - { title: "Any GID = file group?", text: "yes → group bits only" }
  - { title: "Otherwise", text: "others bits" }
  - { title: "Then SELinux", text: "a second, independent check" }
```

```layers
title: Reading /srv/reports/summary.txt needs every layer
layers:
  - { title: "/", text: "x for the applicable class" }
  - { title: "/srv", text: "x" }
  - { title: "/srv/reports", text: "x (and r only if you want to list it)" }
  - { title: "summary.txt", text: "r" }
```

## Commands

| Task | Command |
|---|---|
| Show a directory's own mode | [[cmd:ls]] `ls -ld /srv/devteam` |
| Octal mode and owner | [[cmd:stat]] `stat -c '%a %U:%G %n' FILE` |
| Team directory | `chgrp devteam /srv/devteam; chmod 2770 /srv/devteam` |
| Drop box | `chmod 1777 /srv/dropbox` |
| Group read on a tree | `chmod -R g+rX /srv/docs` |
| Owner and group at once | [[cmd:chown]] `chown alice:devteam file` |
| Persistent per-user umask | `echo 'umask 0027' >> /home/alice/.bashrc` |
| Test as a user | [[cmd:su]] `su - dave -c 'cat FILE'` |
| Find setuid programs | [[cmd:find]] `find / -perm -4000 -type f 2>/dev/null` |
| Extra user on a file | [[cmd:setfacl]] `setfacl -m u:audrey:r FILE` |
| Inherited by future files | `setfacl -d -m g:auditors:rX DIR` |
| Show an ACL with effective rights | [[cmd:getfacl]] `getfacl FILE` |
| Freeze a file, even from root | [[cmd:chattr]] `chattr +i FILE`; show with [[cmd:lsattr]] `lsattr FILE` |

Building a team directory and proving inheritance:

```console
# mkdir /srv/devteam
# chgrp devteam /srv/devteam
# chmod 2770 /srv/devteam
# ls -ld /srv/devteam
drwxrws---. 2 root devteam 6 Oct  4 10:12 /srv/devteam
# su - alice -c 'touch /srv/devteam/plan.txt'
# ls -l /srv/devteam/plan.txt
-rw-r--r--. 1 alice devteam 0 Oct  4 10:13 /srv/devteam/plan.txt
```

The file belongs to `devteam` (inherited through setgid), not to alice's private group.

## Annotated Output

```annotated
command: namei -l /srv/reports/summary.txt
output: |
  f: /srv/reports/summary.txt
  dr-xr-xr-x root root     /
  drwxr-xr-x root root     srv
  drwx------ root root     reports
  -rw------- root root     summary.txt
notes:
  - { line: 2, text: "Every directory on the path is listed. / and /srv grant x to others - fine." }
  - { line: 4, text: "The real blocker: `reports` gives nothing to group or others, so dave cannot reach anything inside, whatever the file says." }
  - { line: 5, text: "The file is also owner-only. Both must change: group ownership plus `750` on the directory and `640` on the file." }
```

## Verify

- `ls -ld DIR` and `stat -c %a DIR` - compare the mode including the special digit.
- `ls -l` on a file created by a team member inside a setgid directory - the group must be the directory's group.
- `su - USER -c 'COMMAND'` for every user mentioned in the requirement, including users who must be **denied**: a requirement like "carol must not see the files" is only verified when carol's attempt fails.
- `su - USER -c umask` after making a umask persistent.
- `getfacl PATH` after any ACL change, reading the `#effective` comments and the `default:` lines of directories; then create a test file as a normal user and check that it is covered.
- `lsattr PATH`, plus the forbidden action attempted as root, for immutable and append-only files.

## Common Mistakes

> [!MISTAKE]
> Fixing the file and forgetting the directory. Without `x` on every directory in the path, nobody but root reaches
> the file.

- **Testing as root.** Root bypasses read and write checks, so "it works for me" proves nothing.
- **`chmod -R 777`** to make a problem go away. It breaks the requirement that others have no access and can break services (sshd refuses world-writable key files).
- **`chmod -R 755` on documents**, making every file executable. Use `X` or separate `find -type d` / `-type f` passes.
- **Expecting group bits to help the owner.** The owner class is checked first and exclusively.
- **Typing `umask 027` at the prompt** and calling it persistent.
- **Setting setgid on files** when the requirement is about a directory's inheritance.
- **Using `=` when you meant `+`**: `chmod g=w file` removes the group's read bit.
- **ACL on today's files only.** `setfacl -R -m` without a default ACL leaves tomorrow's files uncovered.
- **Ignoring the mask**: a `chmod` after `setfacl` narrows every named entry.
- **Setting `chattr +i` before the last change**, then failing to `chown`, `chmod` or `setfacl` the file.

## Why Did This Fail?

```diagnose
symptom: "dave is in the auditors group, the report file is group auditors with mode 640, yet dave gets Permission denied."
steps:
  - { check: "Reproduce as dave", run: "su - dave -c 'cat /srv/reports/summary.txt'", look_for: "the exact error" }
  - { check: "Walk the path", run: "namei -l /srv/reports/summary.txt", look_for: "a directory without x for the class that applies to dave" }
  - { check: "Group of each directory", run: "ls -ld /srv/reports", look_for: "group root with ---: dave falls into others" }
cause: "The directory /srv/reports does not grant x to auditors (or others), so the file is unreachable."
fix: "chgrp auditors /srv/reports; chmod 750 /srv/reports. Re-test as dave and as a user who must stay denied."
```

```diagnose
symptom: "Files created in the shared directory belong to each user's private group, so teammates cannot edit them."
steps:
  - { check: "Is setgid set on the directory?", run: "ls -ld /srv/devteam", look_for: "s in the group execute position" }
  - { check: "Which group do new files get?", run: "touch /srv/devteam/x; ls -l /srv/devteam/x", look_for: "the directory's group" }
cause: "The directory lacks the setgid bit, so new files take the creator's primary group."
fix: "chmod g+s /srv/devteam (and chgrp -R devteam on existing files). Group write on new files also depends on users' umask."
```

```diagnose
symptom: "An ACL grants gareth read and write on budget.txt, yet he cannot save his changes."
steps:
  - { check: "Show the ACL", run: "getfacl /srv/finance/budget.txt", look_for: "an #effective comment narrower than the entry" }
  - { check: "Read the mask", run: "getfacl /srv/finance/budget.txt | grep mask", look_for: "mask::r--" }
cause: "A chmod 640 lowered the mask to r--, which caps every named entry."
fix: "setfacl -m m::rw /srv/finance/budget.txt, then re-test as gareth."
```

```diagnose
symptom: "Root cannot delete or edit a file; rm says Operation not permitted although the mode is 644 and the directory is writable."
steps:
  - { check: "Attributes", run: "lsattr /srv/app/app.conf", look_for: "an i among the dashes" }
  - { check: "Mount", run: "findmnt -T /srv/app/app.conf", look_for: "ro in the options would be a different cause" }
cause: "The immutable attribute is set."
fix: "chattr -i /srv/app/app.conf if the restriction was not intended. Re-apply it only after the final change."
```

## Exam Focus

> [!EXAM]
> Permission tasks are graded by trying the access as each user named in the task. Translate every sentence into
> owner, group, others and special bits, then test as an allowed and as a denied user.

- "Files created in the directory belong to group X" → setgid (`2xxx` or `g+s`).
- "Users can only delete their own files" → sticky (`1xxx` or `+t`).
- "Nobody else has access" → others `0`.
- Default permissions for a user → `umask` in that user's `~/.bashrc`; verify with `su - user -c umask`.
- "One more user or group can read, nobody else changes" → ACL (`setfacl -m`); "also for files created later" → add `setfacl -d -m`.
- "Not even root may change or delete" → `chattr +i`; "may only grow" → `chattr +a`. Set the attribute last and confirm with `lsattr`.

## Lab

Build a team directory, a drop box, repair an auditors' access problem and set a persistent umask.

::lab[PERM-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[PERM-02]

::lab[PERM-03]

::lab[PERM-04]

ACLs, default ACLs, the mask and file attributes in one realistic scenario:

::lab[PERM-05]

Exam-style, several causes at once - a teammate cannot write in the team directory:

::lab[INT-15]

## Quiz

::quiz

## Summary

- The kernel picks one class - owner, then group, then others - and checks only that class's bits.
- On directories, `r` lists, `w` creates/deletes/renames, `x` enters and reaches. Every directory in a path needs `x`.
- Octal: r=4 w=2 x=1, plus a leading digit for setuid 4, setgid 2, sticky 1.
- setgid on a directory makes new files inherit its group; sticky restricts deletion to owners.
- The umask removes bits from 666/777 at creation; persist it in `~/.bashrc` or `/etc/profile.d/`.
- `=` replaces a whole class in symbolic mode; `+` and `-` change only the named bits.
- An ACL adds named users and groups; the mask caps them, and `chmod` on the group bits changes the mask.
- Files created later are covered only by a default ACL (`setfacl -d`), which also replaces the umask in that directory.
- `chattr +i` and `+a` bind root; `lsattr` shows them, and they must be set last.
- Diagnose as the affected user, walk the path with `namei -l`, then look at ACLs, the mask, SELinux and file attributes.

## Cheat Sheet

```bash
ls -ld DIR; stat -c '%a %A %U:%G %n' PATH       # read modes
chown user:group FILE; chgrp -R group DIR        # ownership
chmod 2770 DIR        # team dir: rwx owner+group, setgid
chmod 1777 DIR        # drop box: everyone writes, sticky
chmod g+s DIR; chmod +t DIR; chmod g-s DIR       # special bits symbolically
chmod -R g+rwX,o-rwx DIR                         # X = execute on directories only
umask; umask 0027                                # show / set for this shell
echo 'umask 0027' >> ~alice/.bashrc               # persistent for alice
su - alice -c umask                              # verify
namei -l /path/to/file                           # every directory on the path
su - dave -c 'cat /path/to/file'                 # test as the user
find / -perm -4000 -type f 2>/dev/null           # setuid files
chmod g=r FILE                                   # = replaces the class; o= clears it
setfacl -m u:audrey:r FILE; getfacl FILE         # extra user; read #effective
setfacl -R -m g:aud:rX DIR; setfacl -d -m g:aud:rX DIR   # existing + future
setfacl -m m::rw FILE; setfacl -b FILE           # set mask; remove all entries
chattr +i FILE; chattr +a LOG; lsattr FILE       # immutable / append-only
```
