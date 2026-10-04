# RHEL 10 template preparation

Every lab VM is a clone of one prepared RHEL 10 template. The template must boot unattended, take its address, user
and SSH key from cloud-init, and contain every package the labs use, because clones are **not** registered with Red
Hat and normally cannot download packages.

## Subscription rules

- Use your own subscription (for example the free Red Hat Developer subscription) to download RHEL 10 and to install
  packages **while building the template**.
- Unregister the template before converting it. Clones must never be registered: they are short-lived and would
  pile up as registered systems.
- Never put Red Hat credentials, activation keys or offline tokens in this repository, the InfraForge
  configuration, a cloud-init snippet or the template's disk.

## 1. Create the VM

Download the RHEL 10 DVD ISO (or the KVM guest image) from the Red Hat customer or developer portal. In Proxmox:

| Setting | Value |
|---|---|
| Machine | q35 |
| BIOS | OVMF (UEFI) with an EFI disk, or SeaBIOS; both work |
| SCSI controller | VirtIO SCSI single |
| Disk | `scsi0`, 20 GiB, on storage that supports linked clones (LVM-thin, ZFS, Ceph) |
| CPU / RAM | 2 cores, 2048 MiB |
| Network | `virtio` on the lab bridge |
| QEMU guest agent | enabled (Options → QEMU Guest Agent) |
| Cloud-init drive | Hardware → Add → CloudInit Drive (`ide2`) |
| Serial port | `serial0: socket` (only needed for the serial console) |

The SCSI bus matters: lab text and checks refer to the extra disks as `/dev/sdb`, `/dev/sdc`, `/dev/sdd`, which is
how they appear with `proxmox.disk_bus: scsi`.

Install RHEL 10 with the **Minimal Install** environment, a standard partition layout with LVM (the default), and
SELinux enforcing (the default). Set a root password only you know; learners work through `sudo -i` from the
platform account and never need it.

## 2. Packages

Register temporarily, install, then unregister:

```bash
subscription-manager register            # interactive; credentials stay on this console
dnf -y update
dnf -y install cloud-init cloud-utils-growpart qemu-guest-agent \
  bash-completion vim-enhanced man-pages man-db tar bzip2 gzip xz file rsync curl tree plocate \
  policycoreutils-python-utils setroubleshoot-server \
  firewalld chrony tuned at cronie rsyslog logrotate \
  lvm2 xfsprogs e2fsprogs dosfstools parted \
  nfs-utils autofs \
  httpd \
  flatpak python3
mandb -q                                  # build the man -k index once
systemctl enable qemu-guest-agent firewalld chronyd tuned crond atd rsyslog
systemctl disable httpd nfs-server autofs 2>/dev/null || true
```

Why each group is there:

| Packages | Used by |
|---|---|
| `cloud-init`, `cloud-utils-growpart`, `qemu-guest-agent` | provisioning, address, SSH key, fallback channel when a learner breaks SSH |
| `policycoreutils-python-utils`, `setroubleshoot-server` | `semanage` and `sealert` in the SELinux lessons and labs |
| `firewalld`, `chrony`, `tuned`, `at`, `cronie`, `rsyslog`, `logrotate` | services the RHCSA objectives cover (rsyslog for the log-file lessons) |
| `lvm2`, `xfsprogs`, `e2fsprogs`, `dosfstools`, `parted` | storage and LVM labs |
| `nfs-utils`, `autofs` | NFS server (managed node) and NFS client labs |
| `httpd` | web scenarios for SELinux and firewall labs (left disabled; labs enable it) |
| `file`, `tar`, `bzip2`, `xz` | the archive check and archive tasks |
| `man-pages`, `man-db`, `tree`, `plocate` | documentation and essential-tools lessons and labs (keep package documentation: do not set `tsflags=nodocs`) |
| `flatpak` | Flatpak labs (the remote and applications come from the internet, see `lab.internet`) |
| `python3` | small TCP services some scenarios start |

Then remove the registration:

