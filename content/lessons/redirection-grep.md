---
id: redirection-grep
title: Redirection, pipes and grep
module: tools
minutes: 45
level: foundation
summary: Control where a command's input, output and errors go, chain commands with pipes, and search text precisely with grep and basic and extended regular expressions.
objectives: [TOOLS-02, TOOLS-03]
skills: [redirection, grep-regex]
commands: [grep, tee, wc]
labs: [TOOL-02, TOOL-04]
terms: [stdin, stdout, stderr, file-descriptor, pipe, regex, bre, ere, exit-status]
related: [text-processing, shell-basics, scripting-basics]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "GNU Bash manual: Redirections", url: "https://www.gnu.org/software/bash/manual/html_node/Redirections.html" }
  - { title: "GNU grep manual", url: "https://www.gnu.org/software/grep/manual/grep.html" }
  - { title: "regex(7) manual page", url: "https://man7.org/linux/man-pages/man7/regex.7.html" }
---

## Introduction

Administration is largely a matter of asking the system questions and reading the answers: which users have a login
shell, which lines of a configuration file are active, which log entries mention a failed service. The answers arrive as
text, and the shell gives you two powerful tools to handle that text: **redirection**, which decides where a command reads
from and writes to, and **pipes**, which feed one command's output into the next. Together with `grep` and regular
expressions they turn a wall of output into the three lines you actually need - and into a file a grader can check.

## Objectives

After this lesson you can:

- Redirect standard output, standard error and standard input, append instead of overwrite, and merge or discard streams (EX200: *Use input-output redirection (>, >>, |, 2>, etc.)*).
- Build pipelines and save intermediate results with `tee`.
- Search files and command output with grep, using its key options (`-i -v -n -c -l -r -w -E -o`) (EX200: *Use grep and regular expressions to analyze text*).
- Write basic and extended regular expressions with anchors, character classes, repetition and alternation.

## Theory

### Three standard streams

Every process starts with three open [[file-descriptor|file descriptors]]:

| FD | Name | Default |
|---|---|---|
| 0 | [[stdin]] - standard input | keyboard |
| 1 | [[stdout]] - standard output | terminal |
| 2 | [[stderr]] - standard error | terminal |

Normal results go to stdout, error messages and diagnostics to stderr. Because both appear on the terminal you
normally cannot tell them apart - until you redirect one of them.

### Redirection operators

| Operator | Effect |
|---|---|
| `> file` | stdout to file, **truncating** it first (creates it if missing) |
| `>> file` | stdout appended to file |
| `2> file` | stderr to file |
| `2>> file` | stderr appended |
| `&> file` or `> file 2>&1` | both stdout and stderr to file |
| `2>&1` | make FD 2 point where FD 1 currently points |
| `< file` | stdin from file |
| `<<'EOF'` … `EOF` | here-document: stdin from the following lines |
| `<<< "text"` | here-string: stdin from one string |
| `> /dev/null` | discard |

The shell sets up redirections **before** starting the command, and **left to right**. Two consequences:

1. `sort file > file` empties `file` before `sort` reads it. Write to a new file and rename it.
2. Order matters for `2>&1`. `cmd > out 2>&1` sends both streams to `out` (FD 1 is pointed at the file, then FD 2
   copies FD 1). `cmd 2>&1 > out` sends only stdout to the file; stderr still goes to the terminal, because FD 2
   copied FD 1 while it was still the terminal.

### Pipes

`cmd1 | cmd2` connects cmd1's stdout to cmd2's stdin through a [[pipe]]. Both run at the same time. Only stdout goes
through the pipe; errors still appear on the terminal unless you add `2>&1` (or use `|&`). Pipelines are read left to
right as a series of filters:

```console
$ getent passwd | grep -v nologin | cut -d: -f1,7 | sort
alex:/bin/bash
maria:/bin/bash
root:/bin/bash
sync:/bin/sync
```

`tee FILE` copies its input to a file *and* to stdout, so you can save an intermediate result and keep going:
`journalctl -u sshd | tee /root/sshd.log | grep -c Failed`. `tee -a` appends. `tee` is also how you write to a file
that needs root from a non-root shell: `echo 'line' | sudo tee -a /etc/hosts` (a plain `sudo echo … >> file` fails
because the redirection is done by *your* shell, not by sudo).

### Exit status

Every command finishes with an [[exit-status]]: 0 means success, anything else failure. `echo $?` shows the last
one. grep uses it meaningfully: 0 = a line matched, 1 = no match, 2 = an error (for example a missing file). That is
why `grep -q pattern file && echo found` works, and why scripts can branch on grep.

### grep

