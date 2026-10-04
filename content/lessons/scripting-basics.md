---
id: scripting-basics
title: Writing Bash scripts
module: scripting
minutes: 50
level: intermediate
summary: Write executable Bash scripts that read positional arguments, test conditions with if and test, loop over files, arguments and command output, use command substitution, and return meaningful exit codes.
objectives: [SCRIPT-01, SCRIPT-02, SCRIPT-03, SCRIPT-04]
skills: [shell-scripting]
commands: [bash, test]
labs: [SCRIPT-01, SCRIPT-03, SCRIPT-04]
terms: [exit-status, command-substitution, quoting, environment-variable, path-variable]
related: [shell-basics, redirection-grep, text-processing, scripting-automation]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "GNU Bash reference manual", url: "https://www.gnu.org/software/bash/manual/bash.html" }
  - { title: "test(1) manual page", url: "https://man7.org/linux/man-pages/man1/test.1.html" }
---

## Introduction

A shell script is a text file full of the commands you already type, plus a little logic: run this only if that
file exists, repeat this for every user in a list, stop with an error if the argument is missing. The RHCSA exam asks
for exactly this level - small, correct scripts that take arguments, make decisions, loop, and use the output of other
commands. Nothing here needs a programming background; what it needs is precision, because the grader runs your script
with its own arguments and compares what it prints and the exit code it returns.

## Objectives

After this lesson you can:

- Create an executable script with a shebang and run it by path (EX200: *Create simple shell scripts*).
- Read positional parameters `$1`, `$2`, `$#`, `$@` and validate them (*Process script inputs*).
- Make decisions with `if`, `test`, `[ ]`, `[[ ]]`, `&&` and `||` (*Conditionally execute code*).
- Loop with `for` and `while` over arguments, files and command output (*Use looping constructs*).
- Capture command output with `$( )` and act on exit statuses (*Processing output of shell commands within a script*).

## Theory

### Anatomy of a script

```bash
#!/bin/bash
# report-user.sh - print basic facts about one account
user="$1"
if [ -z "$user" ]; then
    echo "Usage: $0 USER" >&2
    exit 2
fi
getent passwd "$user" > /dev/null || { echo "No such user: $user" >&2; exit 1; }
echo "$user has UID $(id -u "$user") and home $(getent passwd "$user" | cut -d: -f6)"
```

- **Shebang** (`#!/bin/bash`) on the first line: the kernel uses it to choose the interpreter. Without it the script
  runs in whatever shell happens to launch it, and Bash-only syntax such as `[[ ]]` may fail.
- **Executable bit**: `chmod +x script.sh` (or `chmod 755`). A grader that runs `/usr/local/bin/report-user.sh`
  directly fails with "Permission denied" without it.
- **Location**: run it with a path (`./script.sh`, `/root/bin/script.sh`) or put it in a directory listed in
  [[path-variable]] such as `/usr/local/bin`. A task that says "users must be able to run `report-user`" means a
  file with exactly that name in a PATH directory.

### Variables and quoting

Assign without spaces: `name=value`. Read with `$name` or `${name}`. Always double-quote expansions - `"$1"`,
`"$file"` - so that empty values and names with spaces stay one argument. Single quotes keep everything literal
([[quoting]]). Variables are local to the script unless exported as an [[environment-variable]].

Special parameters you will use constantly:

| Parameter | Meaning |
|---|---|
| `$0` | The script's name as it was called |
| `$1` … `$9`, `${10}` | Positional arguments |
| `$#` | Number of arguments |
| `"$@"` | All arguments, each as a separate word (use this in loops) |
| `$?` | [[exit-status]] of the last command |
| `$$` | PID of the script (handy for temporary file names) |

`shift` drops `$1` and moves the rest down, which is useful when the first argument is a mode and the rest are names.

### Exit statuses drive everything

