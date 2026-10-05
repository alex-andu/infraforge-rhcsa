---
id: shell
title: Shell scripting
summary: The Bash you need for administration scripts - arguments, tests, if and case, for and while loops, command substitution, exit codes - with ready-to-adapt patterns and the debugging switches.
order: 12
modules: [scripting]
objectives: [SCRIPT-01, SCRIPT-02, SCRIPT-03, SCRIPT-04]
commands: [bash, test, date, grep, cut, awk, crontab, chmod]
---

## Do it

### Skeleton

```bash
#!/bin/bash
# /usr/local/bin/userinfo - show account details for each user name given
if [ "$#" -lt 1 ]; then
    echo "Usage: $0 USER..." >&2
    exit 2
fi
for u in "$@"; do
    if id "$u" &>/dev/null; then
        echo "$u: $(getent passwd "$u" | cut -d: -f7)"
    else
        echo "$u: no such user" >&2
    fi
done
```

```bash
chmod 755 /usr/local/bin/userinfo     # executable, and in PATH for everyone
bash -n /usr/local/bin/userinfo       # syntax check, no output = OK
userinfo root maria; echo "exit=$?"
```

### Arguments and special variables

| Item | Meaning |
|---|---|
| `$0` | the script name as it was called |
| `$1` ... `$9`, `${10}` | positional arguments |
| `$#` | number of arguments |
| `"$@"` | all arguments, each one a separate word (use this in loops) |
| `$?` | exit status of the last command (0 = success) |
| `$$` | PID of the script |
| `shift` | drop `$1`, move the rest down |
| `${1:-/var/log}` | `$1`, or a default when empty |

### Tests

| Test | True when |
|---|---|
| `[ -e F ]` `[ -f F ]` `[ -d F ]` | exists / regular file / directory |
| `[ -r F ]` `[ -w F ]` `[ -x F ]` `[ -s F ]` | readable / writable / executable / not empty |
| `[ -z "$s" ]` `[ -n "$s" ]` | string empty / not empty |
| `[ "$a" = "$b" ]` `[ "$a" != "$b" ]` | strings equal / different |
| `[ "$n" -eq 5 ]` `-ne -lt -le -gt -ge` | integer comparisons |
| `[ ! -d D ]` | negation |
| `[[ $1 =~ ^[0-9]+$ ]]` | regex match (bash `[[ ]]` only) |
| `cmd && echo ok \|\| echo fail` | run on success / on failure |
| `if grep -q 'pattern' file; then` | any command's exit status works as a test |

### if and case

```bash
if [ -f "$1" ]; then
    echo "file"
elif [ -d "$1" ]; then
    echo "directory"
else
    echo "missing" >&2; exit 1
fi

case "$1" in
    start|begin) echo "starting" ;;
    stop)        echo "stopping" ;;
    *)           echo "Usage: $0 start|stop" >&2; exit 2 ;;
esac
```

### Loops

```bash
for f in /etc/*.conf; do echo "$f"; done              # files (glob)
for i in {1..5}; do echo "host$i"; done               # sequence ($(seq 1 5) also works)
for u in $(awk -F: '$3 >= 1000 {print $1}' /etc/passwd); do echo "$u"; done   # command output, one word each
while read -r user shell; do                          # lines of a file, split into fields
    echo "$user uses $shell"
done < /root/users.txt
count=0
while [ "$count" -lt 3 ]; do count=$((count + 1)); done   # counter
```

### Use command output

| Task | Syntax |
|---|---|
| Store output | `today=$(date +%F)` |
| Count something | `n=$(grep -c '^maria' /etc/passwd)` |
| Arithmetic | `total=$(( a + b )); echo $(( 10 / 3 ))` |
| Output in a file name | `tar -czf "/root/etc-$(date +%F).tar.gz" -C / etc` |
| Act on success silently | `if id "$u" &>/dev/null; then ...` |
| Errors to stderr / exit code | `echo "error" >&2; exit 1` |
| Formatted output | `printf '%-10s %5d\n' "$name" "$size"` |

