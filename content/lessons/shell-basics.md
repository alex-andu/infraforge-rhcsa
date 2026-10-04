---
id: shell-basics
title: The shell, commands and switching users
module: fundamentals
minutes: 40
level: foundation
summary: How Bash reads a command line, how to get the syntax right with quoting, globbing and history, how to edit text files with vim, and how to log in and switch users correctly.
objectives: [TOOLS-01, TOOLS-05, TOOLS-07]
skills: [shell-basics, files]
commands: [su, sudo, vim, cat, less, head, tail, whoami]
labs: [TOOL-01, FUND-02]
terms: [login-shell, prompt, absolute-path, relative-path, glob, quoting, environment-variable, path-variable, tty]
related: [files-and-links, redirection-grep, users-groups]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
  - { title: "GNU Bash reference manual", url: "https://www.gnu.org/software/bash/manual/bash.html" }
  - { title: "su(1) manual page", url: "https://man7.org/linux/man-pages/man1/su.1.html" }
---

## Introduction

Everything on the RHCSA exam happens at a shell prompt. There is no graphical tool to fall back on, and every task -
users, storage, SELinux, networking - is a sequence of command lines that Bash reads, expands and runs. Most
"mysterious" failures at this level are not caused by the command you chose but by how the shell transformed your
line before the command ever saw it: an unquoted space split one argument into two, a `*` expanded to file names you
did not expect, or you were simply not the user you thought you were.

This lesson gives you a precise model of the shell. You will learn what happens between pressing Enter and a program
starting, how quoting and globbing really work, how to edit configuration files with vim without fear, and how to
switch identities with `su` and `sudo` so that you get the environment a task expects. These are the habits that make
every later lesson faster.

## Objectives

After this lesson you can:

- Read and write command lines with correct syntax: command, options, arguments, quoting and globbing (EX200: *Access a shell prompt and issue commands with correct syntax*).
- Log in on a text console or over SSH and switch users with `su -` and `sudo -i`, knowing which environment you get (EX200: *Log in and switch users in multi-user targets*).
- Create and edit text files with vim and with shell redirection, and save them reliably (EX200: *Create and edit text files*).
- Use history, tab completion and `--help` to work faster and with fewer typos.

## Theory

### The prompt tells you who and where you are

A default RHEL prompt looks like `[student@servera ~]$`. It carries three facts you should read every time before you
type: the user name, the short host name, and the current directory (`~` is your home directory). The last character
is `$` for a regular user and `#` for root. On the exam you will often have several terminals open to different
machines; reading the [[prompt]] is the cheapest way to avoid configuring the wrong system.

Logging in happens on a [[tty|virtual console]] (Ctrl+Alt+F2 … F6 on a physical or VM console when the system boots
into `multi-user.target`), over SSH, or through a graphical session. Each produces a [[login-shell]], which reads
`/etc/profile`, `/etc/profile.d/*.sh` and your `~/.bash_profile` (which in turn reads `~/.bashrc`). That is where
`PATH`, the umask and aliases come from.

### What Bash does with a command line

When you press Enter, Bash processes the line in a fixed order before it starts anything:

1. **Splits** the line into words on unquoted spaces and tabs.
2. **Expands** variables (`$HOME`), command substitutions (`$(hostname)`), and the tilde (`~`).
3. **Expands globs**: `*`, `?` and `[abc]` are matched against existing file names.
4. **Removes quotes**, then looks up the first word: an alias, a shell builtin (`cd`, `echo`, `type`), a function, or
   a program found in the directories listed in [[path-variable|PATH]].
5. Starts the program with the remaining words as its arguments.

The program never sees your quotes or your `*`; it receives a list of finished arguments. This explains a large class
of errors. `rm my file` removes two files called `my` and `file`; `rm "my file"` removes one. `ls *.conf` in an empty
directory passes the literal string `*.conf` to `ls`, which then complains that it does not exist.

### Options and arguments

