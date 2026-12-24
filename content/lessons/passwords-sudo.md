---
id: passwords-sudo
title: Passwords, aging and privileged access with sudo
module: users
minutes: 40
level: foundation
summary: Set passwords safely, control password and account expiry, and delegate root privileges with validated sudoers drop-ins instead of sharing the root password.
objectives: [USERS-02, USERS-04]
skills: [passwords, sudo]
commands: [passwd, chage, visudo, sudo, su, usermod]
labs: [USR-01, USR-02, USR-03]
terms: [shadow-file, password-aging, login-defs, sudoers, wheel-group, login-shell, drop-in]
related: [users-groups]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "chage(1) manual page", url: "https://man7.org/linux/man-pages/man1/chage.1.html" }
  - { title: "sudoers(5) manual page", url: "https://www.sudo.ws/docs/man/sudoers.man/" }
---

## Introduction

An account becomes usable when it has a password, and it stays safe when that password changes on a schedule and the
account stops working when it is no longer needed. Administrators also need a way to do privileged work without
everyone sharing the root password. RHEL answers both needs with standard tools: `passwd` and `chage` for passwords
and aging, and `sudo` for delegated privileges, configured through sudoers files.

This lesson explains how the password database stores aging rules, the difference between a password that expires
and an account that expires, how to change defaults for future accounts versus existing ones, and how to write a
sudoers rule that is precise, validated and easy to remove. Both topics are short to type and easy to get subtly
wrong, so the emphasis is on reading the result back.

## Objectives

After this lesson you can:

- Set a user's password interactively and non-interactively, lock and unlock it, and force a change at next login (EX200: *Change passwords and adjust password aging for local user accounts*).
- Read and change password aging - minimum and maximum age, warning period, inactivity - and set an account expiry date.
- Change the defaults that apply to accounts created in the future.
- Grant full or limited root privileges to a user or group with a sudoers drop-in, and validate it (EX200: *Configure privileged access*).
- Switch users correctly with `su -` and `sudo -i`, and know which password each asks for.

## Theory

### How passwords are stored

[[shadow-file|/etc/shadow]] holds one line per account, readable only by root:

`maria:$6$...:20365:7:90:14:::`

The fields are: login, password hash, date of the last change (days since 1970-01-01), minimum age, maximum age,
warning period, inactivity period, account expiry date, and a reserved field. The hash starts with an algorithm
identifier (`$6$` is SHA-512). A hash that begins with `!` is **locked** - no password can match it - and `!!` is what
`useradd` stores for a brand new account that has never had a password.

You never edit these fields by hand. `passwd` writes the hash and resets the last-change date; `chage` writes the aging
fields; `usermod -L`/`-U` and `passwd -l`/`-u` add or remove the `!`.

### Setting passwords

Interactive `passwd USER` (as root) asks for the new password twice and does not need the old one. RHEL's `passwd`
also accepts `--stdin`, which reads the password from a pipe: `echo 'Forge-Lab-2026' | passwd --stdin maria`. This is
convenient in scripts and on an exam, where typing a complex password twice invites typos. The portable alternative is
`chpasswd`, which reads `user:password` lines.

Quote passwords with **single quotes**. Inside double quotes, the shell still expands `$name` and, in interactive
shells, `!` history references, so the password stored would not be the one you typed. When root sets a weak
password, `passwd` prints a `BAD PASSWORD` warning based on the pwquality rules but still sets it; for normal users
those rules are enforced.

### Password aging

[[password-aging|Password aging]] is a set of per-account numbers, all in days:

- **Maximum age** (`chage -M`): the password must be changed at least this often. After it, the user is forced to change it at login.
- **Minimum age** (`chage -m`): a change is refused until this many days have passed - stops users from cycling back to an old password.
- **Warning period** (`chage -W`): how many days before expiry the user is warned at login.
- **Inactivity** (`chage -I`): after the password has expired, how many days the user may still log in (and change it) before the account is locked.
- **Account expiry** (`chage -E YYYY-MM-DD`): a fixed date after which the account cannot be used at all, whatever the password.

The difference between the last two matters. An expired **password** forces a change but lets the user in to make it.
An expired **account** is disabled - no login, no password change, and since it is checked by PAM's account phase it
also blocks SSH key logins. Use `-E -1` to remove an expiry date.

`chage -d 0 USER` (or `passwd -e USER`) sets the last-change date to day zero, so the password is considered expired
and the user must choose a new one at the next login - the usual way to hand out an initial password.

### Defaults for new accounts

