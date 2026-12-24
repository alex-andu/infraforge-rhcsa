---
id: scripting-automation
title: Practical administration scripts
module: scripting
minutes: 45
level: intermediate
summary: Turn everyday administration into reliable scripts - process command output, create accounts from a list, build dated backups, validate numeric input, use functions, and schedule the result with cron.
objectives: [SCRIPT-01, SCRIPT-02, SCRIPT-03, SCRIPT-04]
skills: [shell-scripting]
commands: [bash, test, date, crontab]
labs: [SCRIPT-02, SCRIPT-03]
terms: [exit-status, command-substitution, stderr, pipe]
related: [scripting-basics, text-processing, archives, scheduling]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "GNU Bash reference manual", url: "https://www.gnu.org/software/bash/manual/bash.html" }
  - { title: "date(1) manual page", url: "https://man7.org/linux/man-pages/man1/date.1.html" }
---

## Introduction

The previous lesson covered the syntax. This one is about the scripts administrators actually write: read a list and
create accounts, report file systems that are filling up, take a dated backup every night. Each pattern combines
commands you already know with a few pieces of shell logic, and each must behave well when the input is wrong or when
it runs a second time. A script that creates a user who already exists, or overwrites yesterday's backup, is a script
nobody trusts.

## Objectives

After this lesson you can:

- Process the output of commands such as `df`, `getent` and `systemctl` inside a script (EX200: *Processing output of shell commands within a script*).
- Loop over the lines of an input file and act idempotently on each (*Use looping constructs to process file, command line input*).
- Validate numeric and file arguments and return distinct exit codes (*Conditionally execute code*, *Process script inputs*).
- Organise scripts with functions, send diagnostics to stderr, and schedule them with cron.

## Theory

### Idempotence: safe to run twice

An idempotent script checks the current state before changing it, so a second run changes nothing and reports that.
That is the same idea the grader uses: it inspects state, not your commands.

```bash
#!/bin/bash
# mkaccounts FILE - create every account listed in FILE (one name per line)
[ "$#" -eq 1 ] || { echo "Usage: $0 FILE" >&2; exit 2; }
[ -r "$1" ]    || { echo "cannot read $1" >&2; exit 1; }
while read -r name; do
    [ -z "$name" ] && continue                    # blank line
    case "$name" in \#*) continue ;; esac         # comment line
    if id "$name" &>/dev/null; then
        echo "exists $name"
    else
        useradd -m -s /bin/bash "$name" && echo "created $name"
    fi
done < "$1"
```

Every external command used as a condition (`id`, `getent`, `grep -q`, `systemctl is-active --quiet`) returns an
[[exit-status]], so the script never parses messages meant for humans.

### Processing command output

Many commands have machine-friendly output modes; prefer them to cutting up the human layout:

| Need | Command |
|---|---|
| File system use per mount | `df --output=pcent,target` |
| Account fields | `getent passwd NAME \| cut -d: -f6` |
| Service state | `systemctl is-active UNIT`, `systemctl is-enabled UNIT` |
| Process list | `ps -eo pid,user,%cpu,comm --sort=-%cpu` |
| Package installed? | `rpm -q NAME` (exit status) |

Strip headers with `tail -n +2`, then read the rest line by line. Here the [[pipe]] feeds a `while` loop:

```bash
df --output=pcent,target | tail -n +2 | while read -r pct mnt; do
    pct=${pct%\%}                              # "87%" -> "87"
    [ "$pct" -ge "$limit" ] && echo "$mnt"
done
```

`${var%pattern}` removes the shortest match from the end and `${var#pattern}` from the start - handy for stripping a
`%`, a file extension or a directory prefix without another command. `${var:-default}` substitutes a default when the
variable is empty.

A pipeline runs the `while` loop in a subshell, so variables set inside it are gone afterwards. If you need a result
after the loop (for example "did anything match?"), let the loop print and capture its output:
`hits=$(df … | while …; done)`, then test `[ -n "$hits" ]`.

