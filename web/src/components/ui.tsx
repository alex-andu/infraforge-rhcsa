/** Small shared UI pieces and formatting helpers. */
import { useEffect, type ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';
import type { LabMode, LabState, Level } from '../types.ts';

export const Spinner = ({ lg }: { lg?: boolean }) => <span className={`spinner${lg ? ' lg' : ''}`} />;
export const Loading = ({ label = 'Se încarcă…' }: { label?: string }) => <div className="center"><Spinner /> {label}</div>;

export function ErrorBox({ error, title }: { error: string | null | undefined; title?: string }) {
  if (!error) return null;
  return <div className="alert bad"><Icon name="alert" /><div>{title && <b>{title}<br /></b>}{error}</div></div>;
}

export function Alert({ kind, icon, children }: { kind: 'ok' | 'bad' | 'warn' | 'info'; icon?: IconName; children: ReactNode }) {
  return <div className={`alert ${kind}`}><Icon name={icon ?? (kind === 'ok' ? 'check' : kind === 'info' ? 'info' : 'alert')} /><div className="grow">{children}</div></div>;
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

export function Bar({ value, kind, thin }: { value: number; kind?: 'ok' | 'warn' | 'bad' | 'info'; thin?: boolean }) {
  return <div className={`bar${kind ? ` ${kind}` : ''}${thin ? ' thin' : ''}`}><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}
export const scoreKind = (v: number | null | undefined): 'ok' | 'warn' | 'bad' | undefined => v === null || v === undefined ? undefined : v >= 80 ? 'ok' : v >= 50 ? 'warn' : 'bad';

export function Ring({ value, size = 132, stroke = 11, label, sub, color }: { value: number; size?: number; stroke?: number; label?: ReactNode; sub?: ReactNode; color?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color ?? 'var(--accent)'} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(c * Math.max(0, Math.min(100, value))) / 100} ${c}`} style={{ transition: 'stroke-dasharray .6s ease' }} />
      </svg>
      <div className="ring-label"><div className="ring-value">{label ?? `${Math.round(value)}%`}</div>{sub && <div className="ring-sub">{sub}</div>}</div>
    </div>
  );
}

export function Modal({ title, children, onClose, wide, actions }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; actions?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return <div className="tabs" role="tablist">{tabs.map((t) => <button key={t.id} role="tab" aria-selected={t.id === value} className={t.id === value ? 'active' : ''} onClick={() => onChange(t.id)}>{t.label}</button>)}</div>;
}

export const MODE_LABEL: Record<LabMode, string> = { guided: 'Ghidat', assisted: 'Asistat', independent: 'Independent', troubleshooting: 'Depanare', 'exam-task': 'Sarcină de examen', command: 'Laborator de comandă' };
const MODE_KIND: Record<LabMode, string> = { guided: 'info', assisted: 'ok', independent: 'accent', troubleshooting: 'bad', 'exam-task': 'violet', command: 'warn' };
export const ModeBadge = ({ mode }: { mode: LabMode }) => <span className={`badge ${MODE_KIND[mode]}`}>{MODE_LABEL[mode]}</span>;
export const LEVEL_LABEL: Record<Level, string> = { foundation: 'Fundamente', intermediate: 'Intermediar', advanced: 'Avansat' };
export const LevelBadge = ({ level }: { level: Level }) => <span className="badge outline">{LEVEL_LABEL[level] ?? level}</span>;

const STATE_KIND: Record<LabState, string> = { pending: 'info', provisioning: 'info', preparing: 'info', ready: 'ok', running: 'ok', grading: 'accent', passed: 'ok', failed: 'bad', resetting: 'warn', destroying: 'warn', destroyed: '', error: 'bad' };
export const STATE_LABEL: Record<LabState, string> = { pending: 'În așteptare', provisioning: 'Se creează', preparing: 'Se pregătește', ready: 'Pregătit', running: 'În lucru', grading: 'Se evaluează', passed: 'Promovat', failed: 'Nepromovat', resetting: 'Se resetează', destroying: 'Se șterge', destroyed: 'Șters', error: 'Eroare' };
export const BUSY_STATES: LabState[] = ['pending', 'provisioning', 'preparing', 'grading', 'resetting', 'destroying'];
export function StateBadge({ state }: { state: LabState }) {
  const busy = BUSY_STATES.includes(state);
  return <span className={`badge ${STATE_KIND[state]}`}><span className={`dot ${STATE_KIND[state]}${busy ? ' pulse' : ''}`} />{STATE_LABEL[state]}</span>;
}

export function fmtDuration(s: number | null | undefined) {
  if (s === null || s === undefined) return '—';
  s = Math.round(s);
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60;
  return h ? `${h}h ${m}m` : m ? `${m}m ${sec.toString().padStart(2, '0')}s` : `${sec}s`;
}
export function fmtClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ''}${(h ? m.toString().padStart(2, '0') : m.toString())}:${(s % 60).toString().padStart(2, '0')}`;
}
export function fmtAgo(at: number | null | undefined) {
  if (!at) return '—';
  const d = (Date.now() - at) / 1000;
  if (d < 60) return 'chiar acum';
  if (d < 3600) return `acum ${Math.floor(d / 60)} min`;
  if (d < 86400) return `acum ${Math.floor(d / 3600)} h`;
  if (d < 86400 * 7) { const n = Math.floor(d / 86400); return n === 1 ? 'ieri' : `acum ${n} zile`; }
  return new Date(at).toLocaleDateString('ro-RO');
}
export const fmtDate = (at: number | null | undefined) => (at ? new Date(at).toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v)}%`);

export function useTitle(title: string) {
  useEffect(() => { document.title = title ? `${title} · InfraForge RHCSA` : 'InfraForge RHCSA'; }, [title]);
}

export function Sparkline({ values, width = 160, height = 36, max = 100, threshold }: { values: number[]; width?: number; height?: number; max?: number; threshold?: number }) {
  if (values.length === 0) return null;
  const pts = values.map((v, i) => [values.length === 1 ? width / 2 : (i / (values.length - 1)) * (width - 8) + 4, height - 4 - (v / max) * (height - 8)]);
  return (
    <svg className="spark" width={width} height={height}>
      {threshold !== undefined && <line x1={0} x2={width} y1={height - 4 - (threshold / max) * (height - 8)} y2={height - 4 - (threshold / max) * (height - 8)} stroke="var(--border-strong)" strokeDasharray="3 3" />}
      <polyline fill="none" stroke="var(--accent)" strokeWidth={2} points={pts.map((p) => p.join(',')).join(' ')} />
      {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={3} fill={threshold !== undefined && values[i] >= threshold ? 'var(--ok)' : 'var(--accent)'} />)}
    </svg>
  );
}