### Patterns worth knowing

```bash
# Create users from a file, skip empty lines and existing users
while read -r name; do
    [ -z "$name" ] && continue
    id "$name" &>/dev/null || useradd -m "$name"
done < /root/newusers.txt

# Report mount points above a threshold given as $1 (default 80)
limit=${1:-80}
df --output=pcent,target | tail -n +2 | while read -r pct mnt; do
    [ "${pct%\%}" -ge "$limit" ] && echo "$mnt ${pct}"
done

# Find files of a user and copy them, keeping attributes
mkdir -p /root/found
find / -xdev -user "$1" -type f -exec cp -p {} /root/found/ \; 2>/dev/null
```

## Verify

| Check | Command | Look for |
|---|---|---|
| Shebang and mode | `head -1 /usr/local/bin/userinfo; ls -l /usr/local/bin/userinfo` | `#!/bin/bash`, `-rwxr-xr-x` |
| Syntax | `bash -n /usr/local/bin/userinfo` | no output |
| Trace each step | `bash -x /usr/local/bin/userinfo maria` | `+` lines with expanded values |
| No arguments | `userinfo; echo $?` | usage message on stderr, the exit code the task asks for |
| stdout vs stderr | `userinfo nosuchuser 2>/dev/null` | nothing printed if the error went to stderr |
| Windows line endings | `cat -A /usr/local/bin/userinfo \| head -3` | no `^M$` at line ends |
| Runs as the intended user | `su - maria -c '/usr/local/bin/userinfo maria'` | same result as for root |

## Make it persistent

- Store scripts where the task says; otherwise `/usr/local/bin/` (in everyone's `PATH`) or `/root/bin/`.
- Executable bit plus shebang: `chmod 755 script`, first line `#!/bin/bash`.
- Variables set inside a script vanish when it ends; a script cannot change its caller's directory or variables (unless sourced with `.`).
- Scheduled runs: a crontab line or a systemd timer; use absolute paths there (cron's `PATH` is minimal).

## Traps

- Unquoted variables: `[ $1 = x ]` breaks when `$1` is empty or has spaces. Always `"$1"`, `"$@"`, `"$var"`.
- Missing spaces: `[ "$a"="$b" ]` is always true and `["$a" = "$b"]` is not a command. Spaces inside `[ ]` and around `=`.
- `=` compares strings, `-eq` integers; `>` inside `[ ]` is a redirection that creates a file.
- `var = value` runs a command named `var`; assignment is `var=value` (no spaces).
- `for line in $(cat file)` splits on spaces, not lines. Use `while read -r line; do ...; done < file`.
- CRLF line endings from another editor: `bad interpreter: /bin/bash^M`. Fix with `sed -i 's/\r$//' script`.
- Forgot `chmod +x`: `Permission denied`; or not in `PATH`: `command not found` - call it with its full path.
- Errors printed to stdout and wrong exit codes: graders check both. `>&2` and an explicit `exit N`.
- `$10` is `$1` followed by `0`: write `${10}`.

## Where to look

- Man pages: `bash(1)` (sections CONDITIONAL EXPRESSIONS, Compound Commands, Special Parameters), `test(1)`, `date(1)` (format codes), `printf(1)`.
- Built-in help: `help test`, `help for`, `help case`, `help read`, `help if`.
- Examples on the system: `/etc/profile`, `/etc/bashrc`, `/etc/profile.d/*.sh`.
- Glossary: [[exit-status]], [[command-substitution]], [[quoting]], [[environment-variable]], [[path-variable]], [[glob]].
- Commands: [[cmd:bash]], [[cmd:test]], [[cmd:date]], [[cmd:grep]], [[cmd:cut]], [[cmd:awk]], [[cmd:crontab]].
- Lessons: [Writing Bash scripts](/learn/scripting-basics), [Practical administration scripts](/learn/scripting-automation).

::lab[SCRIPT-03]

::lab[SCRIPT-01]

::lab[SCRIPT-02]

::lab[SCRIPT-04]
