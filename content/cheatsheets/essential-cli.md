---
id: essential-cli
title: Essential CLI
summary: Files, links, redirection, grep and regular expressions, text tools, find, tar archives, switching users, vim and the offline documentation - on one page.
order: 1
modules: [fundamentals, tools]
objectives: [TOOLS-01, TOOLS-02, TOOLS-03, TOOLS-05, TOOLS-06, TOOLS-07, TOOLS-08, TOOLS-09, TOOLS-11]
commands: [ls, stat, cp, mv, rm, mkdir, ln, find, grep, tee, cut, sort, uniq, tr, wc, head, tail, sed, awk, tar, gzip, bzip2, xz, su, sudo, vim, man, mandb, info, whatis, locate, file]
---

## Do it

### Where am I, what is this

| Task | Command |
|---|---|
| Who and where | `whoami; id; hostname; pwd` |
| Release and kernel | `cat /etc/redhat-release; uname -r` |
| Long listing with hidden files | `ls -la /etc/skel` |
| The directory itself, not its content | `ls -ld /srv/project` |
| Inode numbers and link counts | `ls -li /srv/data` |
| Mode, owner, inode, links in one line | `stat -c '%a %U:%G %i %h %n' /srv/data/report.txt` |
| Real type of a file | `file /usr/bin/passwd /etc/hosts` |
| Which file system holds a path | `df -hT /var/log; findmnt -T /var/log` |
| Last directory / home / another user's home | `cd -; cd; cd ~maria` |

### Files and directories

| Task | Command |
|---|---|
| Create a nested tree in one go | `mkdir -p /srv/project/{docs,src,old}` |
| Directory with a given mode | `mkdir -m 750 /srv/private` |
| Empty file / refresh timestamp | `touch /srv/project/docs/README` |
| Copy a file / a tree | `cp /etc/hosts /root/hosts.bak; cp -r /srv/project /backup/` |
| Copy keeping mode, owner, times, links | `cp -a /srv/project /backup/project` |
| Copy only the contents into an existing dir | `cp -a /srv/project/. /backup/project/` |
| Move or rename (several into one dir) | `mv draft.txt final.txt; mv a.txt b.txt /srv/project/old/` |
| Do not overwrite / ask first | `mv -n src dst; cp -i src dst` |
| Remove a file, a tree, an empty directory | `rm notes.txt; rm -r /srv/project/old; rmdir /srv/empty` |

### Links

| Task | Command |
|---|---|
| Hard link (same file system, files only) | `ln /srv/data/report.txt /srv/data/report-link.txt` |
| Symbolic link, absolute target | `ln -s /etc/httpd/conf/httpd.conf /root/httpd.conf` |
| Repoint an existing link | `ln -sfn /opt/app-2.1 /opt/app-current` |
| Where a link finally points | `readlink -f /opt/app-current` |
| Every name of the same inode | `find / -xdev -samefile /srv/data/report.txt` |
| Dangling symbolic links | `find /opt -xtype l` |

### Redirection and pipes

| Task | Command |
|---|---|
| stdout to a file (overwrite / append) | `ls -l /etc > /root/etc.txt; date >> /root/etc.txt` |
| stderr only / throw it away | `find / -name '*.repo' 2> /root/err.txt; find / -name '*.repo' 2>/dev/null` |
| stdout and stderr into one file | `dnf check-update &> /root/updates.txt` (same as `> f 2>&1`) |
| Save and still see the output | `ps aux \| tee /root/ps.txt \| wc -l` |
| Append to a root-owned file through sudo | `echo '10.20.0.50 files' \| sudo tee -a /etc/hosts` |
| Feed a string / a file as stdin | `tr 'a-z' 'A-Z' <<< "hello"; wc -l < /etc/passwd` |
| Exit status of the last command | `echo $?` (0 = success) |

```bash
cat > /etc/motd <<'EOF'      # here-document: write several lines; 'EOF' quoted = no $ expansion
Authorised use only.
EOF
```

### grep and regular expressions

