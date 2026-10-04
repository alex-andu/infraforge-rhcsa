---
id: files-and-links
title: Files, directories, hard and soft links
module: tools
minutes: 40
level: foundation
summary: Create, copy, move and delete files and directories precisely - preserving what must be preserved - and understand hard and symbolic links well enough to choose the right one and diagnose a broken one.
objectives: [TOOLS-08, TOOLS-09, TOOLS-07]
skills: [files]
commands: [mkdir, touch, cp, mv, rm, ln, ls, stat, find]
labs: [TOOL-01, TOOL-05, TOOL-04]
terms: [inode, hard-link, symbolic-link, dangling-link, link-count, glob]
related: [shell-basics, permissions, text-processing]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "GNU coreutils manual", url: "https://www.gnu.org/software/coreutils/manual/coreutils.html" }
  - { title: "ln(1) manual page", url: "https://man7.org/linux/man-pages/man1/ln.1.html" }
  - { title: "Red Hat Enterprise Linux 10 documentation", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
---

## Introduction

Copying a file seems trivial until the copy has the wrong owner, loses its SELinux label, lands *inside* a directory
instead of replacing it, or a recursive delete removes more than intended. And links - hard and symbolic - are a
regular source of confusion because both look like "another name for a file" while behaving very differently when
the original is moved, deleted or lives on another file system.

This lesson treats files the way the kernel does: as [[inode|inodes]] with names pointing at them. With that model,
`cp`, `mv`, `rm` and the two kinds of links become predictable, and you will know which attributes each operation keeps
or changes.

## Objectives

After this lesson you can:

- Create, copy, move, rename and delete files and directory trees, with and without preserving attributes (EX200: *Create, delete, copy, and move files and directories*).
- Create hard and symbolic links with absolute or relative targets and explain how each behaves (EX200: *Create hard and soft links*).
- Recognise a dangling symbolic link, a hard link and the link count in `ls -l` and `stat` output.
- Avoid the classic traps: copying into instead of over a directory, recursive deletion with globs, moving across file systems.

## Theory

### Names and inodes

A file's data and attributes (owner, group, mode, timestamps, SELinux label, size) are stored in an [[inode]]. A
directory is just a table mapping names to inode numbers. `ls -i` shows the inode number of each name, and the second
column of `ls -l` is the [[link-count]]: how many names point to that inode. The data is freed only when the link
count reaches zero and no process has the file open.

This explains several behaviours at once:

- **Renaming** (`mv` within one file system) changes only a directory entry. The inode, its owner, permissions and
  SELinux label stay exactly the same, and it is instantaneous even for huge files.
- **Copying** (`cp`) creates a new inode. The copy belongs to whoever ran `cp`, gets default permissions (umask) and the
  SELinux label of its new location, unless you ask to preserve attributes.
- **Moving across file systems** cannot move an inode, so `mv` copies and deletes - and attributes are preserved as far
  as possible, including the *old* SELinux label, which is a classic cause of web-server "permission denied" errors.

### Creating files and directories

`touch FILE` creates an empty file or updates the timestamps of an existing one. `mkdir DIR` creates a directory;
`mkdir -p a/b/c` creates every missing parent and does not complain if it already exists, which makes it safe in
scripts. `mkdir -m 750 DIR` sets the mode at creation. Text content comes from an editor or from redirection
(`echo`, a here-document).

### Copying

`cp SOURCE DEST` copies a file. The meaning of DEST depends on what already exists:

- If DEST is an existing **directory**, the file is copied *into* it (`DEST/SOURCE-name`).
- Otherwise DEST is the new file name (and an existing file is overwritten without asking, unless `-i`).

Directories need `-r` (recursive). `cp -r src dst` creates `dst` as a copy of `src` if `dst` does not exist, but
creates `dst/src` if it does - running the same command twice gives two different results. Use `cp -r src/. dst/` to
copy the *contents* of src into an existing dst.

Important options:

| Option | Effect |
|---|---|
| `-r` / `-R` | recursive (directories) |
| `-p` | preserve mode, ownership (as root) and timestamps |
| `-a` | archive: `-r` plus preserve everything, including links, SELinux labels and extended attributes |
| `-i` | ask before overwriting |
| `-v` | show what is copied |
| `--preserve=context` | keep the SELinux label (normally you want the new location's label) |

For backups and migrations, `cp -a` is usually right. For deploying content into a directory where a service must
read it, a plain copy (new owner, new label) is usually right - followed by `chown`/`restorecon` if needed.

### Moving and renaming

`mv SOURCE DEST` renames when both are on the same file system and copies-then-deletes otherwise. With several
sources, the last argument must be an existing directory. `-i` asks before overwriting, `-n` never overwrites.
Renaming a directory is instantaneous; moving it to another file system is a full copy.

### Deleting

`rm FILE` removes a name (and the inode if it was the last one). `rm -r DIR` removes a tree, `-f` suppresses prompts and
errors, `-i` asks for each file. `rmdir DIR` removes only empty directories, which makes it a safe choice when you
expect a directory to be empty. There is no recycle bin: deleted files are gone. Two habits prevent disasters: run the
glob with `ls` (or `echo`) first, and never put a space between a path and `*` (`rm -rf /srv/old *`).

### Hard links

A [[hard-link]] is an additional name for the same inode: `ln TARGET NAME`. Both names are equal - there is no
"original" - and they share data, owner, mode and label. Changing the file through one name changes it for all. Removing
one name leaves the others working; the link count goes down by one.

Limitations: a hard link must be on the **same file system** as its target (inode numbers are only unique within a file
system), and you cannot hard-link directories.

### Symbolic links

A [[symbolic-link]] (`ln -s TARGET NAME`) is a small file whose content is a path. Opening the link follows that path.
It can point to directories and across file systems, and it can point to something that does not exist - a
[[dangling-link]]. The permissions shown on a link (`lrwxrwxrwx`) are irrelevant; access is decided by the target.

The target path is stored exactly as you type it. A **relative** target is resolved relative to the *link's*
directory, not your current directory:

```console
# cd /root
# ln -s data/report.txt /srv/latest          # stores "data/report.txt"
# ls -l /srv/latest
lrwxrwxrwx. 1 root root 15 Oct  4 10:20 /srv/latest -> data/report.txt
# cat /srv/latest
cat: /srv/latest: No such file or directory    # looks for /srv/data/report.txt
```

Use absolute targets unless you deliberately want a link that keeps working when a whole tree is moved together.
`readlink LINK` prints the stored target; `readlink -f LINK` resolves the complete chain to the final path.

## Visualize

```layers
title: Two kinds of links
layers:
  - { title: "Directory entries (names)", text: "/srv/a.txt → inode 1342 · /srv/b.txt → inode 1342 (hard link, link count 2)" }
  - { title: "Inode 1342", text: "owner, mode, label, timestamps, pointers to data" }
  - { title: "Symbolic link /srv/c.txt (its own inode)", text: "content: \"/srv/a.txt\" → resolved on every access" }
```

```flow
title: What does cp -r src dst do?
steps:
  - { title: "dst does not exist", text: "dst becomes a copy of src" }
  - { title: "dst is a directory", text: "copy goes to dst/src" }
  - { title: "Want the contents?", text: "cp -r src/. dst/" }
  - { title: "Want attributes kept?", text: "add -a (archive)" }
```

## Commands

| Task | Command |
|---|---|
| Create a directory tree | [[cmd:mkdir]] `mkdir -p /srv/projects/{alpha,beta}/docs` |
| Create an empty file / update time | [[cmd:touch]] `touch /srv/projects/alpha/README` |
| Copy a file, keep attributes | [[cmd:cp]] `cp -p file /backup/` |
| Copy a tree exactly | `cp -a /etc/ssh /root/ssh-backup` |
| Move / rename | [[cmd:mv]] `mv draft.txt final.txt`, `mv *.log /var/tmp/old/` |
| Delete a file / a tree / an empty dir | [[cmd:rm]] `rm file`, `rm -r dir`, `rmdir dir` |
| Hard link | [[cmd:ln]] `ln /srv/data/report.txt /srv/archive/report.txt` |
| Symbolic link | `ln -s /srv/data/report.txt /srv/latest` |
| Replace an existing link | `ln -sfn /srv/releases/v2 /srv/current` |
| Show link target | `readlink /srv/latest`, `readlink -f /srv/latest` |
| Find all hard links of a file | [[cmd:find]] `find / -xdev -samefile /srv/data/report.txt` |

```console
# ln /srv/data/report.txt /srv/archive/report-2026.txt
# ls -li /srv/data/report.txt /srv/archive/report-2026.txt
1342 -rw-r--r--. 2 root root 812 Oct  4 10:15 /srv/archive/report-2026.txt
1342 -rw-r--r--. 2 root root 812 Oct  4 10:15 /srv/data/report.txt
# rm /srv/data/report.txt
# ls -li /srv/archive/report-2026.txt
1342 -rw-r--r--. 1 root root 812 Oct  4 10:15 /srv/archive/report-2026.txt
```

Same inode number (1342), link count 2; after removing one name the data is still there with link count 1.

## Annotated Output

```annotated
command: ls -li /srv/current /srv/old-link /srv/data/report.txt
output: |
  1501 lrwxrwxrwx. 1 root root 17 Oct  4 10:30 /srv/current -> /srv/releases/v2
  1502 lrwxrwxrwx. 1 root root 15 Oct  4 10:31 /srv/old-link -> /srv/releases/v0
  1342 -rw-r--r--. 2 root root 812 Oct  4 10:15 /srv/data/report.txt
notes:
  - { line: 1, text: "**l** = symbolic link with its own inode (1501). The size (17) is the length of the stored path." }
  - { line: 2, text: "Looks identical, but if /srv/releases/v0 no longer exists this link is dangling; `ls -L` or `test -e` reveals it, and many terminals colour it red." }
  - { line: 3, text: "Link count **2**: another name points to inode 1342 somewhere on the same file system. `find / -xdev -inum 1342` finds it." }
```

## Verify

- `ls -li` (same inode number) or `stat -c '%i %h %n'` proves a hard link.
- `readlink PATH` shows the stored target; `test -e PATH && echo ok` proves a symlink resolves.
- After copying a tree, compare counts or contents: `diff -r src dst`, `ls -lR`, or `find dst | wc -l`.
- After deploying content for a service, check owner, mode and label: `ls -lZ`.

## Common Mistakes

> [!MISTAKE]
> A relative symlink target written from your current directory: `ln -s data/file /srv/link` stores `data/file`,
> which is resolved from `/srv`, not from where you typed the command. Use an absolute target.

- **Copying into instead of over**: `cp -r src dst` when `dst` already exists creates `dst/src`.
- **`mv` across file systems** keeps the old SELinux label: run `restorecon -Rv` on the destination.
- **Hard link across file systems**: `ln: failed to create hard link ... Invalid cross-device link`.
- **`rm -rf` with an unchecked glob** or variable: an empty `$DIR` turns `rm -rf $DIR/*` into `rm -rf /*`.
- **`cp` without `-p`/`-a` for backups**: the copy belongs to root with new timestamps.

## Why Did This Fail?

```diagnose
symptom: "A symbolic link exists, but reading it fails with: No such file or directory."
steps:
  - { check: "What target is stored?", run: "readlink /srv/latest", look_for: "a relative path or a typo" }
  - { check: "Does the resolved target exist?", run: "readlink -f /srv/latest; ls -l $(readlink -f /srv/latest)", look_for: "missing file" }
cause: "The link is dangling: its relative target is resolved from the link's own directory, or the target was moved."
fix: "Recreate it with an absolute target: ln -sfn /srv/data/report.txt /srv/latest."
```

```diagnose
symptom: "ln /data/file /home/user/file fails: Invalid cross-device link."
steps:
  - { check: "Are both paths on the same file system?", run: "df /data /home", look_for: "different devices" }
cause: "Hard links cannot cross file systems; inode numbers are per file system."
fix: "Use a symbolic link (ln -s /data/file /home/user/file) or place the hard link on the same file system."
```

## Exam Focus

> [!EXAM]
> Link tasks are graded by what the system shows: same inode for a hard link, the exact target path for a symbolic
> link. Use the exact target the task names, absolute unless told otherwise, and check with `ls -li` and `readlink`.

- "Copy preserving permissions/ownership" → `cp -a` or `cp -p`.
- "Create directories including parents" → `mkdir -p`.
- Use `find -samefile` / `-inum` to locate the other names of a file.

## Lab

Organise project files, create both kinds of links and repair a dangling one.

::lab[TOOL-01]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[TOOL-05]

::lab[TOOL-04]

## Quiz

::quiz

## Summary

- Names point to inodes; the inode holds the attributes and data.
- `mv` within a file system renames; across file systems it copies and deletes.
- `cp -a` preserves everything; plain `cp` gives the copy new ownership, mode and label.
- Hard links: same inode, same file system, no directories. Symbolic links: a stored path, can dangle.
- Relative symlink targets are resolved from the link's directory.

## Cheat Sheet

```bash
mkdir -p DIR/{a,b}/sub ; mkdir -m 750 DIR ; touch FILE
cp FILE DEST ; cp -r SRC DEST ; cp -r SRC/. DEST/ ; cp -a SRC DEST ; cp -p
mv OLD NEW ; mv A B C DIR/ ; mv -i ; mv -n
rm FILE ; rm -r DIR ; rm -i ; rmdir EMPTYDIR
ln TARGET NAME              # hard link (same fs, files only)
ln -s /abs/TARGET NAME      # symbolic link
ln -sfn NEWTARGET NAME      # replace a link
ls -li ; stat -c '%i %h %n' FILE ; readlink [-f] LINK
find / -xdev -samefile FILE ; find / -xdev -inum N
find DIR -xtype l           # dangling symlinks
```