Most commands follow the pattern `command [options] [arguments]`. Short options are one dash and one letter and can
usually be combined (`ls -l -a -h` = `ls -lah`). Long options use two dashes and a word (`--human-readable`). Options
that take a value accept it separated by a space (`useradd -u 2001`) or, for long options, often with `=`
(`--uid=2001`). A lone `--` ends option processing, which is how you handle a file whose name starts with a dash:
`rm -- -oops`.

### Quoting

Quoting controls the splitting and expansion steps:

- **Single quotes** `'...'` make everything literal. Nothing inside is expanded. Use them for patterns and passwords.
- **Double quotes** `"..."` prevent word splitting and globbing but still expand `$VAR`, `$(...)` and backquotes.
  Use them around variables whose value might contain spaces: `cp "$file" /backup/`.
- A **backslash** escapes the next single character: `echo \$HOME` prints `$HOME`.

```console
$ name="Maria Lopez"
$ echo '$name'
$name
$ echo "$name"
Maria Lopez
$ printf '%s\n' $name
Maria
Lopez
```

The last line shows why unquoted variables are dangerous: one value became two arguments. This is the root cause of
most broken shell scripts, and it matters equally on the command line.

### Globbing

A [[glob]] is a pattern the shell expands to matching file names *before* running the command:

| Pattern | Matches |
|---|---|
| `*` | any string, including empty (but not a leading dot) |
| `?` | exactly one character |
| `[abc]`, `[a-z]`, `[0-9]` | one character from the set or range |
| `[!abc]` | one character not in the set |
| `{a,b}` | brace expansion: generates both words, whether or not files exist |

Globs are not regular expressions. `*.log` in the shell means "names ending in .log"; in `grep` the same characters
mean something entirely different. When a pattern must reach a program unexpanded - `find / -name '*.conf'` - quote
it, or the shell may expand it against the current directory first.

### Paths

An [[absolute-path]] starts with `/` and means the same thing everywhere: `/etc/ssh/sshd_config`. A
[[relative-path]] is resolved from the current directory: `ssh/sshd_config` only works in `/etc`. `.` is the current
directory, `..` its parent, `~` your home and `~maria` Maria's home. In configuration files and scripts always use
absolute paths; the program's current directory is rarely what you assume.

### Environment variables

Each process has a set of [[environment-variable|environment variables]] inherited from its parent. `PATH`, `HOME`,
`USER`, `SHELL`, `LANG` and `EDITOR` are the ones you will meet. `echo $PATH` shows the search path; `export VAR=value`
makes a variable visible to programs you start; `env` lists them. When a command runs as root but "cannot be found",
compare `PATH` in the two environments - `/usr/sbin` is where most administration tools live.

### Switching users: su, su - and sudo

There are three common ways to act as another user, and they differ in exactly one important way: the environment.

- `su - maria` (or `su -l maria`) starts a **login shell** as maria: her `HOME`, her `PATH`, her profile, starting
  in her home directory. This is what you want to test "what does maria experience".
- `su maria` without the dash switches the UID but keeps most of *your* environment and current directory. Programs
  may then read your configuration, write to your home, or not find root's tools.
- `sudo command` runs one command as root (or `-u user`) according to the sudoers policy, asking for *your* password.
  `sudo -i` opens a root login shell; `sudo -u maria -i` a login shell as maria.

`su` asks for the **target** user's password (unless you are root); `sudo` asks for **your** password and checks
whether policy allows the command. On a well-run system root has no shared password and administrators use `sudo`.
`whoami` and `id` tell you who you are right now; `exit` (or Ctrl+D) returns to the previous shell.

### Editing text files with vim

RHEL always provides `vi` (vim-minimal); `vim` adds syntax highlighting, and `nano` is available on many systems.
Learn vim well enough that it never slows you down. It is **modal**:

- **Normal mode** (where you start, and where Esc always returns you): move and run commands.
- **Insert mode**: `i` inserts before the cursor, `a` after, `o` opens a new line below. Type text, then Esc.
- **Command-line mode**: `:` from normal mode. `:w` writes, `:q` quits, `:wq` (or `:x`) writes and quits, `:q!`
  quits discarding changes.