### Validating input

Numbers deserve a real check, because `[ "abc" -ge 80 ]` is an error, not "false":

```bash
case "$1" in
    ''|*[!0-9]*) echo "THRESHOLD must be a whole number" >&2; exit 2 ;;
esac
```

or with Bash's regex test: `[[ $1 =~ ^[0-9]+$ ]] || exit 2`. For files, distinguish "does not exist" (`-e`), "not a
regular file" (`-f`) and "not readable" (`-r`) when the specification gives each a different code.

### Functions, stderr and exit codes

Functions group repeated logic and can return a status with `return N`:

```bash
die()  { echo "$*" >&2; exit 1; }
log()  { echo "$(date '+%F %T') $*" >> /var/log/backup-etc.log; }
need() { command -v "$1" &>/dev/null || die "missing command: $1"; }
```

Messages for humans go to [[stderr]] (`>&2`); data goes to stdout, so other tools can capture it cleanly. Document
your exit codes at the top of the script, and keep 0 for success, 1 for "the check failed", 2 for "you called me
wrongly" - the convention used by `grep` and `test`.

### Dated files with date

`date +FORMAT` produces names that sort correctly and never collide within a day: `%F` is `YYYY-MM-DD`, `%H%M` hours
and minutes, `%s` seconds since 1970. A backup script that the exam might ask for:

```bash
#!/bin/bash
dest=/var/backups
file="$dest/etc-$(date +%F).tar.gz"
mkdir -p "$dest"
tar -czf "$file" -C / etc 2>/dev/null || { echo "backup failed" >&2; exit 1; }
echo "$file"
```

### Scheduling a script

A script used by cron must not depend on your interactive environment: use absolute paths, set `PATH` at the top if
needed, and redirect output to a log because there is no terminal. `crontab -e` as root, then a line such as
`30 2 * * * /usr/local/bin/backup-etc >> /var/log/backup-etc.log 2>&1`. The scheduling lesson covers cron, at and
timers in depth.

### Building a script step by step: options and exit codes

Start with the job in one line, then add safety around it. The goal below is a log summary tool, `logsum [-n COUNT]
FILE`, that prints the top source addresses of failed logins. Each version adds one idea.

1. **The core pipeline**, hard-coded: `grep 'Failed password' "$1" | grep -o '[0-9]\+\.[0-9]\+\.[0-9]\+\.[0-9]\+' | sort | uniq -c | sort -rn | head -n 3`
2. **An option with `getopts`** (**get** **opt**ion**s**, a shell builtin that parses `-n 5` style options). The option
   string `':n:u:h'` means: options `n` and `u` take a value (the `:` after the letter), `h` does not, and the leading
   `:` turns on quiet mode, where you print your own error messages. In the loop, `$opt` is the letter found,
   `$OPTARG` its value, and after the loop `shift $((OPTIND - 1))` removes the parsed options so `$1` is the first
   real argument.
3. **Input checks with distinct exit codes**: `2` for wrong usage, `1` for a runtime problem such as an unreadable file.
   Error messages go to standard error with `>&2`.

```bash
#!/bin/bash
# logsum [-n COUNT] FILE - top source IPs of failed logins
set -u
usage() { echo "Usage: ${0##*/} [-n COUNT] FILE" >&2; }
count=3
while getopts ':n:h' opt; do
  case $opt in
    n) count=$OPTARG ;;
    h) usage; exit 0 ;;
    :) echo "option -$OPTARG needs a value" >&2; usage; exit 2 ;;
    \?) echo "unknown option -$OPTARG" >&2; usage; exit 2 ;;
  esac
done
shift $((OPTIND - 1))
file=${1:-}
[[ -n $file ]] || { usage; exit 2; }
[[ -r $file ]] || { echo "cannot read $file" >&2; exit 1; }
[[ $count =~ ^[0-9]+$ ]] || { echo "COUNT must be a number" >&2; exit 2; }
grep 'Failed password' "$file" | grep -o '[0-9]\+\.[0-9]\+\.[0-9]\+\.[0-9]\+' | sort | uniq -c | sort -rn | head -n "$count"
```