`grep PATTERN [FILE...]` prints the lines that match. The options you will use constantly:

| Option | Meaning |
|---|---|
| `-i` | ignore case |
| `-v` | invert: lines that do **not** match |
| `-n` | prefix line numbers |
| `-c` | count matching lines |
| `-l` | list only file names with a match |
| `-r` / `-R` | search directories recursively |
| `-w` | match whole words only |
| `-x` | the whole line must match |
| `-o` | print only the matching part |
| `-E` | extended regular expressions |
| `-F` | fixed string, no regex |
| `-A N`, `-B N`, `-C N` | N lines of context after / before / around |
| `-e PAT` | add a pattern (several `-e` = OR) |

Always quote the pattern in single quotes so the shell does not interpret `*`, `$` or `|`.

### Regular expressions

A [[regex|regular expression]] describes a set of strings. grep uses [[bre|basic regular expressions]] (BRE) by default
and [[ere|extended ones]] (ERE) with `-E`. The building blocks:

| Element | Meaning | Example |
|---|---|---|
| `.` | any single character | `r..t` matches root, rust |
| `^` | start of line | `^#` comment lines |
| `$` | end of line | `bash$` |
| `[abc]`, `[a-z]` | one character from a set | `[0-9]` |
| `[^abc]` | one character not in the set | `[^#]` |
| `[[:digit:]]`, `[[:space:]]`, `[[:alpha:]]` | POSIX classes | |
| `*` | previous item 0 or more times | `ab*` |
| `+` (ERE) / `\+` (BRE) | 1 or more | `[0-9]+` |
| `?` (ERE) | 0 or 1 | `colou?r` |
| `{n,m}` (ERE) | n to m times | `[0-9]{3}` |
| `\|` in BRE, `|` in ERE | alternation | `-E 'error|fail'` |
| `( )` (ERE) | group | `-E '^(root|admin):'` |
| `\b` / `\<` `\>` | word boundary | `'\<root\>'` |

Two classic idioms: `grep -v '^#' file | grep -v '^$'` (or `grep -Ev '^(#|$)'`) shows only the active lines of a
configuration file, and `grep -E '^[^:]+:[^:]*:0:'` finds accounts with UID 0.

Regex and globs look similar but are different languages: in a glob `*` means "any string"; in a regex it means
"repeat the previous item". `.*` is the regex for "any string".

## Visualize

```flow
title: Where the streams go
steps:
  - { title: "cmd > out 2> err", text: "results in out, errors in err" }
  - { title: "cmd &> all", text: "both in one file" }
  - { title: "cmd 2>/dev/null", text: "hide errors (e.g. find on /)" }
  - { title: "cmd | grep x", text: "only stdout is filtered" }
  - { title: "cmd |& grep x", text: "stdout and stderr filtered" }
```

```layers
title: Reading a regular expression
layers:
  - { title: "^[^:]+:", text: "anchor, then one or more non-colon characters (a user name), then a colon" }
  - { title: "[^:]*:", text: "password field (any non-colon run), colon" }
  - { title: "0:", text: "the UID field must be exactly 0" }
```

## Commands

| Task | Command |
|---|---|
| Save output, overwrite | `ss -tlnp > /root/listening.txt` |
| Append | `date >> /root/log.txt` |
| Errors only to a file | `find / -name '*.repo' 2> /root/find-errors.txt` |
| Discard errors | `find / -user maria 2>/dev/null` |
| Everything to one file | `dnf check-update &> /root/updates.txt` |
| Save and continue | [[cmd:tee]] `getent passwd \| tee /root/users.txt \| wc -l` |
| Count lines | [[cmd:wc]] `wc -l /etc/passwd` |
| Active configuration lines | [[cmd:grep]] `grep -Ev '^(#\|$)' /etc/chrony.conf` |
| Recursively list files containing a word | `grep -rl 'PermitRootLogin' /etc/ssh/` |
| Count failures | `journalctl -u sshd --no-pager \| grep -c 'Failed password'` |
| Context around a match | `grep -n -A2 -B2 'error' /var/log/messages` |

```console
# find /etc -name '*.conf' -newer /etc/hostname > /root/recent.txt 2> /root/errors.txt
# wc -l /root/recent.txt /root/errors.txt
  37 /root/recent.txt
   0 /root/errors.txt
  37 total
# grep -E '^(root|maria):' /etc/passwd
root:x:0:0:root:/root:/bin/bash
maria:x:2001:2001:Maria Lopez:/home/maria:/bin/bash
# grep -q '^maria:' /etc/passwd; echo $?
0
```

## Annotated Output

