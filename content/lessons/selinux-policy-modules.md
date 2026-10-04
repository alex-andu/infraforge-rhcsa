---
id: selinux-policy-modules
title: Custom policy modules with audit2allow
module: selinux
minutes: 40
level: advanced
beyond: true
summary: Beyond RHCSA - read AVC denials with audit2why, decide whether a label, boolean or port type is the real fix, and when none exists build, review, load and remove a local policy module with audit2allow and semodule.
objectives: [SEC-05]
skills: [selinux]
commands: [audit2allow, semodule, ausearch, sealert, semanage, restorecon]
labs: [SEL-02]
terms: [selinux, avc, audit-log, selinux-type, domain, selinux-boolean, fcontext-rule]
related: [selinux-troubleshooting, selinux-fundamentals]
sources:
  - { title: "EX200 exam objectives (RHEL 10)", url: "https://www.redhat.com/en/services/training/ex200-red-hat-certified-system-administrator-rhcsa-exam" }
  - { title: "audit2allow(1) manual page", url: "https://man7.org/linux/man-pages/man1/audit2allow.1.html" }
  - { title: "semodule(8) manual page", url: "https://man7.org/linux/man-pages/man8/semodule.8.html" }
  - { title: "Red Hat Enterprise Linux 10 - Using SELinux", url: "https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10" }
---

## Introduction

> [!BEYOND]
> Writing policy modules is not an EX200 objective, and on the exam every SELinux problem is solved with labels,
> booleans and port types. This lesson exists so that you know where the line is - and why crossing it should be rare.

Sometimes software does something that the targeted policy does not anticipate and that no boolean enables: a
legacy daemon reading files in an unusual place with an unusual type, a vendor tool connecting to a socket owned by
another service. The tempting reaction is `audit2allow -a -M fix && semodule -i fix.pp`, which turns every recent
denial into a permanent permission. That may grant far more than intended, including permissions that a real attack
needed. The professional approach is to understand each denial first and to write the smallest possible rule only when
the standard tools cannot express the need.

## Objectives

After this lesson you can:

- Collect the AVC denials that belong to one problem and explain them with `audit2why` / `audit2allow -w`.
- Choose between a file-context rule, a boolean, a port type and a policy module.
- Build a local module with `audit2allow -M`, read its `.te` rules, load it with `semodule -i`, and remove it.
- List local customisations so that you can audit what changed on a system.

## Theory

### The decision ladder

For each denial, try the fixes from top to bottom and stop at the first that fits:

1. **Wrong label** on a file or directory → `semanage fcontext -a -t TYPE 'PATH(/.*)?'` + `restorecon -Rv PATH`.
2. **Non-standard port** → `semanage port -a -t TYPE -p tcp PORT`.
3. **Optional behaviour the policy already knows** → `setsebool -P BOOLEAN on` (find it with `audit2why` or
   `sealert`, or `semanage boolean -l | grep KEYWORD`).
4. **A genuinely new need** → a minimal local policy module.

`audit2why` (or `audit2allow -w`) tells you which case applies: it reports "Missing type enforcement (TE) allow rule",
or names the boolean that would allow the access, or points to a constraint. `sealert -a /var/log/audit/audit.log`
gives similar advice in plain language with ready commands.

### Collecting the right denials

```console
# ausearch -m AVC,USER_AVC -ts recent                 # denials from the last 10 minutes
# ausearch -m AVC -c legacyd -ts today                # only those caused by command legacyd
# ausearch -m AVC -ts today --raw > /root/legacyd.avc # save them for analysis
```

Reproduce the problem once with the system in enforcing mode (or with only that domain in permissive mode, see below)
so that the log contains exactly the denials of that action. Some denials are hidden by `dontaudit` rules; `semodule -DB`
disables those temporarily and `semodule -B` restores them.

### Building and reviewing a module

```console
# audit2allow -i /root/legacyd.avc -M legacyweb
******************** IMPORTANT ***********************
To make this policy package active, execute:
semodule -i legacyweb.pp
# cat legacyweb.te
module legacyweb 1.0;
require {
        type httpd_t;
        type var_t;
        class file { getattr open read };
}
#============= httpd_t ==============
allow httpd_t var_t:file { getattr open read };
```

