---
id: archives
title: tar, gzip and bzip2
module: tools
minutes: 35
level: foundation
summary: Create, list and extract tar archives with gzip, bzip2 and xz compression, control which paths are stored and where they are restored, and preserve ownership, permissions and SELinux labels when it matters.
objectives: [TOOLS-06]
skills: [archives]
commands: [tar, gzip, bzip2, xz, rsync]
labs: [TOOL-03, TOOL-04, TOOL-05, TOOL-06]
terms: [tarball, compression, extended-attributes]
related: [files-and-links, text-processing]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "GNU tar manual", url: "https://www.gnu.org/software/tar/manual/tar.html" }
  - { title: "gzip(1) manual page", url: "https://man7.org/linux/man-pages/man1/gzip.1.html" }
  - { title: "bzip2(1) manual page", url: "https://man7.org/linux/man-pages/man1/bzip2.1.html" }
---

## Introduction

Backups, configuration snapshots, moving a directory tree to another server, shipping log files to support - all of
these are archives. On Linux the standard tool is `tar`, which bundles many files and their metadata into one file, and
compressors such as `gzip`, `bzip2` and `xz` that shrink it. They are simple tools with sharp edges: absolute versus
relative paths, extracting into the wrong directory, losing ownership or SELinux labels, or compressing with a different
algorithm than the one requested. This lesson makes those details explicit.

## Objectives

After this lesson you can:

- Create tar archives compressed with gzip, bzip2 or xz, and list and extract them (EX200: *Archive, compress, unpack, and uncompress files using tar, gzip, and bzip2*).
- Control the stored paths (`-C`) and the extraction target, and extract single files.
- Compress and decompress single files with gzip, bzip2 and xz.
- Preserve permissions, ownership, ACLs and SELinux labels for backups and restores.

## Theory

### Archiving versus compressing

`tar` (tape archiver) **archives**: it writes many files, with their names, owners, modes and timestamps, into one
stream - a [[tarball]]. It does not compress by itself. Compressors work on a single stream of bytes:

| Tool | Extension | tar option | Notes |
|---|---|---|---|
| gzip | `.gz`, `.tar.gz`, `.tgz` | `-z` | fast, universal |
| bzip2 | `.bz2`, `.tar.bz2` | `-j` | smaller than gzip, slower |
| xz | `.xz`, `.tar.xz` | `-J` | smallest, slowest to compress |

`file archive` tells you what a file really is, whatever its name. A file called `backup.tar.gz` that was created with
`-j` is a bzip2 archive - and a grader checking "gzip-compressed" will mark it wrong.

### tar's modes and options

tar always needs exactly one mode:

- `-c` create, `-t` list (table of contents), `-x` extract, plus `-r` append and `-u` update for uncompressed archives.

and normally `-f FILE` to name the archive (without `-f` tar would use a tape device or stdin/stdout). Add `-v` to
see each file. The classic forms:

```console
# tar -czf /root/etc.tar.gz /etc               # create, gzip
# tar -cjf /root/etc.tar.bz2 /etc              # create, bzip2
# tar -cJf /root/etc.tar.xz /etc               # create, xz
# tar -tf /root/etc.tar.gz | head              # list (compression detected automatically)
# tar -xf /root/etc.tar.gz -C /tmp/restore     # extract into another directory
```

