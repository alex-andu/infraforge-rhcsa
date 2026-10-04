---
id: documentation
title: man, info and /usr/share/doc
module: fundamentals
minutes: 30
level: foundation
summary: Find the right documentation on the system itself - man pages and their sections, keyword search, info manuals, --help and the examples under /usr/share/doc - fast enough to use it under exam conditions.
objectives: [TOOLS-11]
skills: [documentation]
commands: [man, mandb, info, whatis]
labs: [DOC-01, FUND-01]
terms: [man-section, man-page, info-manual, mandb]
related: [shell-basics, exam-strategy]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "man(1) manual page", url: "https://man7.org/linux/man-pages/man1/man.1.html" }
  - { title: "man-pages(7): conventions for writing manual pages", url: "https://man7.org/linux/man-pages/man7/man-pages.7.html" }
  - { title: "GNU Info manual", url: "https://www.gnu.org/software/texinfo/manual/info-stnd/info-stnd.html" }
---

## Introduction

Nobody remembers every option of `semanage`, the field order of `/etc/fstab` or the syntax of a cron schedule. What
distinguishes a capable administrator is knowing **where the answer is written on the system** and getting to it in
seconds. On the RHCSA exam there is no internet access; the documentation installed on the machine is the only
reference you have, and it is very good if you know how to use it.

This lesson shows how manual pages are organised, how to find a page when you do not know its name, how to search
inside a page, when to use `info` instead, and what is hidden in `/usr/share/doc`. It ends with a set of pages worth
knowing by name because they contain ready-made examples for exam topics.

## Objectives

After this lesson you can:

- Open the right manual page for a command, a configuration file or a concept, choosing the section explicitly (EX200: *Locate, read, and use system documentation including man, info, and files in /usr/share/doc*).
- Search for pages by keyword with `man -k` and rebuild the index with `mandb` when the search finds nothing.
- Navigate and search inside man and info, and jump to the EXAMPLES section.
- Find package documentation and sample configuration files under `/usr/share/doc`.

## Theory

### Manual pages and sections

A [[man-page]] documents one command, file format, function or concept. Pages are grouped into numbered
[[man-section|sections]], and the same name can exist in several of them:

| Section | Contains | Example |
|---|---|---|
| 1 | user commands | `man 1 passwd` - the passwd command |
| 5 | file formats and configuration files | `man 5 passwd` - the /etc/passwd file |
| 7 | overviews, conventions, miscellany | `man 7 hier`, `man 7 regex` |
| 8 | system administration commands | `man 8 useradd`, `man 8 mount` |
| 2, 3 | system calls, library functions | for programmers |

`man passwd` opens the first match in the default search order (section 1). When you need the file format, ask for the
section: `man 5 passwd`, `man 5 fstab`, `man 5 crontab`, `man 5 sshd_config`. References in the text such as
`crontab(5)` mean "page crontab in section 5".

Every page follows the same layout: NAME, SYNOPSIS (syntax: `[ ]` optional, `...` repeatable, `|` alternatives),
DESCRIPTION, OPTIONS, often EXAMPLES, FILES and SEE ALSO. On the exam, **EXAMPLES** and **SEE ALSO** are the
sections that save you the most time.

### Reading a page

`man` displays pages through `less`, so the same keys work: Space / b page down / up, `/word` searches forward, `n`
and `N` jump to the next and previous match, `g` and `G` go to the start and end, `q` quits. Searching for
`/^EXAMPLES` (the caret anchors to the start of the line) jumps straight to the examples; `/^ *-L` finds the line that
documents option `-L`.

### Finding a page you do not know

`man -k keyword` (identical to `apropos keyword`) searches the NAME lines of all pages in the index and prints the
name, section and one-line description of each match. Because the keyword is a regular expression, you can narrow it:
`man -k '^lv'` lists every page starting with `lv`. Combine it with grep to filter by section: `man -k selinux | grep
'(8)'`. `whatis name` prints only the one-line description of an exact name.

The search uses an index database built by [[mandb]]. On a freshly installed or freshly cloned system it may be
empty or outdated; then `man -k` answers "nothing appropriate". Run `mandb` as root (it takes a few seconds) and search
again. A daily systemd timer normally keeps the index current.

### info manuals

GNU projects (coreutils, bash, grep, sed, tar) keep their complete documentation as [[info-manual|info manuals]];
their man pages are sometimes only summaries. `info coreutils` opens the coreutils manual, and `info ls` usually jumps
to the right node. Inside info: Space and Backspace scroll, Tab moves between links, Enter follows a link, `n` and `p`
go to the next and previous node, `u` goes up, `s` searches, `q` quits. `pinfo` is a friendlier viewer when installed;
`info --subnodes -o - coreutils | less` prints a whole manual for searching with less.

### --help and /usr/share/doc

Most commands print a compact usage summary with `--help` (or `-h`). It is the fastest reminder of option names:
`nmcli connection add --help`, `firewall-cmd --help | grep -i zone`. Bash builtins (`cd`, `read`, `test`) are
documented with `help`, for example `help test`.

`/usr/share/doc/PACKAGE/` contains README files, change logs, licences and - most usefully - **example
configuration files**. A few examples worth knowing:

- `/usr/share/doc/sudo/examples/sudoers` - commented sudoers examples.
- `/usr/share/doc/autofs/` - sample maps.
- `/usr/share/doc/chrony/` - example `chrony.conf` files.
- `rpm -qd PACKAGE` lists the documentation files of an installed package; `rpm -qf FILE` tells which package owns a file.

### Pages with examples you will use