`-M NAME` writes `NAME.te` (the readable rules) and `NAME.pp` (the compiled package). **Read the `.te` file.** Here
the rule lets the web server read *every* file of type `var_t` on the system - far broader than the one directory
that needed it. The better fix in this example is a file-context rule giving that directory `httpd_sys_content_t`. A
module is justified only when no existing type or boolean expresses the need, and its rules should be as narrow as
possible (ideally with a dedicated type, which goes beyond this lesson).

### Reading a .te file

A type-enforcement file has three parts. `module NAME VERSION;` names the module. The `require` block lists the types
and classes the rules use; they must already exist in the loaded policy, otherwise the module does not compile. Each
`allow SOURCE_TYPE TARGET_TYPE:CLASS { PERMISSIONS };` line grants one domain a set of permissions on objects of one
type and class. Ask three questions about every rule: is the source domain the program you meant (not a broad domain
such as `unconfined_t`)? Is the target type specific to this application, or shared by many unrelated files (`var_t`,
`etc_t`, `default_t`)? Are the permissions limited to what the program needs (`read` rather than `write`, `create` or
`execute`)? A rule that fails these questions is a sign that the real problem is a label. Lines that audit2allow
marks with `#!!!! This avc can be allowed using the boolean …` tell you to use the boolean instead.

Modules are stored in the policy store under `/var/lib/selinux/targeted/active/modules/`, at a priority: the
distribution's modules at 100, local ones at 400 by default. A module at a higher priority with the same name
overrides a lower one, which is how a local module can replace part of the shipped policy - powerful, and one more
reason to document every local module you install.

### Loading, listing and removing

```console
# semodule -i legacyweb.pp           # install (persistent, survives reboots)
# semodule -l | grep legacyweb       # listed
# semodule -r legacyweb              # remove
# semodule -d legacyweb / -e legacyweb   # disable / enable without removing
```

To see everything that was customised locally on a system - a useful audit after someone else "fixed SELinux":
`semanage export` prints local file-context, port, boolean and other changes; `semodule -lfull | grep ' 400 '` lists
modules installed at the local priority (400 is the default priority for `semodule -i`).

### Permissive domains instead of permissive systems

While investigating, you can make **one** domain permissive instead of the whole system:
`semanage permissive -a httpd_t` logs that domain's denials without enforcing them, and
`semanage permissive -d httpd_t` reverts it. This is a diagnostic aid with a clear scope. Like `setenforce 0`, it is
never the final state.

## Visualize

```flow
title: From denial to the smallest fix
steps:
  - { title: "Collect", text: "ausearch -m AVC -c COMMAND -ts recent" }
  - { title: "Explain", text: "audit2allow -w / audit2why / sealert" }
  - { title: "Standard fix?", text: "label (semanage fcontext) → port → boolean" }
  - { title: "Module (rare)", text: "audit2allow -M NAME ; read NAME.te ; semodule -i NAME.pp" }
  - { title: "Verify", text: "repeat the action, no new AVCs, semodule -l" }
```

```layers
title: Layers of SELinux customisation
layers:
  - { title: "Base policy", text: "targeted policy shipped by Red Hat" }
  - { title: "Booleans", text: "switches the policy authors built in" }
  - { title: "Local semanage rules", text: "file contexts, ports, permissive domains (semanage export)" }
  - { title: "Local modules", text: "semodule -i, priority 400 - the last resort" }
```

## Commands

| Task | Command |
|---|---|
| Recent denials of one command | [[cmd:ausearch]] `ausearch -m AVC -c httpd -ts recent` |
| Explain them | [[cmd:audit2allow]] `ausearch -m AVC -ts recent \| audit2allow -w` |
| Advice with commands | [[cmd:sealert]] `sealert -a /var/log/audit/audit.log` |
| Build a module | `audit2allow -i FILE -M NAME` |
| Load / list / remove | [[cmd:semodule]] `semodule -i NAME.pp`, `semodule -l`, `semodule -r NAME` |
| Standard fixes | [[cmd:semanage]] `semanage fcontext -a …`, [[cmd:restorecon]] `restorecon -Rv PATH` |
| One permissive domain | `semanage permissive -a httpd_t` / `-d httpd_t` |
| Local changes overview | `semanage export` |