Modern GNU tar detects the compression automatically when reading, so `-tf` and `-xf` work for all three. For
creating, you must choose: `-z`, `-j`, `-J`, or `-a` (auto, from the file name's extension).

### Paths inside the archive

When you archive `/etc`, GNU tar strips the leading `/` and stores `etc/...`, printing "Removing leading `/' from member
names". On extraction, files are therefore created relative to the **current directory** (or the `-C` directory). This
protects you from accidentally overwriting the live `/etc` when you only wanted to inspect a backup - extract into
`/tmp/restore` and compare.

To control the stored paths, change directory for the creation with `-C`:

```console
# tar -czf /root/web.tar.gz -C /var/www html     # stores html/..., not var/www/html/...
# tar -tf /root/web.tar.gz | head -2
html/
html/index.html
```

To extract one file, name it exactly as it is stored (as `tar -t` shows it): `tar -xf etc.tar.gz etc/hosts`.
Wildcards need `--wildcards`.

### Preserving metadata

As root, tar records and restores owner, group, mode and timestamps by default (`-p` is implied for root on
extraction). Two kinds of metadata need explicit options:

- `--acls` for POSIX ACLs,
- `--selinux` (and generally `--xattrs`) for SELinux labels and other [[extended-attributes]].

For a backup that must restore exactly, create **and** extract with `--acls --selinux --xattrs`. Without them, restored
files get the label of their new location by default policy - often what you want when moving content between
servers, but not when restoring a system directory in place (then run `restorecon -R` afterwards).

### Single-file compression

`gzip file` replaces `file` with `file.gz`; `gunzip file.gz` (or `gzip -d`) reverses it. `-k` keeps the original,
`-c` writes to stdout, `-l` shows the compression ratio, `-1` … `-9` trade speed for size. `bzip2`/`bunzip2` and
`xz`/`unxz` work the same way. `zcat`, `bzcat` and `xzcat` print the decompressed content without changing the file,
which is how you read rotated logs: `zcat /var/log/messages-*.gz | grep error` (on systems that compress rotated logs).

### Choosing what goes in

tar archives every path you name, recursively. To leave things out, use `--exclude=PATTERN` before the paths:
`tar -czf /root/home.tar.gz --exclude='*.iso' --exclude='.cache' /home`. Patterns match member names, so test the
result with `tar -tf` and `grep`. To archive a list of files produced by another command, feed it to `-T -`
(read names from stdin): `find /etc -name '*.conf' -newer /etc/hostname | tar -czf /root/recent.tar.gz -T -`. This
combines what you learned in the find lesson with tar and avoids an argument list that is too long.

### Integrity and transfer

Every compressor stores a checksum. `gzip -t`, `bzip2 -t` and `xz -t` test a file without extracting it, and
`tar -tf` reads the whole archive, so a truncated download fails loudly instead of extracting half the files. To copy
a tree to another server without an intermediate file, stream it through SSH:
`tar -czf - -C /srv data | ssh root@serverb 'tar -xzf - -C /srv'`. The `-` stands for stdout when creating and stdin
when extracting. Afterwards, check owners and SELinux labels on the target, because the receiving side applies its own
policy unless you pass the metadata options on both ends.

## Visualize

```flow
title: Create and restore a backup safely
steps:
  - { title: "Create", text: "tar -czf /root/etc-backup.tar.gz -C / etc" }
  - { title: "Check type", text: "file /root/etc-backup.tar.gz → gzip compressed data" }
  - { title: "List", text: "tar -tf … | head (paths are relative)" }
  - { title: "Restore to a scratch dir", text: "tar -xf … -C /tmp/restore" }
  - { title: "Compare, then copy back", text: "diff -r /tmp/restore/etc/ssh /etc/ssh" }
```

```layers
title: Layers of a .tar.gz
layers:
  - { title: "gzip stream", text: "compression only - one stream of bytes" }
  - { title: "tar stream", text: "header (name, uid, gid, mode, mtime) + data, per file" }
  - { title: "Optional extended headers", text: "ACLs, SELinux labels, xattrs (--acls --selinux --xattrs)" }
```

## Commands

| Task | Command |
|---|---|
| gzip archive of a directory | [[cmd:tar]] `tar -czf /root/logs.tar.gz /var/log` |
| bzip2 archive | `tar -cjf /root/etc.tar.bz2 /etc` |
| xz archive | `tar -cJf /root/home.tar.xz /home` |
| Stored paths without the parent | `tar -czf /root/web.tar.gz -C /var/www html` |
| List contents | `tar -tvf archive.tar.gz` |
| Extract into a directory | `tar -xf archive.tar.bz2 -C /restore` |
| Extract one file | `tar -xf etc.tar.gz etc/fstab` |
| Keep ACLs and SELinux labels | `tar --acls --selinux --xattrs -czf b.tgz /srv` |
| Compress / decompress a file | [[cmd:gzip]] `gzip -k file`, `gunzip file.gz`, [[cmd:bzip2]] `bzip2 file`, [[cmd:xz]] `xz file` |
| What is this file really | `file archive` |

```console
# tar -cjf /root/etc-backup.tar.bz2 /etc
tar: Removing leading `/' from member names
# file /root/etc-backup.tar.bz2
/root/etc-backup.tar.bz2: bzip2 compressed data, block size = 900k
# tar -tf /root/etc-backup.tar.bz2 | grep -c .
1874
# mkdir /tmp/restore && tar -xf /root/etc-backup.tar.bz2 -C /tmp/restore etc/hosts
# ls /tmp/restore/etc
hosts
```

## Annotated Output

```annotated
command: tar -tvf /root/web.tar.gz
output: |
  drwxr-xr-x root/root         0 2026-10-04 10:12 html/
  -rw-r--r-- apache/apache   812 2026-10-04 10:15 html/index.html
  lrwxrwxrwx root/root         0 2026-10-04 10:16 html/latest -> index.html
notes:
  - { line: 1, text: "`-v` with `-t` shows a long listing: mode, owner/group **as names** (restored by name, falling back to the stored number), size, time, path." }
  - { line: 2, text: "Paths are relative (`html/…`) because the archive was created with `-C /var/www html`. Extraction creates `./html/index.html`." }
  - { line: 3, text: "Symbolic links are stored as links, not as copies of their targets (use `-h` to follow them)." }
```

## Verify

- `file ARCHIVE` confirms the compression format requested.
- `tar -tf ARCHIVE` confirms the expected paths are inside (and how they are stored).
- After extracting, `ls -l` and `ls -Z` the restored files; compare with `diff -r` when restoring a backup.
- `tar -df ARCHIVE -C /` (`--diff`) reports differences between an archive and the file system.

## Copying and mirroring with rsync

`tar` makes one file out of a tree; `rsync` copies the tree itself and later transfers only what changed. `rsync -a`
keeps permissions, times, owners and symlinks (add `-A -X` for ACLs and SELinux labels). The trailing slash on the
**source** matters: `rsync -a /srv/site/ /backup/site/` copies the contents, `rsync -a /srv/site /backup/site/`
creates `/backup/site/site`. `-n` is a dry run, and `--delete` makes the destination an exact mirror, so preview it
first. Over SSH it takes the same form as scp: `rsync -a /srv/site/ serverb:/backup/site/`. Compare two trees with
`diff -r`.

## Common Mistakes

> [!MISTAKE]
> Naming a bzip2 archive `.tar.gz` (or forgetting `-z` entirely): the name does not change the format, and a check
> for "gzip compressed" fails. Choose the flag from the requirement, then confirm with `file`.

- **Forgetting `-f`**, or putting another option between `-f` and the file name (`-cfz name` makes `z` the file name).
- **Extracting in the wrong directory**, for example in `/` when you meant to inspect: use `-C /tmp/restore`.
- **Expecting absolute paths** in the archive and then not finding `/etc/...` on extraction: tar stored `etc/...`.
- **Losing SELinux labels** on a backup/restore of system files: add `--selinux` or run `restorecon -R` afterwards.
- **`gzip dir`**: gzip compresses files, not directories; archive with tar first.

## Why Did This Fail?

```diagnose
symptom: "tar -xf backup.tar.gz etc/ssh/sshd_config prints: Not found in archive."
steps:
  - { check: "How are the members named?", run: "tar -tf backup.tar.gz | grep sshd_config", look_for: "ssh/sshd_config or ./etc/... - a different prefix" }
cause: "The member name must match the stored path exactly; the archive was created with -C /etc (or with ./ prefixes)."
fix: "Use the exact name from tar -t (e.g. ssh/sshd_config), or --wildcards '*sshd_config'."
```

## Exam Focus

> [!EXAM]
> Read which compression the task asks for: gzip `-z`, bzip2 `-j`, xz `-J`. Use the exact archive path and name,
> check with `file` and `tar -tf`, and when asked to extract "into" a directory, use `-C` and look at the result.

- "Archive /etc into /root/etc.tar.bz2" → `tar -cjf /root/etc.tar.bz2 /etc`.
- A restore must not land in the current directory by accident: always `-C`.

## Lab

Create compressed backups in the requested formats and restore files from an archive.

::lab[TOOL-03]

More practice for this chapter, from step-by-step to troubleshooting:

::lab[TOOL-04]

::lab[TOOL-05]

## Quiz

::quiz

## Summary

- tar archives (`-c -t -x -f`), compressors shrink (`-z` gzip, `-j` bzip2, `-J` xz); reading detects compression automatically.
- Leading `/` is stripped; extraction is relative to the current or `-C` directory.
- `-C DIR` when creating controls the stored paths; when extracting, the destination.
- `--acls --selinux --xattrs` preserve extended metadata.
- `file` tells you what an archive really is.

## Cheat Sheet

```bash
tar -czf A.tar.gz DIR ; tar -cjf A.tar.bz2 DIR ; tar -cJf A.tar.xz DIR ; tar -caf A.tar.xz DIR
tar -czf A.tgz -C /parent dirname          # relative stored paths
tar -tf A ; tar -tvf A                     # list
tar -xf A -C /dest ; tar -xf A path/in/archive ; tar -xf A --wildcards '*.conf'
tar --acls --selinux --xattrs -czf A DIR   # full metadata
gzip [-k] F ; gunzip F.gz ; bzip2 F ; bunzip2 F.bz2 ; xz F ; unxz F.xz
zcat F.gz ; bzcat F.bz2 ; xzcat F.xz ; file A
```