| Task | Command |
|---|---|
| Case-insensitive with line numbers | `grep -in 'error' /var/log/messages` |
| Lines that do NOT match / count matches | `grep -v '^#' /etc/fstab; grep -c nologin /etc/passwd` |
| Whole word / whole line | `grep -w root /etc/passwd; grep -x 'PermitRootLogin no' /etc/ssh/sshd_config` |
| Extended regex (alternation, `+`, `{n}`) | `grep -E '^(root\|maria):' /etc/passwd` |
| Recursive, file names only | `grep -rl 'Listen' /etc/httpd/` |
| Context around a match | `grep -A2 -B2 'Failed password' /var/log/secure` |
| Active configuration lines only | `grep -Ev '^(#\|$)' /etc/chrony.conf` |
| Only the matching part | `grep -oE '[0-9]{1,3}(\.[0-9]{1,3}){3}' /etc/hosts` |
| Save matching lines, in order | `grep 'ssh' /etc/services > /root/ssh-lines.txt` |

| Regex | Meaning |
|---|---|
| `^` `$` | start / end of line (`^$` = empty line) |
| `.` `*` | any one character / previous item zero or more times |
| `[abc]` `[^abc]` `[0-9]` | one of / none of / a range |
| `[[:digit:]]` `[[:space:]]` | POSIX classes (keep both brackets) |
| `+` `?` `{2,4}` `\|` `( )` | ERE only: use `grep -E` |
| `\<word\>` or `-w` | word boundaries |

### Text tools

| Task | Command |
|---|---|
| Fields 1 and 7 of a `:` file | `cut -d: -f1,7 /etc/passwd` |
| Sort numerically on field 3 | `sort -t: -k3,3n /etc/passwd` |
| Count duplicates, most frequent first | `cut -d: -f7 /etc/passwd \| sort \| uniq -c \| sort -rn` |
| Upper case / delete CR / squeeze spaces | `tr 'a-z' 'A-Z'; tr -d '\r'; tr -s ' '` |
| Lines, first N, last N, skip header | `wc -l f; head -n 5 f; tail -n 5 f; tail -n +2 f` |
| Follow a log | `tail -f /var/log/messages` |
| Users with UID >= 1000 | `awk -F: '$3 >= 1000 {print $1}' /etc/passwd` |
| Print lines 10-20 / replace in place | `sed -n '10,20p' f; sed -i 's/^#Port 22/Port 22/' f` |

### find

| Task | Command |
|---|---|
| Files owned by a user | `find / -user maria -type f 2>/dev/null` |
| Copy them, keeping attributes | `find / -user maria -type f -exec cp -p {} /root/maria-files/ \; 2>/dev/null` |
| Bigger than 100 MiB on the root fs only | `find / -xdev -type f -size +100M` |
| Changed in the last 24 h | `find /etc -type f -mtime -1` |
| Name pattern (quote it) | `find /etc -name '*.conf' -newer /etc/hosts` |
| setuid files | `find / -perm -4000 -type f 2>/dev/null` |
| Delete matching files | `find /var/tmp -name '*.tmp' -mtime +7 -delete` |
| Fast name lookup (database) | `updatedb; locate sshd_config` |

### Archives

| Task | Command |
|---|---|
| gzip / bzip2 / xz archive of /etc | `tar -czf /root/etc.tar.gz /etc; tar -cjf /root/etc.tar.bz2 /etc; tar -cJf /root/etc.tar.xz /etc` |
| Store relative paths | `tar -czf /root/project.tar.gz -C /srv project` |
| Keep ACLs, SELinux labels, xattrs | `tar --acls --selinux --xattrs -czf /root/web.tar.gz /var/www` |
| List / list verbosely | `tar -tf /root/etc.tar.gz; tar -tvf /root/etc.tar.gz` |
| Extract into a directory | `tar -xf /root/etc.tar.gz -C /restore` |
| Extract a single member | `tar -xf /root/etc.tar.gz -C /restore etc/hosts` |
| Compress / keep original / decompress | `gzip big.log; gzip -k big.log; gunzip big.log.gz` |
| bzip2 / xz pairs, read without unpacking | `bzip2 f; bunzip2 f.bz2; xz f; unxz f.xz; zcat f.gz` |

### Switching users

| Task | Command |
|---|---|
| Login shell as a user / as root | `su - maria; su -` |
| One command as a user | `su - maria -c 'id; umask'` |
| Root shell / one command via sudo | `sudo -i; sudo systemctl restart httpd` |
| A command as another user via sudo | `sudo -u maria -i` |

### vim minimum

| Task | Keys |
|---|---|
| Insert / back to normal mode | `i` `a` `o` / `Esc` |
| Save, quit, save+quit, quit without saving | `:w` `:q` `:wq` `:q!` |
| Delete / copy / paste a line, undo | `dd` `yy` `p` `u` |
| Search, next match, line numbers | `/PermitRootLogin` `n` `:set nu` |
| Replace in the whole file | `:%s/old/new/g` |