Running it against a six-line sample log produced these results (the script was run on a real shell):

| Command | Output or message | Exit code |
|---|---|---|
| `logsum app.log` | `3 10.0.0.5` and `1 10.0.0.7` | 0 |
| `logsum -n` | `option -n needs a value` and the usage line | 2 |
| `logsum -x app.log` | `unknown option -x` | 2 |
| `logsum -n abc app.log` | `COUNT must be a number` | 2 |
| `logsum /nope` | `cannot read /nope` | 1 |
| `logsum` | usage line | 2 |

Check the code with `echo $?` right after the command. In an exam, a grader that runs your script usually looks at
its output and its exit status, so keep both predictable.

### Exit-on-error options

`set -e` stops the script at the first failing command, `set -u` treats unset variables as errors, and
`set -o pipefail` makes a pipeline fail if any part fails. They are useful safety nets in long scripts, but they also
interact with `if`, `&&` and `while` in surprising ways; for short exam scripts, explicit checks with `|| exit N` are
clearer and easier to reason about.

A concrete case: with `set -e`, a script that runs `grep -q needle /etc/hostname` and then `echo done` stops at the
`grep` when nothing matches, and the shell exits with status 1 without printing `done`. But `grep -q needle FILE || echo "not found"`
does not stop, because the failure is part of an `||` list and counts as handled. If you want a script to continue after
a command that may legitimately fail, add `|| true` or test it with `if`.

## Visualize

```flow
title: A robust admin script
steps:
  - { title: "Validate", text: "argument count, numbers, readable files - exit 2 on misuse" }
  - { title: "Inspect state", text: "id, getent, rpm -q, systemctl is-active: exit statuses, not text" }
  - { title: "Change only what differs", text: "create the missing user, skip the existing one" }
  - { title: "Report", text: "data to stdout, diagnostics to stderr" }
  - { title: "Return a status", text: "0 ok, 1 check failed, 2 usage" }
```

```layers
title: Where each piece of output goes
layers:
  - { title: "stdout", text: "results another command or the grader will read" }
  - { title: "stderr", text: "usage and error messages for a human" }
  - { title: "exit status", text: "the machine-readable verdict: 0 or a documented code" }
  - { title: "log file", text: "history for scheduled runs, appended with >> … 2>&1" }
```

## Commands

| Task | Command |
|---|---|
| Today's date for a file name | [[cmd:date]] `date +%F` → `2026-10-04` |
| Strip a suffix | `${pct%\%}`, `${file%.conf}` |
| Default value | `${1:-80}` |
| Check that a command exists | `command -v tar` |
| Mount points and use | `df --output=pcent,target \| tail -n +2` |
| Read a file line by line | `while read -r x; do …; done < FILE` |
| Schedule a script | [[cmd:crontab]] `crontab -e` → `30 2 * * * /usr/local/bin/backup-etc` |
| Trace a run | [[cmd:bash]] `bash -x /usr/local/bin/diskuse 80` |

```console
# /usr/local/bin/diskuse 1; echo "exit=$?"
/
/boot
exit=1
# /usr/local/bin/diskuse 100; echo "exit=$?"
exit=0
# /usr/local/bin/diskuse lots; echo "exit=$?"
THRESHOLD must be a whole number
exit=2
```

## Annotated Output

```annotated
command: df --output=pcent,target
output: |
  Use% Mounted on
   14% /
   31% /boot
    0% /dev/shm
notes:
  - { line: 1, text: "A header line - drop it with `tail -n +2` before the loop, or the script tries to compare `Use%` as a number." }
  - { line: 2, text: "Leading spaces and a trailing `%`. `read -r pct mnt` trims the spaces; `${pct%\\%}` removes the percent sign." }
  - { line: 4, text: "Pseudo file systems appear too. Filter with `-x tmpfs -x devtmpfs` if the task concerns only real storage." }
```