`man 5 fstab` (fields and options), `man 5 crontab` (schedule format with examples), `man 7 systemd.time`
(OnCalendar syntax), `man 8 semanage-fcontext` and `man 8 semanage-port` (EXAMPLES sections),
`man 7 nmcli-examples` (complete NetworkManager command lines), `man 1 tar`, `man 8 lvcreate`,
`man 5 sshd_config`, `man 8 firewall-cmd`, `man 5 autofs` and `man 5 auto.master`.

## Visualize

```flow
title: From question to answer in the local documentation
steps:
  - { title: "Know the command?", text: "cmd --help · man cmd" }
  - { title: "Need the file format?", text: "man 5 file (fstab, crontab, sshd_config)" }
  - { title: "Do not know the name?", text: "man -k keyword (mandb if empty)" }
  - { title: "Inside the page", text: "/^EXAMPLES · /option · n" }
  - { title: "Still missing?", text: "info cmd · /usr/share/doc/PACKAGE · rpm -qd PACKAGE" }
```

## Commands

| Task | Command |
|---|---|
| Open a page | [[cmd:man]] `man lvcreate` |
| A specific section | `man 5 crontab`, `man 7 regex` |
| Search by keyword | `man -k partition`, `apropos firewall` |
| Only section 8 hits | `man -k selinux \| grep '(8)'` |
| Rebuild the index | [[cmd:mandb]] `mandb` |
| One-line description | [[cmd:whatis]] `whatis semanage` |
| GNU manual | [[cmd:info]] `info tar` |
| Documentation of a package | `rpm -qd chrony`, `ls /usr/share/doc/chrony` |
| Builtin help | `help read`, `help test` |

```console
# man -k 'logical volume' | head -4
lvchange (8)         - Change the attributes of logical volume(s)
lvconvert (8)        - Change logical volume layout
lvcreate (8)         - Create a logical volume
lvdisplay (8)        - Display information about a logical volume
# man -k nmcli
nmcli (1)            - command-line tool for controlling NetworkManager
nmcli-examples (7)   - usage examples of nmcli
# rpm -qd sudo | grep examples
/usr/share/doc/sudo/examples/sudoers
```

## Annotated Output

```annotated
command: man 8 semanage-fcontext   (SYNOPSIS section)
output: |
  SYNOPSIS
         semanage fcontext [-h] [-n] [-N] [-S STORE] [ --add ( -t TYPE -f FTYPE -r RANGE -s SEUSER | -e EQUAL ) FILE_SPEC
         | --delete ( -t TYPE -f FTYPE | -e EQUAL ) FILE_SPEC | --deleteall | --extract | --list [-C] | --modify ( -t TYPE
         -f FTYPE -r RANGE -s SEUSER | -e EQUAL ) FILE_SPEC ]
notes:
  - { line: 2, text: "Everything in **[ ]** is optional; **|** separates alternatives - here the actions --add, --delete, --list, --modify." }
  - { line: 2, text: "**FILE_SPEC** is a regular expression for the path, which is why the EXAMPLES section uses `\"/web(/.*)?\"`." }
  - { match: "--list", text: "Search with `/EXAMPLE` to see complete, copyable command lines instead of decoding the synopsis." }
```

## Verify

- `whatis NAME` confirms that a page exists and which section it is in.
- If `man -k` returns "nothing appropriate", run `mandb` and retry before concluding that no page exists.
- Copy syntax from EXAMPLES, then adapt it - and still verify the result with the subsystem's own tools.

## Common Mistakes

> [!MISTAKE]
> Reading `man passwd` when you need the format of `/etc/passwd`: that is `man 5 passwd`. The section number matters.

- **Giving up when `man -k` finds nothing** on a new system: the index has not been built yet. Run `mandb`.
- **Reading the whole page** instead of searching: use `/^EXAMPLES` and `/option`.
- **Forgetting `info`** for GNU tools whose man page is only a summary.
- **Forgetting `/usr/share/doc`** when you need a sample configuration file.

## Why Did This Fail?

```diagnose
symptom: "man -k partition prints: partition: nothing appropriate."
steps:
  - { check: "Does a page you know exist?", run: "man -w parted", look_for: "a path such as /usr/share/man/man8/parted.8.gz" }
  - { check: "Is the search index there?", run: "ls -l /var/cache/man/", look_for: "missing or old index files" }
cause: "The man page index (mandb) has not been built on this system yet."
fix: "Run mandb as root, then repeat man -k partition."
```

## Exam Focus

> [!EXAM]
> Practise answering one question per topic only from local documentation: the fstab fields, a cron schedule, an
> OnCalendar expression, a semanage fcontext rule, an nmcli static address. If you can find each in under a minute,
> you never need to memorise rare syntax.

- `man -k` + `mandb` is the answer to "I do not remember the command's name".
- `man 7 nmcli-examples` is the fastest way to a correct nmcli line.

## Lab

Answer administration questions using only the documentation on the system.

::lab[DOC-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[FUND-01]

## Quiz

::quiz

## Summary

- Man pages are organised by section: 1 commands, 5 file formats, 7 overviews, 8 administration commands.
- `man -k` / `apropos` searches page names and descriptions; `mandb` builds the index it uses.
- Inside a page: `/^EXAMPLES`, `/option`, `n`, `q`.
- `info` holds the full GNU manuals; `--help` and `help` give quick summaries.
- `/usr/share/doc/PACKAGE` holds examples; `rpm -qd` lists them.

## Cheat Sheet

```bash
man CMD ; man 5 FILE ; man 7 regex ; man -k KEYWORD ; apropos KEYWORD
whatis NAME ; man -w NAME            # description · file location
mandb                                # build/refresh the index (root)
# in man/less:  /text  n N  g G  /^EXAMPLES  q
info CMD ; info coreutils            # Tab, Enter, n p u, s, q
CMD --help ; help BUILTIN
rpm -qd PKG ; ls /usr/share/doc/PKG ; rpm -qf FILE
```