When `useradd` creates an account, it copies aging defaults from [[login-defs|/etc/login.defs]]: `PASS_MAX_DAYS`,
`PASS_MIN_DAYS` and `PASS_WARN_AGE`. Editing those values changes **only accounts created afterwards**; existing
accounts keep the values stored in their shadow line. A requirement like "all new users must change their password every
60 days" is a login.defs change; "the user maria must..." is a chage command; "all users, including existing ones"
needs both.

### Why sudo

Sharing the root password means nobody can tell who did what, and revoking access requires changing the password
everywhere. `sudo` lets a user run commands as root (or another user) by typing **their own** password, according to
a policy, and logs every command to the journal and `/var/log/secure`. Access is revoked by removing one rule or one
group membership.

### The sudoers policy

The policy is [[sudoers|/etc/sudoers]] plus every file in `/etc/sudoers.d/`, included by the line
`#includedir /etc/sudoers.d` (despite the `#`, this is a directive, not a comment). A rule has four parts:

`WHO  WHERE = (AS_WHOM)  WHAT`

- **WHO**: a user name, or `%group` for every member of a group.
- **WHERE**: the host names the rule applies to; `ALL` on standalone systems.
- **AS_WHOM**: which users (and optionally groups) the commands may run as; `(ALL)` means any, including root.
- **WHAT**: `ALL` or a comma-separated list of commands with **full paths**. `NOPASSWD:` before the list skips the password prompt.

Examples:

- `%operators ALL=(ALL) ALL` - members of operators may run anything as anyone, after typing their own password.
- `deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart httpd` - deploy may restart httpd as root without a password, nothing else.

RHEL's default sudoers already contains `%wheel ALL=(ALL) ALL`, so membership in the [[wheel-group|wheel group]]
grants full sudo. When a task names a different group, write a rule for that group rather than adding everyone to
wheel.

### Drop-ins and visudo

Put each rule set in its own [[drop-in|drop-in file]] under `/etc/sudoers.d/` instead of editing `/etc/sudoers`. Package
updates never touch your file, and removing access is `rm` of one file. Two rules apply to drop-in names: files whose
name contains a `.` or ends in `~` are **ignored**, so `operators` works but `operators.conf` silently does nothing.

A syntax error in any sudoers file makes sudo refuse to run at all - which can lock every administrator out if root
has no password. [[cmd:visudo]] prevents this: `visudo -f /etc/sudoers.d/operators` edits the file under a lock and
refuses to save it if it does not parse. If you create a drop-in with `echo` or a heredoc, validate immediately with
`visudo -c`, and give the file mode 0440 as the sudoers documentation recommends.

### Reading a sudoers line, field by field

Take a rule that appears in many exam tasks and read it from left to right:

```
%support   ALL=(root)   NOPASSWD: /usr/bin/journalctl, /usr/bin/systemctl status *
```

| Piece | Meaning | Common slip |
|---|---|---|
| `%support` | The `%` marks a **group**. Without it `support` would mean a *user* of that name. | Forgetting `%`: the rule silently applies to nobody. |
| `ALL` | The host field. On a single server it is always `ALL`. | Writing the host name here and later cloning the VM. |
| `(root)` | The **run-as** field: sudo may become root. `(ALL)` means any user; `(ALL:ALL)` also any group. | Leaving it out when a command must run as another user. |
| `NOPASSWD:` | A **tag**: the following commands need no password. The default tag is `PASSWD:`. | Putting `NOPASSWD:` before only the first command and expecting it to cover a second rule line. |
| `/usr/bin/journalctl` | The command, always with its **full path** (find it with `command -v` or `rpm -ql`). With no arguments listed, **any** arguments are allowed. | Writing `journalctl` without the path: the file is parsed but the rule never matches. |
| `/usr/bin/systemctl status *` | With arguments listed, only that argument pattern matches. | Assuming the `*` also covers `systemctl restart`: it does not, because `status` is part of the pattern. |

A rule line may be split with a trailing backslash. Lines starting with `#` are comments, **except** `#includedir` and
`#include`, which are directives. Rules are read top to bottom and the **last matching rule wins**, so a broad rule written
after a narrow one overrides it.

Larger files use *aliases* to avoid repeating lists. An alias name must be UPPERCASE:

```
Cmnd_Alias  WEBCTL = /usr/bin/systemctl restart httpd, /usr/bin/systemctl reload httpd
User_Alias  WEBTEAM = alice, bob
WEBTEAM     ALL=(root) NOPASSWD: WEBCTL
Defaults:WEBTEAM    !requiretty
```

