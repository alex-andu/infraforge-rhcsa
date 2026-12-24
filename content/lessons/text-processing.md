---
id: text-processing
title: Text processing and finding files
module: tools
minutes: 45
level: foundation
summary: Turn command output and configuration files into exactly the answer you need with cut, sort, uniq, tr, wc, head and tail, and find files by name, owner, size, time and permissions with find.
objectives: [TOOLS-02, TOOLS-08, TOOLS-03]
skills: [redirection, files, grep-regex]
commands: [cut, sort, uniq, tr, wc, head, tail, find, locate]
labs: [TOOL-02, TOOL-04, TOOL-07]
terms: [pipe, field-delimiter, command-substitution]
related: [redirection-grep, files-and-links, scripting-basics]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "GNU coreutils manual", url: "https://www.gnu.org/software/coreutils/manual/coreutils.html" }
  - { title: "GNU findutils manual", url: "https://www.gnu.org/software/findutils/manual/html_mono/find.html" }
  - { title: "find(1) manual page", url: "https://man7.org/linux/man-pages/man1/find.1.html" }
---

## Introduction

grep selects lines. Most real questions need more: *which shells are in use and how often*, *the ten largest files
under /var*, *every file owned by a user who has left*, *the user names only, sorted, without duplicates*. The small
Unix filters - `cut`, `sort`, `uniq`, `tr`, `wc`, `head`, `tail` - each do one thing, and pipelines combine them into
precise answers. `find` is their counterpart for the file system: it walks a directory tree and selects files by any
attribute the inode stores.

Both appear constantly in administration and in the exam, often as "write the result to a file", so precision matters:
an extra header line or an unsorted list is a wrong answer.

## Objectives

After this lesson you can:

- Extract fields from delimited text with `cut`, and transform characters with `tr`.
- Sort numerically and by field, remove or count duplicates, and take the first or last lines (EX200: *Use input-output redirection*).
- Find files by name, type, owner, group, size, modification time and permissions, and act on the results safely (EX200: *Create, delete, copy, and move files and directories*).
- Copy the files a search returns into another directory while preserving them, a frequent exam pattern.

## Theory

### Fields and cut

Many system files are tables with a [[field-delimiter]]: `/etc/passwd` and `/etc/group` use `:`, CSV exports use `,`,
`/etc/fstab` uses whitespace. `cut -d: -f1,7 /etc/passwd` prints fields 1 and 7 separated by `:`. `-f3-` means "from
field 3 to the end". `cut -c1-8` cuts by character position instead. cut cannot handle runs of spaces as one
delimiter; for whitespace-separated output use `awk '{print $2}'` or squeeze spaces first with `tr -s ' '`.

### sort, uniq and wc

`sort` orders lines alphabetically. `-n` sorts numerically (so 10 comes after 9), `-r` reverses, `-h` understands
human sizes (`1K 2M 3G`), `-t: -k3,3n` sorts by the third `:`-separated field numerically, `-u` removes duplicates.

`uniq` removes **adjacent** duplicate lines, so it is almost always preceded by `sort`. `uniq -c` prefixes each line with
its count, `-d` prints only duplicated lines. The idiom `sort | uniq -c | sort -rn` produces a frequency table, most
common first.

`wc` counts lines (`-l`), words (`-w`) and bytes (`-c`). `wc -l < file` prints only the number, without the file name.

### tr, head and tail

`tr` translates or deletes characters from stdin: `tr 'a-z' 'A-Z'` upper-cases, `tr -d '\r'` removes Windows line
endings, `tr -s ' '` squeezes repeated spaces, `tr ':' '\n'` splits a PATH into lines.

`head -n 5` prints the first five lines, `tail -n 5` the last five, `tail -n +2` everything **from** line 2 (handy for
dropping a header), and `tail -f` follows a growing log file until Ctrl+C.

### Command substitution

`$(command)` is replaced by the command's output: `echo "Kernel: $(uname -r)"`, `cp $(find …) /dest` (only safe when
names contain no spaces), `chown maria $(cat list.txt)`. [[command-substitution]] is the bridge between text processing
and every other command - and the basis of shell scripts.

### grep, sed and awk: three tools, three jobs

All three read text line by line, but they answer different questions. Pick by the verb in the task.