## Annotated Output

```annotated
command: audit2allow -w -i /root/legacy.avc
output: |
  type=AVC msg=audit(1759572000.123:412): avc:  denied  { read } for  pid=1702 comm="httpd" name="index.html" dev="vda3" ino=50331782 scontext=system_u:system_r:httpd_t:s0 tcontext=unconfined_u:object_r:var_t:s0 tclass=file permissive=0
          Was caused by:
                  Missing type enforcement (TE) allow rule.

                  You can use audit2allow to generate a loadable module to allow this access.
notes:
  - { line: 1, text: "Who (`httpd_t`), what (`read`), on what (`var_t` file `index.html`). `permissive=0`: it was really blocked." }
  - { line: 3, text: "No boolean covers this. That does **not** mean a module is the answer - first ask whether the file has the right type." }
  - { line: 5, text: "audit2allow's suggestion is generic. For web content the right fix is `semanage fcontext … httpd_sys_content_t` + `restorecon`." }
```

## Verify

- After the fix, repeat the original action; `ausearch -m AVC -ts recent` shows no new denials for it.
- `semodule -l | grep NAME` lists a module you loaded; after `semodule -r` it is gone.
- `getenforce` is `Enforcing` and `semanage permissive -l` lists no leftover permissive domains.

## Common Mistakes

> [!MISTAKE]
> `audit2allow -a -M fix` over the whole audit log. It converts every denial on the system - including ones caused by
> mislabelled files or even an intrusion attempt - into permanent permissions.

- **Loading a module without reading the `.te` file.**
- **Using a module where `restorecon`, a boolean or `semanage port` would do.**
- **Leaving a domain permissive** after the investigation.
- **Forgetting that `semodule -i` is persistent** - remove modules you only used for testing.

## Why Did This Fail?

```diagnose
symptom: "You loaded a module generated by audit2allow, but the application still fails and new AVCs appear for different permissions."
steps:
  - { check: "What is denied now?", run: "ausearch -m AVC -ts recent | audit2allow -w", look_for: "new permissions (open, write, create...) that were not in the first log" }
  - { check: "Were denials hidden?", run: "semodule -DB; reproduce; ausearch -m AVC -ts recent; semodule -B", look_for: "denials that dontaudit rules had suppressed" }
cause: "The first log contained only the first denial; each access the application tries next is denied in turn. The approach of iterating modules is a sign that a label or boolean is the real fix."
fix: "Step back: check the file and port labels with ls -Z and semanage, look for a boolean with sealert, and fix the type. Remove the trial module with semodule -r."
```

## Exam Focus

> [!EXAM]
> Not an exam objective. On EX200, SELinux tasks are solved with `restorecon`, `semanage fcontext`, `semanage port`
> and `setsebool -P` - never by loading modules, and never by disabling SELinux.

## Lab

Diagnose a denial from a saved audit log, apply the proper label-based fix, and then build and inspect a policy module
for comparison - without leaving it loaded.

::lab[SEL-02]

## Quiz

::quiz

## Summary

- Explain every denial first (`audit2why`, `audit2allow -w`, `sealert`).
- Prefer labels, ports and booleans; modules are a last resort with the narrowest possible rules.
- `audit2allow -M NAME` → read `NAME.te` → `semodule -i NAME.pp`; remove with `semodule -r`.
- `semanage permissive -a DOMAIN` is a scoped diagnostic aid; `semanage export` shows local changes.

## Cheat Sheet

```bash
ausearch -m AVC -c CMD -ts recent ; ausearch -m AVC -ts today --raw > FILE
audit2allow -w -i FILE ; audit2why -i FILE ; sealert -a /var/log/audit/audit.log
semanage fcontext -a -t TYPE 'PATH(/.*)?' ; restorecon -Rv PATH ; setsebool -P BOOL on
audit2allow -i FILE -M NAME ; cat NAME.te ; semodule -i NAME.pp ; semodule -l | grep NAME ; semodule -r NAME
semanage permissive -a DOMAIN ; semanage permissive -d DOMAIN ; semanage export
```