```annotated
command: grep -n -i -E 'error|fail' /var/log/messages | head -3
output: |
  1184:Oct  4 10:05:01 servera systemd[1]: inventory-agent.service: Failed with result 'exit-code'.
  1185:Oct  4 10:05:01 servera systemd[1]: Failed to start inventory-agent.service - Inventory agent.
  1201:Oct  4 10:06:12 servera sshd[2210]: error: kex_exchange_identification: Connection closed by remote host
notes:
  - { line: 1, text: "`-n` prefixes the line number (1184:). `-i` made `Failed` match the lowercase pattern `fail`." }
  - { line: 2, text: "One event often produces several lines. The first error (line 1184) usually explains the rest; read from the top." }
  - { line: 3, text: "`error:` matched literally. Use `-w` if you want `error` but not `errors` or `terror`." }
```

## Verify

- `wc -l FILE` and `head FILE` after writing a result file: is it empty, truncated, or polluted with error messages?
- `cat -A FILE` shows hidden characters (`$` at line ends, `^I` for tabs) when a match unexpectedly fails.
- `grep -c` gives a quick count to compare with what you expect; `echo $?` tells you whether grep matched at all.
- When a task asks for "the lines from X that …", compare your file with a second, independent command.

## Common Mistakes

> [!MISTAKE]
> `sort users.txt > users.txt` - the shell truncates the file before sort reads it, and the result is an empty file.

- **`2>&1` in the wrong place**: `cmd 2>&1 > file` leaves errors on the terminal.
- **Unquoted patterns**: `grep error|fail` is a pipe to a command named `fail`; `grep *.conf` may be expanded by the shell.
- **Using BRE syntax with -E or vice versa**: `grep 'a|b'` searches for the literal text `a|b`.
- **`sudo echo x >> /etc/file`** fails: the redirection runs in your shell. Use `| sudo tee -a`.
- **Including error messages in a result file**: `find / … > out` still prints "Permission denied" on the terminal, but
  `&> out` would mix them into the result. Send them to `/dev/null` explicitly.

## Why Did This Fail?

```diagnose
symptom: "A result file that should list matching lines is empty, although grep on the terminal shows matches."
steps:
  - { check: "Was the input file the output file?", run: "history | tail", look_for: "grep … file > file or sort file > file" }
  - { check: "Did the output go somewhere else?", run: "ls -l /root/*.txt", look_for: "a differently named file" }
  - { check: "Did grep match at all in the saved run?", run: "grep -c PATTERN SOURCE; echo $?", look_for: "count > 0, exit 0" }
cause: "The redirection truncated the source before the command read it (or wrote to another path)."
fix: "Write to a new file, then compare and rename: grep PATTERN src > /tmp/out && mv /tmp/out dst."
```

## Exam Focus

> [!EXAM]
> Tasks such as "find all lines in /usr/share/dict/words containing … and save them to /root/lines" are graded by
> comparing your file with the expected output. Get the pattern right on the terminal first, check the count with
> `wc -l`, then add `> /root/lines`. Do not let error messages or extra headers into the file.

- "Save the output of X to Y" → `X > Y`; "append" → `>>`; "also the errors" → `&>`.
- Prefer `grep -E` for anything with `|`, `+`, `?`, `{}` or groups.

## Lab

Extract information from logs and configuration files into result files that are checked line by line.

::lab[TOOL-02]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[TOOL-04]

## Quiz

::quiz

## Summary

- stdin 0, stdout 1, stderr 2; `>` truncates, `>>` appends, `2>` errors, `&>` both, `2>&1` duplicates.
- Redirections are processed left to right before the command runs.
- Pipes connect stdout to stdin; `tee` saves a copy; `|&` includes stderr.
- grep's exit status (0/1/2) is usable in scripts; `-v -i -n -c -l -r -w -E -o` cover most needs.
- `^ $ . [] * + ? {} | ()` are the regex building blocks; quote patterns in single quotes.

## Cheat Sheet

```bash
cmd > f ; cmd >> f ; cmd 2> e ; cmd &> all ; cmd > f 2>&1 ; cmd 2>/dev/null
cmd < input ; cmd <<'EOF' ... EOF ; cmd <<< "text"
a | b | c ; a |& b ; a | tee f | b ; echo x | sudo tee -a /etc/f
echo $?                               # 0 ok, else failure
grep -i -v -n -c -l -r -w -x -o -E -F -A2 -B2 -C2 'PATTERN' FILE
grep -Ev '^(#|$)' FILE                # active config lines
grep -E '^(root|admin):' /etc/passwd
^ $ . [abc] [^abc] [[:digit:]] * + ? {n,m} | ( ) \< \>
wc -l f ; cat -A f
```