Every command returns 0 for success and 1–255 for failure. `if`, `&&`, `||` and `while` all act on that number, not
on printed text. Your script should do the same for its callers: `exit 0` when it worked, a non-zero code when it did
not. If the script ends without `exit`, its status is the status of the last command that ran - which is why a script
ending with `echo` always "succeeds". When a task specifies an exit code ("exit with status 3 if the file is
missing"), the grader checks it.

### Conditions: test, [ ] and [[ ]]

`test EXPR` and `[ EXPR ]` are the same command; the spaces inside the brackets are mandatory because `[` is a
command name and `]` its last argument. `[[ ]]` is the Bash keyword version: no word splitting inside, and it adds
pattern (`==`) and regex (`=~`) matching.

| Test | True when |
|---|---|
| `-e F` / `-f F` / `-d F` | F exists / is a regular file / is a directory |
| `-r F` / `-w F` / `-x F` | readable / writable / executable by the caller |
| `-s F` | F exists and is not empty |
| `-z S` / `-n S` | string is empty / not empty |
| `S1 = S2` / `S1 != S2` | strings equal / differ |
| `N1 -eq N2`, `-ne`, `-lt`, `-le`, `-gt`, `-ge` | integer comparisons |
| `! EXPR` | negation |

```bash
if [ "$#" -ne 1 ]; then
    echo "Usage: $0 FILE" >&2; exit 2
elif [ ! -f "$1" ]; then
    echo "missing" ; exit 1
else
    wc -l < "$1"
fi
```

`case` is clearer than a chain of `elif` when you compare one value against several fixed words:

```bash
case "$1" in
    start|begin) echo "starting" ;;
    stop)        echo "stopping" ;;
    *)           echo "Usage: $0 start|stop" >&2; exit 2 ;;
esac
```

For one-line decisions, `&&` runs the next command only on success and `||` only on failure:
`mkdir -p /backup && cp -a /etc/hosts /backup/` or `grep -q "^$u:" /etc/passwd || echo "no $u"`.

### Loops

`for` iterates over a list of words:

```bash
for user in "$@"; do             # every argument
    id "$user" &>/dev/null && echo "$user exists" || echo "$user missing"
done

for f in /etc/*.conf; do         # every matching file (a glob)
    [ -f "$f" ] && echo "$f: $(wc -l < "$f") lines"
done

for i in {1..5}; do echo "server$i"; done   # a sequence
```

`while` repeats while a command succeeds. Combined with `read`, it processes input line by line - the safe way to
handle a file of names, because each line stays intact even when it contains spaces:

```bash
while read -r name; do
    [ -z "$name" ] && continue          # skip blank lines
    useradd "$name"
done < /root/newusers.txt
```

`break` leaves a loop, `continue` skips to the next iteration.

### Using command output

[[command-substitution]] `$(command)` inserts the output of a command:

```bash
count=$(grep -c . /etc/passwd)
today=$(date +%F)
echo "There are $count accounts on $(hostname) on $today"
```

Loop over command output with `for x in $(command)` only when the items cannot contain spaces (user names, package
names). Otherwise pipe into `while read -r`. To test whether a command found something, use its exit status instead
of capturing output: `if grep -q pattern file; then …`.

Arithmetic uses `$(( ))`: `total=$(( total + size ))`. Bash arithmetic is integer only.

### Debugging

Run `bash -n script.sh` to check syntax without running it, and `bash -x script.sh arg` to print every command after
expansion - the fastest way to see why a condition went the wrong way. Read error messages with their line numbers:
`line 7: [: missing ']'` means a missing space before `]`.

## Visualize

```flow
title: How the grader runs your script
steps:
  - { title: "Find it", text: "Exact path and name from the task, executable bit set" }
  - { title: "Run with arguments", text: "/usr/local/bin/script.sh arg1 arg2 (and with no arguments)" }
  - { title: "Capture stdout", text: "Compared with the expected text or pattern" }
  - { title: "Capture the exit code", text: "0 on success, the specified code on each error" }
```

```layers
title: What a script line goes through
layers:
  - { title: "Expansion", text: "variables, $( ), $(( )), globs - quoted text stays one word" }
  - { title: "Redirection", text: "> >> 2> < | set up before the command starts" }
  - { title: "Execution", text: "builtin, function or program found through PATH" }
  - { title: "Exit status", text: "stored in $? and used by if, &&, ||, while" }
```

## Commands

| Task | Command |
|---|---|
| Make a script executable | `chmod +x /usr/local/bin/backup.sh` |
| Check syntax only | `bash -n script.sh` |
| Trace execution | `bash -x script.sh arg1` |
| Run a test on its own | [[cmd:test]] `test -d /srv && echo yes`, `[ -f /etc/hosts ]; echo $?` |
| See the last exit status | `echo $?` |
| Count arguments | `echo "$#"` inside the script |
| Capture output | `n=$(wc -l < /etc/passwd)` |
| Run with Bash explicitly | [[cmd:bash]] `bash script.sh` |

```console
# cat > /usr/local/bin/countlines <<'EOF'
#!/bin/bash
[ "$#" -eq 1 ] || { echo "Usage: countlines FILE" >&2; exit 2; }
[ -f "$1" ] || { echo "No such file: $1" >&2; exit 1; }
wc -l < "$1"
EOF
# chmod +x /usr/local/bin/countlines
# countlines /etc/hosts; echo "exit=$?"
2
exit=0
# countlines /nope; echo "exit=$?"
No such file: /nope
exit=1
```

## Annotated Output

```annotated
command: bash -x /usr/local/bin/countlines /etc/hosts
output: |
  + '[' 1 -eq 1 ']'
  + '[' -f /etc/hosts ']'
  + wc -l
  2
notes:
  - { line: 1, text: "Each `+` line is a command after expansion: `$#` became `1`, so the usage test passed." }
  - { line: 2, text: "`$1` was expanded to `/etc/hosts`. If it had been empty and unquoted you would see `'[' -f ']'` - always true, a classic bug." }
  - { line: 3, text: "The input redirection is not shown in the trace, only the command itself." }
  - { line: 4, text: "Normal output is printed as usual, mixed with the trace on the terminal (the trace goes to stderr)." }
```

## Verify

- `ls -l SCRIPT` shows the `x` bit, and `head -1 SCRIPT` shows `#!/bin/bash`.
- Run the script exactly as the task describes, with valid arguments, with none and with a bad one; check `echo $?` after each.
- Compare the output text character by character with the requirement (spaces, case and punctuation count).
- If the script must work for another user, test it with `su - user -c '/path/script arg'`.

## Common Mistakes

> [!MISTAKE]
> Unquoted variables in tests: `[ -f $1 ]` with no argument becomes `[ -f ]`, which is **true**. Write `[ -f "$1" ]`
> and test the no-argument case explicitly with `$#`.

- **Missing spaces** around `[`, `]` and operators: `[$x -eq 1]` is a "command not found" error.
- **`=` with spaces in assignments**: `count = 5` runs a command named `count`. Assignments have no spaces.
- **Using `-eq` for strings or `=` for numbers**: `[ "$a" -eq "yes" ]` is an integer error.
- **Printing an error but exiting 0**: the grader checks the exit code, not only the message.
- **Windows line endings** in a script pasted from elsewhere: `/bin/bash^M: bad interpreter`. Check with `cat -A`.
- **Forgetting `chmod +x`** or saving the script under a different name or path than requested.

## Why Did This Fail?

```diagnose
symptom: "The script prints the right text, but the lab check says run 2 (no args): exit 0, expected exit 2."
steps:
  - { check: "Run it without arguments and look at the status", run: "/usr/local/bin/script.sh; echo $?", look_for: "0 after the usage message" }
  - { check: "Look at the usage branch", run: "grep -n -A3 'Usage' /usr/local/bin/script.sh", look_for: "echo without a following exit 2" }
cause: "The usage message is printed but the script continues (or ends with echo), so its status is the last command's: 0."
fix: "Add exit 2 right after the usage message, in the same branch: { echo 'Usage: …' >&2; exit 2; }"
```

## Exam Focus

> [!EXAM]
> Follow the task literally: script path and name, argument order, exact output text and exit codes. Make it executable,
> then run every case the task describes - including the error cases - and look at `$?` each time.

- Prefer simple, readable Bash: `if [ … ]; then … fi`, `for x in "$@"`, `while read -r line`.
- Use `getent passwd`, `id`, `grep -q` and `test` for checks instead of parsing human-oriented output.
- Scripts persist across reboots by nature; what the grader re-runs after a reboot is the same file.

## Lab

Write three scripts that take arguments, test conditions and loop over input, then let the grader run them with its own
test cases.

::lab[SCRIPT-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[SCRIPT-03]

::lab[SCRIPT-04]

## Quiz

::quiz

## Summary

- A script needs a shebang, the executable bit, and the exact path the task requests.
- Quote every expansion; read inputs from `$1`, `$#` and `"$@"`.
- `if`, `&&`, `||` and `while` act on exit statuses; return your own with `exit N`.
- `[ ]`/`test` compare files, strings (`=`) and integers (`-eq`); `[[ ]]` adds patterns and regexes.
- `for` loops over words and globs; `while read -r` loops over lines.
- `$( )` captures output, `$(( ))` does integer arithmetic; `bash -x` shows what really ran.

## Cheat Sheet

```bash
#!/bin/bash
[ "$#" -ge 1 ] || { echo "Usage: $0 ARG..." >&2; exit 2; }
if [ -f "$1" ]; then …; elif [ -d "$1" ]; then …; else …; fi
case "$1" in a|b) … ;; *) … ;; esac
for x in "$@"; do …; done ; for f in /dir/*; do …; done ; for i in {1..3}; do …; done
while read -r line; do …; done < FILE
n=$(command) ; total=$(( a + b )) ; grep -q PAT FILE && echo found
test: -e -f -d -r -w -x -s -z -n  =  !=  -eq -ne -lt -le -gt -ge
bash -n script ; bash -x script args ; echo $?
```