```bash
subscription-manager unregister
subscription-manager clean
dnf clean all
```

## 3. Serial console and GRUB (optional, for boot-level labs)

So that the GRUB menu and the kernel console appear on the serial line, and the menu is not hidden:

```bash
grubby --update-kernel=ALL --args="console=tty0 console=ttyS0,115200n8"
cat >> /etc/default/grub <<'EOF'
GRUB_TERMINAL="serial console"
GRUB_SERIAL_COMMAND="serial --speed=115200"
EOF
sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=5/' /etc/default/grub
grub2-editenv - unset menu_auto_hide
grub2-mkconfig -o /boot/grub2/grub.cfg
```

Test it once on the template: reboot, open the serial console in Proxmox (`qm terminal <vmid>`), press `e` in the
menu, and confirm you can edit the `linux` line. Practise `rd.break` here before you build labs on it.

## 4. Seal the template

Remove everything that must be unique per clone, then shut down:

```bash
cloud-init clean --logs --seed
rm -f /etc/ssh/ssh_host_*
rm -f /etc/NetworkManager/system-connections/*
truncate -s 0 /etc/machine-id
rm -f /var/lib/systemd/random-seed
journalctl --rotate && journalctl --vacuum-time=1s
rm -rf /tmp/* /var/tmp/*
history -c
poweroff
```

Do not create the platform account yourself: cloud-init creates it in every clone from `ciuser` (the
`lab.admin_user` setting) with the platform's public key and password-less sudo, as the default RHEL cloud-init
configuration does for its default user.

Convert the VM to a template (`qm template <vmid>`) and put its VMID in `proxmox.templates`.

## 5. What InfraForge does to each clone

1. Clones the template into the lab pool and sets CPU, memory, the cloud-init user and key, a static address from
   the lab pool, DNS, the search domain, extra disks (`serial=ifrd1…`) and NICs. Automatic package upgrades by
   cloud-init are switched off.
2. Starts the VM and waits for SSH, `cloud-init status --wait` and `systemctl is-system-running`.
3. Discovers the extra disks (by serial) and NICs (by MAC), sets the host name, writes the lab hosts to `/etc/hosts`,
   and disables cloud-init so that later reboots leave the learner's changes alone.
4. Runs the lab's setup and fault components as root, verifies the faults took effect, and takes the `ifr-baseline`
   snapshot that **Reset** rolls back to.

## 6. Local repository mirror (optional)

Labs that teach repository configuration and package installation (`requires: [repo]`) need a BaseOS and AppStream
mirror on the lab network. On a registered RHEL 10 machine:

```bash
dnf -y install dnf-plugins-core createrepo_c httpd
reposync --repoid=rhel-10-for-x86_64-baseos-rpms   -p /var/www/html/rhel10 --download-metadata --newest-only
reposync --repoid=rhel-10-for-x86_64-appstream-rpms -p /var/www/html/rhel10 --download-metadata --newest-only
mv /var/www/html/rhel10/rhel-10-for-x86_64-baseos-rpms    /var/www/html/rhel10/BaseOS
mv /var/www/html/rhel10/rhel-10-for-x86_64-appstream-rpms /var/www/html/rhel10/AppStream
restorecon -R /var/www/html/rhel10
systemctl enable --now httpd
firewall-cmd --permanent --add-service=http && firewall-cmd --reload
```

Set `lab.repo_base_url: http://<mirror>/rhel10`. Labs see it as `{{lab.baseos_url}}` and `{{lab.appstream_url}}`.
Keep the mirror on the lab network only, and keep its use within the terms of your subscription.

## 7. Verify the template

Start **USR-01**. Then, in the lab terminal:

```bash
rpm -q cloud-init qemu-guest-agent policycoreutils-python-utils nfs-utils autofs httpd file rsyslog flatpak
getenforce                      # Enforcing
lsblk                           # sda (system) only for the base profile; sdb..sdd for storage labs
systemctl is-enabled qemu-guest-agent
```