The few normal-mode commands that matter most: `dd` deletes a line, `yy` copies it, `p` pastes, `u` undoes,
`Ctrl+r` redoes, `/text` searches forward and `n` repeats, `G` jumps to the end, `gg` to the start, `:set nu` shows
line numbers and `:%s/old/new/g` replaces in the whole file.

For short files, the shell is often faster and leaves no room for editor mistakes: `echo 'line' > file` replaces a
file, `>>` appends, and a here-document writes several lines at once (see the Commands section).

## Visualize

```flow
title: What happens to a command line
steps:
  - { title: "You type", text: "cp $src *.conf \"/backup dir\"" }
  - { title: "Word splitting", text: "on unquoted blanks" }
  - { title: "Expansion", text: "$src → /etc/app, ~ → /root, $(cmd)" }
  - { title: "Globbing", text: "*.conf → a.conf b.conf" }
  - { title: "Quote removal", text: "\"/backup dir\" → one argument" }
  - { title: "Program runs", text: "cp receives finished arguments" }
```

```layers
title: Three ways to become another user
layers:
  - { title: "su - maria", text: "maria's password · full login shell · maria's HOME and PATH" }
  - { title: "su maria", text: "maria's UID · YOUR environment and directory (rarely what you want)" }
  - { title: "sudo -u maria -i / sudo cmd", text: "YOUR password · allowed by sudoers · logged" }
```

## Commands

| Task | Command |
|---|---|
| Who am I, which groups | [[cmd:whoami]] `whoami`; `id` |
| Root login shell | [[cmd:su]] `su -` or [[cmd:sudo]] `sudo -i` |
| Test as another user | `su - maria -c 'cat /srv/data/report.txt'` |
| What kind of command is this | `type cd`, `type -a ls`, `which useradd` |
| Short help for a command | `useradd --help`, then `man useradd` |
| Previous commands | `history`, `!42`, Ctrl+R to search, `!!` repeats the last one |
| Edit a file | [[cmd:vim]] `vim /etc/hosts` |
| Read a file | [[cmd:cat]] `cat`, [[cmd:less]] `less`, [[cmd:head]] `head -n 5`, [[cmd:tail]] `tail -n 20`, `tail -f` |
| Write several lines | here-document (below) |

```console
# cat > /etc/motd <<'EOF'
Authorised use only.
Maintenance window: Sunday 02:00-04:00 UTC.
EOF
# cat /etc/motd
Authorised use only.
Maintenance window: Sunday 02:00-04:00 UTC.
# su - maria -c 'whoami; pwd; echo $HOME'
maria
/home/maria
/home/maria
# su maria -c 'whoami; pwd; echo $HOME'
maria
/root
/root
```

The quoted `'EOF'` stops the shell from expanding `$` inside the here-document, so the file contains exactly what you
typed. The last two commands show the difference the dash makes: same UID, different environment.

## Annotated Output

```annotated
command: type -a ls cd useradd
output: |
  ls is aliased to `ls --color=auto'
  ls is /usr/bin/ls
  cd is a shell builtin
  useradd is /usr/sbin/useradd
notes:
  - { line: 1, text: "An **alias** wins first. Aliases come from /etc/profile.d and ~/.bashrc; `\\ls` or `command ls` bypasses them." }
  - { line: 2, text: "The program that runs when no alias applies: the first match in PATH." }
  - { line: 3, text: "Builtins run inside the shell itself. `cd` must be a builtin - a child process cannot change its parent's directory." }
  - { line: 4, text: "Administration tools live in **/usr/sbin**. If `useradd` is \"not found\", your PATH is not root's: use `su -` or `sudo -i`, not `su`." }