| Task says | Tool | Why |
|---|---|---|
| "lines that contain…", "how many lines…" | `grep` (**g**lobal **r**egular **e**xpression **p**rint) | selects whole lines, changes nothing |
| "replace…", "remove the lines starting with…", "print lines 5 to 10" | `sed` (**s**tream **ed**itor) | edits the text as it flows through |
| "the third column", "users whose UID is at least 1000" | `awk` (named after Aho, Weinberger, Kernighan) | splits lines into fields and can compare or calculate |
| a fixed-separator column such as `:` in `/etc/passwd` | `cut` | simplest; awk only when separators vary |

The examples below use a small log, `app.log`, with lines such as
`Oct 04 10:01:12 srv1 sshd[811]: Failed password for root from 10.0.0.5 port 4021 ssh2`. The output shown was produced
by running these commands on a six-line file with that shape.

```console
$ grep -c Failed app.log
4
$ grep -n Accepted app.log
3:Oct 04 10:02:03 srv1 sshd[815]: Accepted password for maria from 10.0.0.9 port 5100 ssh2
$ sed 's/Failed password/FAILED/' app.log | head -1
Oct 04 10:01:12 srv1 sshd[811]: FAILED for root from 10.0.0.5 port 4021 ssh2
$ awk '/Failed/ {print $(NF-3)}' app.log | sort | uniq -c | sort -rn
      3 10.0.0.5
      1 10.0.0.7
```

In the awk line, `/Failed/` is the **pattern** (which lines), `{print $(NF-3)}` is the **action** (what to do). `NF` is
the **n**umber of **f**ields on the line, so `$(NF-3)` is the field three places before the last one: the IP address,
because the line ends `… from IP port N ssh2`. Counting from the end keeps the command correct for both
`Failed password for root` and `Failed password for invalid user admin`, where the number of fields differs.

### Regular expressions piece by piece

A **regular expression** (regex, RE) is a pattern that describes a set of strings. `grep`, `sed` and `awk` all use
them. Read a regex left to right, one piece at a time:

| Piece | Means | Example match |
|---|---|---|
| `abc` | the literal characters | `abc` |
| `.` | any single character | `a.c` matches `abc`, `a-c` |
| `*` | zero or more of the previous item | `ab*c` matches `ac`, `abbc` |
| `^` and `$` | start and end of the line | `^#` is a comment line; `^$` is an empty line |
| `[abc]`, `[0-9]` | one character from a set or range | `[0-9]` is one digit |
| `[^abc]` | one character **not** in the set | `[^:]` is anything but a colon |
| `\+`, `\?` | one or more, zero or one (basic syntax; plain `+` and `?` with `-E`) | `[0-9]\+` is a whole number |
| `\.` | a literal dot (the backslash removes the special meaning) | `10\.0\.0\.5` |

Alternatives ("this or that") are written `root|maria` with `grep -E`; without `-E` the pipe is a literal character.
That is why `grep -E` is the safer habit.

Worked example, the regex for an IPv4 address, `[0-9]\+\.[0-9]\+\.[0-9]\+\.[0-9]\+`: one or more digits, a literal
dot, one or more digits, a literal dot, and so on. It is not strict (`999.1.1.1` matches), which is fine for pulling
addresses out of a log:

```console
$ grep -o '[0-9]\+\.[0-9]\+\.[0-9]\+\.[0-9]\+' app.log | sort | uniq -c | sort -rn
      3 10.0.0.5
      1 10.0.0.9
      1 10.0.0.7
```

`-o` prints only the matching part, one per line; without it grep would print the whole line. Always put the regex in
single quotes, otherwise the shell tries to expand `*`, `[` and `$` before grep sees them.

### Worked example: who is attacking this server?

Requirement: "List the three source addresses with the most failed SSH logins, most frequent first, in
`/root/top-ips.txt`." Translate each phrase into a command:

1. "failed SSH logins" → `grep 'Failed password' LOG` selects the lines.
2. "source addresses" → `grep -o` with the IP regex keeps only the address.
3. "most frequent" → `sort | uniq -c | sort -rn` builds the frequency table.
4. "three" → `head -n 3`; "in a file" → `> /root/top-ips.txt`.

```bash
grep 'Failed password' /var/log/secure | grep -o '[0-9]\+\.[0-9]\+\.[0-9]\+\.[0-9]\+' | sort | uniq -c | sort -rn | head -n 3 > /root/top-ips.txt
```

