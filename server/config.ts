/**
 * Server configuration. Infrastructure details live in a YAML file (default ./infraforge.config.yaml,
 * override with INFRAFORGE_CONFIG); secrets come only from environment variables and are never sent to the browser.
 */
import fs from 'node:fs';
import path from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { z } from 'zod';

const ipv4 = z.string().regex(/^(\d{1,3}\.){3}\d{1,3}$/);
const cidr4 = z.string().regex(/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/);

export const NetworkConfig = z.object({
  bridge: z.string().min(1),
  vlan: z.number().int().min(1).max(4094).optional(),
  cidr: cidr4,
  gateway: ipv4,
  dns: z.array(ipv4).min(1),
  domain: z.string().default('lab.example.com'),
  pool_start: ipv4,
  pool_end: ipv4,
  /** NIC model for clones. */
  model: z.enum(['virtio', 'e1000']).default('virtio'),
}).strict();
export type TNetworkConfig = z.infer<typeof NetworkConfig>;

export const ConfigSchema = z.object({
  server: z.object({
    host: z.string().default('0.0.0.0'),
    port: z.number().int().default(8080),
    data_dir: z.string().default('./data'),
    session_ttl_hours: z.number().positive().default(12),
    /** Set true when served over HTTPS (reverse proxy); marks cookies Secure. */
    secure_cookies: z.boolean().default(false),
    /** Trust X-Forwarded-* headers from a reverse proxy. */
    trust_proxy: z.boolean().default(false),
  }).strict().default({ host: '0.0.0.0', port: 8080, data_dir: './data', session_ttl_hours: 12, secure_cookies: false, trust_proxy: false }),
  proxmox: z.object({
    api_url: z.url(),
    /** API token id, e.g. infraforge@pve!labs. The secret is read from PVE_TOKEN_SECRET. */
    token_id: z.string().regex(/^[^@\s]+@[^!\s]+![A-Za-z0-9_.-]+$/, 'format user@realm!tokenid'),
    verify_tls: z.boolean().default(true),
    /** PEM CA bundle for a self-signed Proxmox certificate (preferred over verify_tls: false). */
    ca_file: z.string().optional(),
    node: z.string().min(1),
    storage: z.string().min(1),
    pool: z.string().min(1),
    vmid_min: z.number().int().min(100),
    vmid_max: z.number().int(),
    clone_mode: z.enum(['linked', 'full']).default('linked'),
    disk_bus: z.enum(['scsi', 'virtio']).default('scsi'),
    templates: z.record(z.string(), z.number().int().min(100)),
    console: z.object({
      enabled: z.boolean().default(false),
      /** Console-only Proxmox user (user@realm); password from PVE_CONSOLE_PASSWORD. */
      user: z.string().optional(),
    }).strict().default({ enabled: false }),
  }).strict().optional(),
  lab: z.object({
    admin_user: z.string().regex(/^[a-z_][a-z0-9_-]*$/).default('infraforge'),
    ssh_key_file: z.string().default('lab_ed25519'),
    networks: z.record(z.string(), NetworkConfig).default({}),
    repo_base_url: z.url().optional(),
    /** Lab VMs can reach the internet (needed by Flatpak labs that use Flathub). */
    internet: z.boolean().default(false),
    max_instances: z.number().int().positive().default(3),
    default_expiry_minutes: z.number().int().positive().default(180),
    ready_timeout_seconds: z.number().int().positive().default(600),
    reboot_timeout_seconds: z.number().int().positive().default(420),
    reset_strategy: z.enum(['snapshot', 'recreate']).default('snapshot'),
    /** Capacity guard: refuse new labs if the node's free memory would drop below this. */
    memory_reserve_mib: z.number().int().nonnegative().default(4096),
  }).strict().default({ admin_user: 'infraforge', ssh_key_file: 'lab_ed25519', networks: {}, internet: false, max_instances: 3, default_expiry_minutes: 180, ready_timeout_seconds: 600, reboot_timeout_seconds: 420, reset_strategy: 'snapshot', memory_reserve_mib: 4096 }),
}).strict();
export type TConfig = z.infer<typeof ConfigSchema>;

export interface Secrets { pveTokenSecret?: string; pveConsolePassword?: string }

export interface LoadedConfig {
  config: TConfig;
  secrets: Secrets;
  file: string | null;
  dataDir: string;
  /** Problems that keep the lab engine from running, in plain language. */
  labProblems: string[];
}

export function loadConfig(env = process.env): LoadedConfig {
  const file = path.resolve(env.INFRAFORGE_CONFIG ?? 'infraforge.config.yaml');
  let raw: unknown = {};
  let found: string | null = null;
  if (fs.existsSync(file)) {
    raw = loadYaml(fs.readFileSync(file, 'utf8')) ?? {};
    found = file;
  }
  const parsed = ConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid configuration in ${file}:\n${msg}`);
  }
  const config = parsed.data;
  if (env.INFRAFORGE_PORT) config.server.port = Number(env.INFRAFORGE_PORT);
  if (env.INFRAFORGE_DATA_DIR) config.server.data_dir = env.INFRAFORGE_DATA_DIR;
  const secrets: Secrets = { pveTokenSecret: env.PVE_TOKEN_SECRET || undefined, pveConsolePassword: env.PVE_CONSOLE_PASSWORD || undefined };
  const dataDir = path.resolve(config.server.data_dir);

  const labProblems: string[] = [];
  if (!found) labProblems.push(`Nu există fișier de configurare la ${file}. Copiază infraforge.config.example.yaml și completează datele Proxmox și ale rețelei de laborator.`);
  if (!config.proxmox) labProblems.push('Secțiunea "proxmox" lipsește din configurare.');
  else {
    if (!secrets.pveTokenSecret) labProblems.push('PVE_TOKEN_SECRET nu este setat (partea secretă a tokenului API Proxmox).');
    if (config.proxmox.vmid_max <= config.proxmox.vmid_min) labProblems.push('proxmox.vmid_max trebuie să fie mai mare decât vmid_min.');
    if (Object.keys(config.proxmox.templates).length === 0) labProblems.push('proxmox.templates nu asociază niciun profil de șablon unui VMID.');
    if (config.proxmox.console.enabled && (!config.proxmox.console.user || !secrets.pveConsolePassword)) labProblems.push('proxmox.console este activată, dar lipsește console.user sau PVE_CONSOLE_PASSWORD.');
  }
  if (Object.keys(config.lab.networks).length === 0) labProblems.push('lab.networks nu definește nicio rețea de laborator.');
  return { config, secrets, file: found, dataDir, labProblems };
}