### Documentation (offline, on the exam machine)

| Task | Command |
|---|---|
| Search manual descriptions by keyword | `man -k partition` (empty? run `mandb` as root) |
| A file-format page / a section list | `man 5 fstab; man -f passwd` |
| Jump to examples inside man | `/EXAMPLE` then `n` |
| GNU info manual | `info coreutils` |
| Package docs and sample configs | `ls /usr/share/doc/chrony/; rpm -qd nfs-utils` |
| Which package owns a file | `rpm -qf /etc/fstab` |

## Verify

| Check | Command | Look for |
|---|---|---|
| Hard link | `ls -li file link` | same inode number, link count 2 |
| Symbolic link | `ls -l link; readlink -f link` | `l` type and the expected absolute target; no red/blinking (dangling) |
| Archive content and compression | `file /root/etc.tar.gz; tar -tzf /root/etc.tar.gz \| head` | `gzip compressed data`; paths without a leading `/` |
| Output file content | `wc -l /root/ssh-lines.txt; head -3 /root/ssh-lines.txt` | the expected count and lines, no error text mixed in |
| A command succeeded | `echo $?` | `0` |
| Copy kept attributes | `stat -c '%a %U:%G %y' src dst` | identical mode, owner and mtime |

## Make it persistent

- Files, links and archives are on disk and survive a reboot - unless they are under `/tmp` (cleaned by
  systemd-tmpfiles, possibly a tmpfs: check `findmnt /tmp`) or `/run` (always tmpfs). Never leave deliverables there.
- Shell variables, aliases and `cd` only live in the current shell. Persistent per user: `~/.bashrc`; for all users:
  a script in `/etc/profile.d/` (for example `/etc/profile.d/lab.sh`).
- `export VAR=value` reaches child processes of that shell only, never other sessions.
- The `locate` database is a snapshot: rerun `updatedb` after creating files.

## Traps

- `>` instead of `>>` on `/etc/fstab` or `/etc/hosts` empties the file. Back up first: `cp -a /etc/fstab /etc/fstab.bak`.
- `sudo echo x >> /etc/file` fails: the redirection runs as you. Use `echo x | sudo tee -a /etc/file`.
- Hard link across file systems ("Invalid cross-device link") or to a directory is impossible: use `ln -s`.
- A relative symlink target is resolved from the link's directory, not from your shell's: prefer absolute targets.
- `cp -r src dst` into an existing `dst` creates `dst/src`; to copy the contents, use `src/.`.
- `cp` without `-a`/`-p` resets owner, mode and timestamps; a task saying "preserve" means `cp -a` or `cp -p`.
- `tar -cfz name` uses `z` as the archive name: `-f` must be last, directly before the file name.
- Unquoted patterns: `find / -name *.conf` is expanded by the shell first. Quote: `'*.conf'`.
- `grep 'a|b'` matches a literal `a|b`: alternation needs `grep -E`.
- Testing as root hides permission problems; check as the user with `su - maria -c '...'`.

## Where to look

- Glossary: [[hard-link]], [[symbolic-link]], [[stdin]], [[stdout]], [[stderr]], [[pipe]], [[regex]], [[ere]], [[exit-status]], [[tarball]], [[man-section]].

- Man pages: `bash(1)`, `regex(7)`, `grep(1)`, `find(1)`, `tar(1)`, `ln(1)`, `cp(1)`, `hier(7)`, `man(1)`; `info coreutils`.
- Files: `/usr/share/doc/<package>/`, `/etc/profile.d/`, `~/.bashrc`, `~/.bash_profile`.
- Commands: [[cmd:ls]], [[cmd:cp]], [[cmd:ln]], [[cmd:find]], [[cmd:grep]], [[cmd:tee]], [[cmd:cut]], [[cmd:sort]], [[cmd:tar]], [[cmd:su]], [[cmd:vim]], [[cmd:man]].
- Lessons: [RHEL 10 and the FHS](/learn/rhel-overview), [The shell](/learn/shell-basics), [Documentation](/learn/documentation),
  [Files and links](/learn/files-and-links), [Redirection and grep](/learn/redirection-grep),
  [Text processing and find](/learn/text-processing), [Archives](/learn/archives).

::lab[TOOL-01]

::lab[TOOL-02]

::lab[TOOL-05]