```

## Verify

- Before changing anything, read the prompt: right **user**, right **host**, right **directory**.
- After switching users, confirm with `id` (UID and groups) and `echo $HOME`.
- After editing a file, read it back with `cat` (or `grep` for the line you changed). For configuration files, use the
  service's own checker where one exists: `sshd -t`, `visudo -c`, `findmnt --verify`, `nginx -t`.
- When a command behaves strangely, put `echo` in front of it: `echo rm *.log` prints the arguments the shell would
  pass, without running anything.

## Common Mistakes

> [!MISTAKE]
> `su maria` instead of `su - maria` when testing access: you keep root's environment and working directory, so the
> test does not show what maria actually experiences.

- **Unquoted values with spaces**: `useradd -c Maria Lopez maria` passes three arguments; quote the comment.
- **Globs that match nothing or too much**: `rm -r /srv/old *` (a stray space) means "and everything here". Prefix
  dangerous commands with `echo` first.
- **Patterns not quoted for find or grep**: `find /etc -name *.conf` may be expanded by the shell before `find` sees it.
- **Leaving vim without saving** (`:q!`) or saving the wrong file. Check with `cat` after editing.
- **Editing as the wrong user** and then wondering why the file is owned by someone else.

## Why Did This Fail?

```diagnose
symptom: "As a regular user after su, `useradd` prints: bash: useradd: command not found."
steps:
  - { check: "Which user and environment am I in?", run: "id; echo $PATH", look_for: "uid=0 but PATH without /usr/sbin" }
  - { check: "Where does the program live?", run: "ls -l /usr/sbin/useradd", look_for: "it exists" }
cause: "`su` without `-` switched to root but kept the user's PATH, which does not include /usr/sbin."
fix: "Use `su -` (or `sudo -i`) to get root's login environment, or call /usr/sbin/useradd by its absolute path."
```

```diagnose
symptom: "`cp $file /backup/` fails with: cp: cannot stat 'Q3': No such file or directory."
steps:
  - { check: "What is in the variable?", run: "printf '[%s]\\n' $file", look_for: "two lines: the value was split" }
  - { check: "What does the file really look like?", run: "ls -b", look_for: "a space in the name (Q3\\ report.txt)" }
cause: "The unquoted variable contained a space and was split into two arguments."
fix: "Quote it: cp \"$file\" /backup/ - and quote variables by default."
```

## Exam Focus

> [!EXAM]
> Read the prompt before every command, use `su -` or `sudo -i` for root work, and verify each file you edit by
> reading it back. Tab completion is not only faster - it proves that a path exists before you use it.

- Keep one root shell per machine and label your terminal tabs mentally by host name.
- When a requirement says "user X must be able to …", test it as that user with `su - X -c '…'`.
- If you are unsure of an option, `command --help | grep -i keyword` is often faster than the man page.

## Lab

Practise paths, files, links and editing on a real system in the Essential tools lab.

::lab[TOOL-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[FUND-02]

## Quiz

::quiz

## Summary

- Bash splits, expands, globs and removes quotes before a program runs; the program sees finished arguments.
- Single quotes make text literal; double quotes keep variables expanding but stop splitting and globbing.
- Globs (`*`, `?`, `[...]`) match file names and are not regular expressions; quote patterns meant for other programs.
- `su -` gives a full login environment; `su` without the dash keeps yours; `sudo` uses your password and the sudoers policy.
- vim is modal: Esc, then `:wq` to save and quit, `:q!` to abandon.
- Verify with `id`, `cat` and the service's own syntax checker.

## Cheat Sheet

```bash
whoami; id; hostname; pwd           # who, where
su - USER          ; su -           # login shell as USER / root
sudo CMD ; sudo -i ; sudo -u USER -i
type -a CMD ; which CMD ; CMD --help ; man CMD
history ; !! ; !N ; Ctrl+R          # reuse commands
echo "$VAR" ; export VAR=value ; env
'literal $x'  "expands $x"  \$       # quoting
*  ?  [a-z]  [!0-9]  {a,b}           # globs (file names only)
cat > FILE <<'EOF'                   # write several lines
...
EOF
vim FILE : i/a/o insert · Esc · :w · :q · :wq · :q! · dd yy p u · /text n · :%s/a/b/g
```
