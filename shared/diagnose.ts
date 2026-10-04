/**
 * "Why did this fail?" knowledge base. For every check type: the usual reasons the observed state differs from the
 * requirement, the commands that reveal which one applies, and (for persistent state) why a change can work live but
 * disappear after a reboot. Shown next to failed checks in lab and exam results; it explains, it never solves.
 */
import type { CheckType } from './checks.ts';

export interface Explanation {
  /** Most common causes, most likely first. */
  causes: string[];
  /** Commands to run on the node to find out which cause applies. */
  inspect: string[];
  /** Why the state can pass before a reboot and fail after it. */
  persist?: string;
}

const userCauses = ['The account was created on a different node than the task asks for.', 'The name is misspelled or differs in case (Linux user names are case-sensitive).'];

export const EXPLAIN: Record<CheckType, Explanation> = {
  user_exists: {
    causes: [...userCauses, 'The UID, primary group, shell or home directory differs from the requirement (useradd -u/-g/-s/-d, usermod to change).'],
    inspect: ['getent passwd <user>', 'id <user>', 'grep <user> /etc/passwd /etc/group'],
  },
  user_absent: {
    causes: ['The account still exists: userdel was not run, or ran on another node.', 'A local entry remains in /etc/passwd after editing files by hand.'],
    inspect: ['getent passwd <user>', 'userdel -r <user>   # -r also removes home and mail spool'],
  },
  group_exists: {
    causes: ['The group was not created, or the GID differs (groupadd -g <gid>).', 'The group name is misspelled.'],
    inspect: ['getent group <group>'],
  },
  group_absent: { causes: ['The group still exists, or it is still the primary group of a user (groupdel refuses then).'], inspect: ['getent group <group>', 'awk -F: \'$4==<gid>\' /etc/passwd'] },
  group_member: {
    causes: ['usermod -G replaced the supplementary groups instead of adding (use usermod -aG).', 'The user was added to the wrong group or on another node.', 'Group membership is checked as a supplementary group; the primary group is set with -g.'],
    inspect: ['id <user>', 'getent group <group>'],
  },
  password_aging: {
    causes: ['chage was applied to a different user, or the value is in the wrong field (-M max, -m min, -W warn, -I inactive, -E expire date).', 'login.defs was changed, which only affects users created afterwards.'],
    inspect: ['chage -l <user>', 'grep <user> /etc/shadow'],
  },
  password_set: { causes: ['No password was set (the account is locked with ! or !! in /etc/shadow).', 'passwd ran for another user.'], inspect: ['passwd -S <user>', 'grep <user> /etc/shadow'] },
  password_matches: {
    causes: ['A different password was set (check for typos and trailing spaces in echo | passwd --stdin).', 'The password was set for another user.'],
    inspect: ['passwd -S <user>', 'echo \'<password>\' | passwd --stdin <user>'],
  },
  sudo_privilege: {
    causes: ['The rule is in a file sudo does not read: files in /etc/sudoers.d with a dot or ending in ~ are ignored.', 'Syntax error in the drop-in (sudo then refuses every rule in it).', 'The rule names a group without the % prefix, or the user is not in that group.'],
    inspect: ['sudo -l -U <user>', 'visudo -c', 'ls -l /etc/sudoers.d/'],
  },
  sudoers_valid: { causes: ['A drop-in was edited without visudo and has a syntax error, or has permissions other than 0440.'], inspect: ['visudo -c', 'visudo -cf /etc/sudoers.d/<file>'] },
  login_defs: { causes: ['The value was set in the wrong key or is commented out.', 'There are two entries for the key; the first one wins.'], inspect: ['grep -E \'^(PASS_|UID_|UMASK|CREATE_HOME)\' /etc/login.defs'] },
  path_exists: { causes: ['The path is different (relative path, typo, wrong node).', 'It exists but is the wrong type (file instead of directory, or a symlink).'], inspect: ['ls -ld <path>', 'stat <path>'] },
  path_absent: { causes: ['The file or directory was not removed, or was recreated by a service.'], inspect: ['ls -ld <path>'] },
  owner: {
    causes: ['chown ran on the directory but not recursively (-R), or on the wrong path.', 'The user or group was renamed or recreated with a different UID/GID, leaving numeric ownership.'],
    inspect: ['ls -ld <path>', 'stat -c \'%U:%G %u:%g\' <path>'],
  },
  mode: {
    causes: ['Octal digits in the wrong position (special bits are the leading digit: 4 setuid, 2 setgid, 1 sticky).', 'Symbolic mode added to the wrong class (u/g/o).', 'A default ACL or umask changed the mode of newly created files.'],
    inspect: ['stat -c \'%a %A\' <path>', 'getfacl <path>'],
  },
  file_contains: { causes: ['The text is not on its own line or has different whitespace or case.', 'The file was edited on another node or the change was not saved.'], inspect: ['cat -A <path> | less', 'grep -n \'<text>\' <path>'] },
  symlink: {
    causes: ['The link points to a different (often relative) target than required.', 'ln was called with arguments in the wrong order: ln -s TARGET LINKNAME.', 'A hard link was created instead (missing -s).'],
    inspect: ['ls -l <link>', 'readlink <link>'],
  },
  hardlink: { causes: ['A symbolic link or a copy was created instead of a hard link.', 'Hard links cannot cross file systems.'], inspect: ['ls -li <a> <b>', 'stat -c \'%i %h\' <path>'] },
  output_file: {
    causes: ['The output was captured with the wrong command or options (for example missing -i on grep, or using > on a pipeline that also prints errors).', 'Extra lines (headers, errors) were redirected into the file, or the output was appended to an old file with >>.', 'The search ran on another node or as a non-root user, so some files were unreadable.'],
    inspect: ['cat <path>', 'wc -l <path>'],
  },
  umask: { causes: ['umask was set in the current shell only; it must be in the user\'s ~/.bashrc or ~/.bash_profile (or /etc/profile.d) to apply to new sessions.'], inspect: ['su - <user> -c umask', 'grep -n umask ~<user>/.bash* /etc/profile.d/*'], persist: 'A umask typed in a shell lasts only for that shell.' },
  archive: { causes: ['The compression differs from the requirement (gzip -z, bzip2 -j, xz -J).', 'Paths inside the archive are absolute or rooted at the wrong directory (tar -C).'], inspect: ['file <archive>', 'tar -tvf <archive> | head'] },
  command: { causes: ['The configuration the command reports on is not in the expected state.'], inspect: ['Run the command shown in the check yourself and compare the output.'] },
  service: {
    causes: ['The service was started but not enabled (or the reverse): use systemctl enable --now.', 'The unit failed to start because of a configuration error.', 'The unit is masked.'],
    inspect: ['systemctl status <unit>', 'systemctl is-enabled <unit>', 'journalctl -u <unit> -b --no-pager | tail -30'],
    persist: 'systemctl start lasts until the next boot; only systemctl enable creates the symlinks that start the unit at boot.',
  },
  default_target: { causes: ['systemctl isolate changes the current target only; systemctl set-default changes the boot target.'], inspect: ['systemctl get-default'], persist: 'isolate switches targets now; set-default is what the next boot uses.' },
  package: { causes: ['The package was not installed, or a different package provides the command you used.', 'The repository is not configured, so dnf could not find it.'], inspect: ['rpm -q <package>', 'dnf repolist', 'dnf provides <file>'] },
  repo: {
    causes: ['The .repo file is not in /etc/yum.repos.d or does not end in .repo.', 'baseurl has a typo or points to the repository root instead of the directory containing repodata/.', 'gpgcheck or enabled has a different value than required.'],
    inspect: ['dnf repolist -v', 'cat /etc/yum.repos.d/*.repo', 'dnf makecache'],
  },
  flatpak_remote: { causes: ['The remote was added for the user (--user) instead of system-wide, or under a different name.'], inspect: ['flatpak remotes --show-details'] },
  flatpak_app: { causes: ['The application was installed from a different remote or as --user.'], inspect: ['flatpak list --app'] },
  cron: {
    causes: ['The job is in another user\'s crontab (crontab -e edits the current user; use crontab -u <user> -e).', 'Fields are in the wrong order: minute hour day-of-month month day-of-week.', 'The command path is not absolute; cron has a minimal PATH.'],
    inspect: ['crontab -l -u <user>', 'cat /etc/cron.d/*', 'journalctl -u crond --since today'],
  },
  timer: {
    causes: ['The timer was created but not enabled and started (systemctl enable --now name.timer).', 'systemctl daemon-reload was not run after creating the unit files.', 'OnCalendar has a syntax error.'],
    inspect: ['systemctl list-timers --all', 'systemd-analyze calendar \'<expression>\'', 'systemctl status <name>.timer'],
    persist: 'A timer that is started but not enabled does not come back after a reboot.',
  },
  tuned_profile: { causes: ['tuned is not running or not enabled.', 'A different profile is active.'], inspect: ['tuned-adm active', 'tuned-adm recommend', 'systemctl status tuned'], persist: 'tuned must be enabled so the profile is applied at boot.' },
  chrony_source: { causes: ['The server line is missing from /etc/chrony.conf or chronyd was not restarted.', 'The time source is unreachable from the lab network.'], inspect: ['chronyc sources -v', 'grep -E \'^(server|pool)\' /etc/chrony.conf', 'systemctl status chronyd'] },
  journal_persistent: {
    causes: ['/var/log/journal does not exist and Storage= is auto (the default keeps logs in /run).', 'journald was not restarted after the change.'],
    inspect: ['ls -ld /var/log/journal', 'grep -i storage /etc/systemd/journald.conf /etc/systemd/journald.conf.d/*', 'journalctl --list-boots'],
    persist: 'Without persistent storage the journal lives in /run and is lost at every reboot.',
  },
  kernel_arg: {
    causes: ['The argument was added at the boot menu (one boot only) instead of with grubby.', 'grubby updated only one kernel entry; use --update-kernel=ALL.'],
    inspect: ['cat /proc/cmdline', 'grubby --info=ALL | grep -E \'^(kernel|args)\''],
    persist: 'Editing the entry at the GRUB menu affects that single boot; grubby writes it to the boot entries.',
  },
  nm_connection: {
    causes: ['The connection profile was modified but not re-activated (nmcli connection up <name>).', 'ipv4.method is still auto, so the static address is ignored.', 'The address is missing the prefix (/24), or the gateway or DNS is in the wrong property.', 'A second profile for the same device is active instead.'],
    inspect: ['nmcli connection show', 'nmcli -f ipv4,ipv6,connection connection show <name>', 'ip -br address'],
    persist: 'ip address add changes the running kernel only; NetworkManager profiles (nmcli) are what come back after a reboot.',
  },
  ip_address: {
    causes: ['The profile was changed but not activated.', 'The address was added with ip address add (runtime only).', 'The address is on another interface.'],
    inspect: ['ip -br address', 'nmcli device status'],
    persist: 'Addresses added with the ip command disappear at reboot; configure them in a NetworkManager profile.',
  },
  hostname: { causes: ['The hostname was set with the hostname command (runtime) instead of hostnamectl set-hostname.', 'A short name was set where an FQDN is required, or the reverse.'], inspect: ['hostnamectl', 'cat /etc/hostname'], persist: 'hostname <name> lasts until reboot; hostnamectl writes /etc/hostname.' },
  resolves: {
    causes: ['The entry in /etc/hosts has the fields in the wrong order (IP first, then names).', 'DNS servers are not set in the active connection profile.', 'The name has a typo or the domain suffix is missing.'],
    inspect: ['getent hosts <name>', 'cat /etc/hosts', 'cat /etc/resolv.conf', 'nmcli -g ipv4.dns connection show <name>'],
  },
  route: { causes: ['The route was added with ip route add (runtime only).', 'The route is in a profile that is not active, or the gateway is unreachable.'], inspect: ['ip route', 'nmcli -g ipv4.routes connection show <name>'], persist: 'Routes added with ip route are lost at reboot; use nmcli connection modify <name> +ipv4.routes.' },
  tcp_reachable: {
    causes: ['The service is not listening on that address or port.', 'firewalld does not allow the port in the active zone.', 'SELinux prevents the service from binding to a non-standard port.'],
    inspect: ['ss -tlnp', 'firewall-cmd --list-all', 'journalctl -t setroubleshoot --since -1h', 'ausearch -m AVC -ts recent'],
  },
  http: {
    causes: ['The web server is not running or not enabled.', 'The firewall does not allow http/https.', 'SELinux denies access: the content has the wrong context (default_t instead of httpd_sys_content_t).', 'The DocumentRoot or file name differs.'],
    inspect: ['systemctl status httpd', 'curl -v http://localhost/', 'ls -Z <path>', 'ausearch -m AVC -ts recent'],
  },
  firewall_running: { causes: ['firewalld is stopped, disabled or masked.'], inspect: ['systemctl status firewalld', 'firewall-cmd --state'] },
  firewall_service: {
    causes: ['The rule was added without --permanent (runtime only), or only with --permanent and never reloaded.', 'The rule is in a different zone than the interface uses.'],
    inspect: ['firewall-cmd --get-active-zones', 'firewall-cmd --list-all', 'firewall-cmd --permanent --list-all'],
    persist: 'firewall-cmd without --permanent changes the runtime configuration only; it is gone after a reload or reboot.',
  },
  firewall_port: {
    causes: ['The port or protocol is wrong (8080/tcp vs 8080/udp).', 'The rule was added without --permanent, or with --permanent and no --reload.', 'The rule went into another zone.'],
    inspect: ['firewall-cmd --list-ports', 'firewall-cmd --permanent --list-ports', 'firewall-cmd --get-active-zones'],
    persist: 'Runtime firewall rules disappear at reboot; add them with --permanent and reload.',
  },
  firewall_default_zone: { causes: ['The default zone was not changed, or an interface is explicitly bound to another zone.'], inspect: ['firewall-cmd --get-default-zone', 'firewall-cmd --get-active-zones'] },
  selinux_mode: {
    causes: ['setenforce changes the running mode only; /etc/selinux/config sets the mode at boot.', 'SELINUX= in the config has a typo (an invalid value prevents the expected mode).'],
    inspect: ['getenforce', 'sestatus', 'grep ^SELINUX= /etc/selinux/config'],
    persist: 'setenforce lasts until reboot; the boot mode comes from /etc/selinux/config (or the selinux=/enforcing= kernel arguments).',
  },
  selinux_file_type: {
    causes: ['The file was moved (mv keeps the old context) instead of copied.', 'chcon was used: it works until the next relabel or restorecon.', 'restorecon was not run after adding the semanage fcontext rule.'],
    inspect: ['ls -Zd <path>', 'matchpathcon <path>', 'semanage fcontext -l | grep <path>'],
    persist: 'chcon labels survive a reboot but not a relabel; a semanage fcontext rule plus restorecon is the persistent fix.',
  },
  selinux_default_type: {
    causes: ['No semanage fcontext rule was added, so restorecon resets the label to the policy default.', 'The regular expression in the rule does not match the path (use "/path(/.*)?").'],
    inspect: ['semanage fcontext -l -C', 'matchpathcon <path>'],
  },
  selinux_port: { causes: ['The port was not added to the port type with semanage port -a -t <type> -p tcp <port>.', 'The protocol or type differs.'], inspect: ['semanage port -l | grep <type>', 'semanage port -l -C'] },
  selinux_boolean: { causes: ['setsebool without -P changes the boolean until the next reboot only.', 'A different boolean was changed.'], inspect: ['getsebool <boolean>', 'semanage boolean -l -C'], persist: 'setsebool without -P is runtime only.' },
  selinux_process_type: { causes: ['The service was started by hand from a shell instead of by systemd, so it runs with the wrong domain.', 'The executable has the wrong file context.'], inspect: ['ps -eZ | grep <process>', 'ls -Z <executable>'] },
  partition_table: { causes: ['The disk has a different label type (msdos vs gpt), or no label was written.', 'The partition table was written to another disk.'], inspect: ['lsblk -o NAME,SIZE,TYPE,PTTYPE', 'parted <disk> print'] },
  partition: {
    causes: ['The size is outside the required range: parted units (MB vs MiB) or fdisk +sizes were miscalculated.', 'The partition type or flag is wrong (lvm, swap, linux).', 'The kernel has not re-read the table (partprobe or udevadm settle).'],
    inspect: ['lsblk <disk>', 'parted <disk> unit MiB print', 'udevadm settle && lsblk -f <disk>'],
  },
  partition_count: { causes: ['Extra or missing partitions on the disk.'], inspect: ['lsblk <disk>', 'parted <disk> print'] },
  filesystem: { causes: ['The file system was created on a different device or partition.', 'A different type was used (xfs vs ext4), or the label is missing.'], inspect: ['lsblk -f', 'blkid <device>'] },
  mount: {
    causes: ['The device is mounted live but /etc/fstab has no (or a wrong) entry, so it is not mounted after reboot.', 'The mount point does not exist or the entry has a typo.', 'Mount options differ from the requirement.'],
    inspect: ['findmnt <mountpoint>', 'findmnt --verify', 'grep <mountpoint> /etc/fstab', 'systemctl daemon-reload && mount -a'],
    persist: 'A manual mount lasts until reboot; only /etc/fstab (or a systemd mount unit) mounts it at boot.',
  },
  fstab: {
    causes: ['The entry uses a device name instead of UUID= (or the reverse, if the task asks for one).', 'The UUID was copied from another device.', 'Field order is wrong: device, mount point, type, options, dump, pass.'],
    inspect: ['findmnt --verify --verbose', 'blkid', 'cat /etc/fstab'],
  },
  fstab_valid: {
    causes: ['An entry refers to a device or UUID that does not exist: the system stops in emergency mode at boot.', 'A typo in the type or options field.'],
    inspect: ['findmnt --verify --verbose', 'mount -a', 'systemctl daemon-reload'],
    persist: 'An fstab error only shows at the next boot, when the system drops to emergency mode. Always run findmnt --verify and mount -a before rebooting.',
  },
  swap: {
    causes: ['swapon was run but /etc/fstab has no swap entry (or the reverse).', 'mkswap was not run, or the size is outside the range.', 'Wrong partition type or device.'],
    inspect: ['swapon --show', 'free -m', 'grep swap /etc/fstab', 'blkid <device>'],
    persist: 'swapon activates swap until reboot; the fstab entry is what activates it at boot.',
  },
  pv: { causes: ['pvcreate ran on a different device or partition.'], inspect: ['pvs', 'lsblk'] },
  vg: {
    causes: ['The volume group name or its physical volumes differ.', 'The physical extent size was not set at creation (vgcreate -s); it cannot be changed safely afterwards.'],
    inspect: ['vgs', 'vgdisplay <vg>', 'pvs -o pv_name,vg_name'],
  },
  lv: {
    causes: ['The size is outside the allowed range: -L takes sizes, -l takes extents (and %FREE or %VG).', 'The logical volume is in a different volume group or has a different name.'],
    inspect: ['lvs -o lv_name,vg_name,lv_size,seg_size_pe', 'vgdisplay <vg> | grep "PE Size"'],
  },
  fs_size: {
    causes: ['The logical volume was extended but the file system was not (lvextend -r, or xfs_growfs / resize2fs afterwards).', 'XFS cannot be shrunk.'],
    inspect: ['df -h <mountpoint>', 'lvs', 'xfs_info <mountpoint>'],
  },
  autofs_mount: {
    causes: ['autofs is not enabled and started, or was not restarted after editing maps.', 'The master map line points to the wrong map file, or the map key/options/location has a typo.', 'The NFS export is not reachable or does not allow this client.'],
    inspect: ['systemctl status autofs', 'cat /etc/auto.master.d/*.autofs', 'automount -m', 'showmount -e <server>', 'journalctl -u autofs -b | tail -20'],
    persist: 'autofs must be enabled to mount on demand after a reboot.',
  },
  ssh_key_login: {
    causes: ['The public key is not in ~/.ssh/authorized_keys of the target user.', 'Permissions are too open: ~/.ssh must be 700 and authorized_keys 600, owned by the user.', 'The key was generated for another user (it must be in the source user\'s ~/.ssh).', 'Wrong SELinux context on ~/.ssh after copying files by hand (restorecon -R ~/.ssh).'],
    inspect: ['ssh -v <user>@<host>', 'ls -laZ ~<user>/.ssh', 'journalctl -u sshd -b | tail'],
  },
  sshd_option: {
    causes: ['The option was set in a file sshd does not read, or a drop-in in /etc/ssh/sshd_config.d with a lower number sets it first (the first value wins).', 'sshd was not reloaded after the change.'],
    inspect: ['sshd -T | grep -i <option>', 'sshd -t', 'grep -ri <option> /etc/ssh/sshd_config /etc/ssh/sshd_config.d/'],
  },
  script: {
    causes: ['The script is not executable (chmod +x) or has no shebang line.', 'Arguments or exit codes differ from the requirement (exit 0 on success, the specified code on error).', 'The script writes to stdout what should go to stderr, or the reverse.'],
    inspect: ['ls -l <path>', 'bash -n <path>', 'head -1 <path>', '<path> <args>; echo "exit=$?"'],
  },
};

export const LOST_ON_REBOOT = 'This check passed before the reboot and failed after it: the change was made at runtime only. Make the configuration persistent and verify with a reboot before submitting.';