Verify with `cat /root/top-ips.txt` (three lines, each a count and an address) and check that the counts are in
descending order. If the file is empty, run the first `grep` alone: either the log has no such lines, or you are not
root and cannot read the file.

### find

`find STARTING-POINT [TESTS] [ACTIONS]` walks a directory tree. Tests are ANDed by default:

| Test | Selects |
|---|---|
| `-name 'pat'`, `-iname` | file name glob (quote it), case-insensitive variant |
| `-type f` / `d` / `l` | regular files, directories, symlinks |
| `-user NAME`, `-group NAME`, `-uid N`, `-nouser` | ownership; `-nouser` = UID with no account |
| `-size +100M`, `-size -1k` | larger / smaller than (units `c k M G`) |
| `-mtime -1`, `-mmin -30` | modified less than 1 day / 30 minutes ago (`+N` = more than) |
| `-newer FILE` | modified after FILE |
| `-perm 644`, `-perm -4000`, `-perm /6000` | exact mode; all of these bits; any of these bits |
| `-maxdepth N` | do not descend deeper than N |
| `-xdev` | stay on one file system |
| `-o`, `!`, `\( \)` | OR, NOT, grouping |

Actions: `-print` (default), `-ls` (long listing), `-delete`, and `-exec CMD {} \;` (once per file) or
`-exec CMD {} +` (as few runs as possible with many files). `{}` is replaced by the path. `-ok` asks before each run.

Examples that answer real questions:

```console
# find / -user maria -type f 2>/dev/null                        # all files maria owns
# find /var -type f -size +50M -exec ls -lh {} +                 # large files under /var
# find /etc -type f -mmin -60                                     # changed in the last hour
# find / -perm -4000 -type f 2>/dev/null                          # setuid programs
# find / -user maria -type f -exec cp -p {} /root/maria-files/ \; 2>/dev/null
```

The last line is a common task: copy every file owned by a user into a directory, preserving attributes. `2>/dev/null`
hides the "Permission denied" noise from `/proc`; `-xdev` would keep find off other file systems.

### locate

`locate NAME` searches a prebuilt database of paths (package `plocate`) and is much faster than find, but it only knows
what existed when the database was last updated (`updatedb`, run daily by a timer). Use it to find where something is
installed; use find when the answer must be current or depends on attributes.

## Visualize

```flow
title: A frequency table of login shells
steps:
  - { title: "getent passwd", text: "every account line" }
  - { title: "cut -d: -f7", text: "only the shell field" }
  - { title: "sort", text: "group identical lines" }
  - { title: "uniq -c", text: "count each group" }
  - { title: "sort -rn", text: "most frequent first" }
```

```layers
title: Anatomy of a find command
layers:
  - { title: "find /home", text: "where to start" }
  - { title: "-type f -user maria -size +1M", text: "tests, ANDed" }
  - { title: "-exec cp -p {} /backup/ \\;", text: "action per match" }
  - { title: "2>/dev/null", text: "hide permission noise" }
```

## Commands

| Task | Command |
|---|---|
| User names only | [[cmd:cut]] `cut -d: -f1 /etc/passwd` |
| Sort by UID | [[cmd:sort]] `sort -t: -k3,3n /etc/passwd` |
| Count shells | [[cmd:uniq]] `cut -d: -f7 /etc/passwd \| sort \| uniq -c \| sort -rn` |
| Upper-case | [[cmd:tr]] `tr 'a-z' 'A-Z' < file` |
| Number of accounts | [[cmd:wc]] `getent passwd \| wc -l` |
| First / last lines | [[cmd:head]] `head -n 3`, [[cmd:tail]] `tail -n 20`, `tail -f /var/log/secure` |
| Largest directories | `du -sh /var/* 2>/dev/null \| sort -h \| tail -5` |
| Files by owner | [[cmd:find]] `find / -user maria -type f 2>/dev/null` |
| Files without an owner account | `find / -nouser -xdev` |
| Locate by name | [[cmd:locate]] `locate sshd_config` |

```console
$ cut -d: -f7 /etc/passwd | sort | uniq -c | sort -rn
     17 /sbin/nologin
      4 /bin/bash
      1 /usr/sbin/nologin
      1 /bin/sync
$ du -sh /var/* 2>/dev/null | sort -h | tail -3
48M	/var/log
212M	/var/cache
1.1G	/var/lib
```

## Annotated Output