`Cmnd_Alias`, `User_Alias`, `Runas_Alias` and `Host_Alias` define a named list of commands, users, run-as users and hosts.
`Defaults` changes sudo's behaviour (for everyone, or for one user with `Defaults:alice`). The `!requiretty` line is only
an illustration of the syntax; whether it is needed on RHEL 10 is **not verified**.

What sudo allows a user can be read back without trying each command: `sudo -l` as that user, or `sudo -l -U maria` as
root.

```
$ sudo -l -U tessa
User tessa may run the following commands on servera:
    (root) NOPASSWD: /usr/bin/journalctl
```

The exact wording of that header is **to be verified on a RHEL 10 VM**. Test the *denied* side as well:
`sudo -u tessa sudo -n cat /etc/shadow` must fail with a message that a password is required or that tessa may not run it.

### su versus sudo

[[cmd:su]] starts a shell as another user and asks for **that user's** password (root never needs one). With `-` it is
a [[login-shell|login shell]] with the target's environment; without it you keep your own PATH and working directory,
which can make tests misleading. [[cmd:sudo]] asks for **your** password and checks the policy. `sudo -i` opens a root
login shell; `sudo -l` lists what you may run; as root, `sudo -l -U maria` lists what maria may run - the quickest proof
that a sudo task is done.

## Visualize

```flow
title: What happens when maria runs "sudo systemctl restart httpd"
steps:
  - { title: "Policy lookup", text: "sudoers + /etc/sudoers.d/*: is there a rule for maria or one of her groups?" }
  - { title: "Authenticate", text: "maria types HER password (cached for a few minutes)" }
  - { title: "Run as root", text: "the command executes with UID 0" }
  - { title: "Log", text: "command, user and directory recorded in the journal and /var/log/secure" }
```

```layers
title: Password age versus account expiry
layers:
  - { title: "Day 0", text: "password set (last change date)" }
  - { title: "Min age", text: "user may change it again only after -m days" }
  - { title: "Max age minus warning", text: "login shows a warning every day" }
  - { title: "Max age", text: "password expired: user must change it at login" }
  - { title: "+ inactivity", text: "account locked if still not changed" }
  - { title: "Account expiry (-E)", text: "independent fixed date: account disabled entirely" }
```

## Commands

| Task | Command |
|---|---|
| Set a password non-interactively | [[cmd:passwd]] `echo 'Secret-2026' \| passwd --stdin maria` |
| Force a change at next login | `passwd -e maria` or [[cmd:chage]] `chage -d 0 maria` |
| Aging for one user | `chage -M 90 -m 7 -W 14 maria` |
| Account expiry | `chage -E 2026-12-31 contractor` (`-E -1` removes) |
| Read aging | `chage -l maria`, `passwd -S maria` |
| Defaults for new users | `/etc/login.defs`: `PASS_MAX_DAYS`, `PASS_MIN_DAYS`, `PASS_WARN_AGE` |
| Group sudo rule | [[cmd:visudo]] `visudo -f /etc/sudoers.d/operators` → `%operators ALL=(ALL) ALL` |
| Validate | `visudo -c` |
| Prove | [[cmd:sudo]] `sudo -l -U maria` |

```console
# echo 'Forge-Lab-2026' | passwd --stdin maria
Changing password for user maria.
passwd: all authentication tokens updated successfully.
# chage -M 90 -m 7 -W 14 maria
# echo '%operators ALL=(ALL) ALL' > /etc/sudoers.d/operators
# chmod 0440 /etc/sudoers.d/operators
# visudo -c
/etc/sudoers: parsed OK
/etc/sudoers.d/operators: parsed OK
# sudo -l -U maria | tail -2
User maria may run the following commands on servera:
    (ALL) ALL
```

## Annotated Output

```annotated
command: chage -l maria
output: |
  Last password change					: Oct 04, 2026
  Password expires					: Jan 02, 2027
  Password inactive					: never
  Account expires						: never
  Minimum number of days between password change		: 7
  Maximum number of days between password change		: 90
  Number of days of warning before password expires	: 14
notes:
  - { line: 1, text: "Reset by every `passwd`. `chage -d 0` sets it to 1970 to force a change." }
  - { line: 2, text: "Last change + maximum age. After this date the user must choose a new password at login." }
  - { line: 4, text: "Set with `chage -E`. Unrelated to the password: the whole account stops working." }
  - { line: 6, text: "`chage -M`. The value a requirement like \"every 90 days\" refers to." }
```

## Verify