## Verify

- Run the script twice; the second run must not fail or duplicate work (`exists NAME` instead of an error).
- Feed it bad input: no arguments, a non-number, a missing file - and check each exit code with `echo $?`.
- Capture stdout alone (`script 2>/dev/null`) and confirm only data remains.
- For scheduled scripts: `crontab -l`, then check the log or the produced file after the job time.

## Common Mistakes

> [!MISTAKE]
> Setting a variable inside `cmd | while …; done` and reading it after the loop: the loop ran in a subshell, so the
> variable is unchanged. Capture the loop's output instead, or redirect the input with `done < <(cmd)`.

- **Comparing `87%` with `-ge`**: strip the `%` first.
- **Parsing `ls` output** for file names: use globs (`for f in /dir/*`) or `find -print0`.
- **Relative paths in scheduled scripts**: cron starts in the home directory with a minimal `PATH`.
- **Overwriting backups**: include the date in the file name, or check `-e` first.
- **Creating users without checking** whether they exist: `useradd` fails and the script stops making sense.

## Why Did This Fail?

```diagnose
symptom: "The script works when run by hand, but the 02:30 cron run produces no backup."
steps:
  - { check: "Did cron start it?", run: "journalctl -u crond --since yesterday | grep backup", look_for: "CMD (/usr/local/bin/backup-etc)" }
  - { check: "What did it print?", run: "tail /var/log/backup-etc.log", look_for: "command not found, Permission denied, or a relative path error" }
  - { check: "Is it executable and absolute?", run: "ls -l /usr/local/bin/backup-etc; crontab -l", look_for: "x bits, full path in the crontab line" }
cause: "The script relied on the interactive environment - a relative path, a command outside cron's PATH, or a missing execute bit."
fix: "Use absolute paths, set PATH at the top if needed, chmod +x, and log output with >> FILE 2>&1."
```

## Exam Focus

> [!EXAM]
> Write the smallest script that meets every stated rule: names, outputs and exit codes. Then test the happy path and
> each error path, and run it twice. If a task asks you to *run* the script too (for example to create the accounts),
> do it and verify the result with `id` or `ls`.

- Output text is often compared exactly - no extra words, no extra blank lines.
- A required schedule is graded from `crontab -l -u USER` or the timer state.

## Lab

Build an account loader, a disk-usage reporter and a dated backup script, then schedule the backup - with only the
specification to work from.

::lab[SCRIPT-02]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[SCRIPT-03]

## Quiz

::quiz

## Summary

- Check state before changing it: scripts must be safe to run twice.
- Prefer exit statuses and machine-friendly output (`df --output`, `getent`, `rpm -q`) over parsing prose.
- Validate numbers with `case`/`[[ =~ ]]`; distinguish usage errors (2) from failed checks (1).
- stdout for data, stderr for messages; functions for repeated logic.
- `date +%F` for dated names; absolute paths and logging for cron.

## Cheat Sheet

```bash
die() { echo "$*" >&2; exit 1; }
case "$1" in ''|*[!0-9]*) die "need a number" ;; esac
[[ $1 =~ ^[0-9]+$ ]] || exit 2
while read -r name; do [ -z "$name" ] && continue; id "$name" &>/dev/null || useradd -m "$name"; done < FILE
df --output=pcent,target | tail -n +2 | while read -r p m; do [ "${p%\%}" -ge "$lim" ] && echo "$m"; done
out=$(cmd) ; [ -n "$out" ] && exit 1
file=/var/backups/etc-$(date +%F).tar.gz ; tar -czf "$file" -C / etc
crontab -e   # 30 2 * * * /usr/local/bin/backup-etc >> /var/log/backup-etc.log 2>&1
```