```annotated
command: find /srv -type f -mtime -7 -ls
output: |
  1342   4 -rw-r--r--   1 root     root          812 Oct  4 10:15 /srv/data/report.txt
  1388   8 -rw-rw----   1 maria    devteam      5120 Oct  2 16:40 /srv/devteam/plan.odt
notes:
  - { line: 1, text: "`-ls` prints inode, size in KiB blocks, mode, links, owner, group, size in bytes, time and path - an `ls -dils` for each match." }
  - { line: 2, text: "`-mtime -7` = modified less than 7 days ago (`+7` would be older than 7 days, `7` exactly 7 days, counted in whole days)." }
```

## Verify

- Count before acting: `find … | wc -l`, then add `-exec` or `-delete`.
- Replace a destructive action with `-print` or `-ok` first.
- After copying search results, compare: `ls /dest | wc -l` against the count from find.
- For result files, check with `head` and `wc -l`; sorting and duplicates are part of the answer.

## Common Mistakes

> [!MISTAKE]
> `uniq` without `sort`: duplicates that are not adjacent survive, so counts are wrong.

- **`sort` without `-n` on numbers**: `100` sorts before `20`.
- **Unquoted find patterns**: `find /etc -name *.conf` may be expanded by the shell in the current directory.
- **`-exec … {} ;`** without escaping: write `\;` (or `';'`), or `+`.
- **`-delete` before testing**, or placed before the tests (`find . -delete -name '*.tmp'` deletes everything).
- **`cut -d' '` on aligned output** with several spaces: use `awk` or `tr -s ' '` first.

## Why Did This Fail?

```diagnose
symptom: "find / -user maria -exec cp {} /root/maria/ \\; copied fewer files than expected."
steps:
  - { check: "How many files match?", run: "find / -user maria -type f 2>/dev/null | wc -l", look_for: "the expected count" }
  - { check: "Are there duplicate names?", run: "find / -user maria -type f -printf '%f\\n' 2>/dev/null | sort | uniq -d", look_for: "names that overwrote each other" }
  - { check: "Did directories match too?", run: "find / -user maria -type d 2>/dev/null | head", look_for: "cp: -r not specified errors" }
cause: "Files with the same name overwrote each other in the flat target directory, and directories were matched without -type f."
fix: "Add -type f; if names collide, use cp --parents or keep the structure (cp -a)."
```

## Exam Focus

> [!EXAM]
> "Find all files owned by X and copy them to /root/found" is a classic pattern: `-type f`, `-user`, `-exec cp -p {}
> DIR \;`, `2>/dev/null`. Create the target directory first and check the count afterwards.

- "Lines containing … sorted, without duplicates" → `grep … | sort -u > file`.
- Remember `tail -n +2` to drop headers from command output before saving it.

## Lab

Answer questions about the system with pipelines and find, and save each answer to a file.

::lab[TOOL-02]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[TOOL-04]

A guided incident analysis built on grep, pipes and frequency tables:

::lab[TOOL-07]

## Quiz

::quiz

## Summary

- cut extracts fields, tr changes characters, sort orders (`-n -r -h -k -t -u`), uniq collapses adjacent duplicates.
- `sort | uniq -c | sort -rn` = frequency table; `wc -l` counts; `head`/`tail` select.
- `$(cmd)` puts a command's output into another command line.
- find selects by name, type, owner, size, time and permissions; `-exec … {} \;` or `+` acts on matches.
- Count and print before acting; hide noise with `2>/dev/null`.

## Cheat Sheet

```bash
cut -d: -f1,7 FILE ; cut -c1-8 ; awk '{print $2}'
sort ; sort -n ; sort -rn ; sort -h ; sort -t: -k3,3n ; sort -u
sort | uniq ; uniq -c ; uniq -d ; sort | uniq -c | sort -rn
tr 'a-z' 'A-Z' ; tr -d '\r' ; tr -s ' ' ; tr ':' '\n'
wc -l ; wc -w ; head -n N ; tail -n N ; tail -n +2 ; tail -f
echo "$(date +%F)" ; VAR=$(cmd)
find DIR -name 'p' -type f -user U -group G -size +10M -mtime -1 -perm -4000
find ... -exec CMD {} \; ; find ... -exec CMD {} + ; -ok ; -delete ; -ls
find / -user U -type f -exec cp -p {} /DEST/ \; 2>/dev/null
locate NAME ; updatedb ; du -sh DIR/* | sort -h
```