- `chage -l USER` for aging and expiry; `passwd -S USER` for a one-line status (PS = password set, LK = locked).
- `grep -E '^PASS_(MAX|MIN)_DAYS|^PASS_WARN_AGE' /etc/login.defs` for defaults of new accounts.
- Prove a password works by logging in: from a non-root user, `su - maria`, or `ssh maria@localhost`.
- `visudo -c` must report every file as parsed OK.
- `sudo -l -U USER` shows the effective rights; then test as the user: `su - maria -c 'sudo -n true'` succeeds only with NOPASSWD, otherwise it fails asking for a password - which is correct for a rule that requires one.

## Common Mistakes

> [!MISTAKE]
> A drop-in named `/etc/sudoers.d/admins.conf` is silently ignored because of the dot. Name it `admins`.

- **Double quotes around passwords** containing `$` or `!` - the shell changes them before passwd sees them.
- **Editing login.defs to change an existing user's aging.** Existing accounts need chage.
- **Confusing `-M` (password age) with `-E` (account expiry).**
- **Writing a command without its full path** in a sudoers rule. sudo requires absolute paths; use `command -v systemctl` to find them.
- **Forgetting `%`** before a group name: `operators ALL=(ALL) ALL` grants rights to a *user* called operators.
- **Locking yourself out.** Never save a sudoers change without validation, and keep a root shell open while testing.

## Why Did This Fail?

```diagnose
symptom: "maria is in the operators group and there is a rule for it, but sudo says: maria is not in the sudoers file."
steps:
  - { check: "Is the rule loaded at all?", run: "visudo -c; ls -l /etc/sudoers.d/", look_for: "the file listed as parsed; a name without a dot" }
  - { check: "Does the rule name the group?", run: "cat /etc/sudoers.d/*", look_for: "a % before the group name" }
  - { check: "Does maria's session have the group?", run: "su - maria -c 'id -Gn'", look_for: "operators in a fresh login" }
  - { check: "What does sudo think?", run: "sudo -l -U maria", look_for: "(ALL) ALL" }
cause: "Usually one of three: the drop-in name contains a dot, the % is missing, or maria is testing in a session older than her group membership."
fix: "Rename the file, add the %, or log in again. Validate with visudo -c and prove with sudo -l -U maria."
```

```diagnose
symptom: "A user's password is correct but login says the account has expired."
steps:
  - { check: "Account or password expiry?", run: "chage -l user", look_for: "Account expires with a past date" }
cause: "The account expiry date (-E) has passed. Changing the password does not help."
fix: "chage -E -1 user (or a new date), if the task allows re-enabling the account."
```

## Exam Focus

> [!EXAM]
> Password tasks are graded by trying the password and reading /etc/shadow, sudo tasks by what sudo actually allows.
> Type passwords exactly, in single quotes, and prove sudo with `sudo -l -U user`.

- "New users must..." → `/etc/login.defs`. "User X must..." → `chage`.
- "Members of group X may run any command as root" → `%X ALL=(ALL) ALL` in `/etc/sudoers.d/X`.
- "... without a password" → `NOPASSWD:`; check whether the task really asks for it.
- Always finish with `visudo -c`.

## Lab

The users lab includes setting a password non-interactively, aging rules and a group sudo rule.

::lab[USR-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[USR-02]

::lab[USR-03]

## Quiz

::quiz

## Summary

- `/etc/shadow` stores the hash and aging fields; `!` marks a locked password.
- `passwd --stdin` sets passwords non-interactively; quote with single quotes.
- `chage -M/-m/-W/-I` controls password aging; `-E` sets account expiry; `-d 0` forces a change.
- `/etc/login.defs` only affects accounts created later.
- sudo rules: `WHO WHERE=(AS_WHOM) WHAT`, `%` for groups, full paths, optional `NOPASSWD:`.
- Use drop-ins in `/etc/sudoers.d/` (no dots in the name), edit with `visudo -f`, validate with `visudo -c`.
- `su -` asks for the target's password; `sudo` asks for yours.

## Cheat Sheet

```bash
echo 'Pass-2026' | passwd --stdin maria       # set password (RHEL)
echo 'maria:Pass-2026' | chpasswd             # portable alternative
passwd -e maria        # or: chage -d 0 maria # force change at next login
passwd -l maria; passwd -u maria              # lock / unlock
passwd -S maria                               # status line
chage -M 90 -m 7 -W 14 -I 5 maria             # aging
chage -E 2026-12-31 maria; chage -E -1 maria  # account expiry on / off
chage -l maria                                # read back
grep ^PASS_ /etc/login.defs                   # defaults for NEW accounts
visudo -f /etc/sudoers.d/operators            # %operators ALL=(ALL) ALL
echo 'deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart httpd' > /etc/sudoers.d/deploy
chmod 0440 /etc/sudoers.d/deploy; visudo -c   # always validate
sudo -l -U maria                              # prove it
```
