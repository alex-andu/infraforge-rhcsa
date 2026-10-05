/** The error / symptom library and the "Why did this fail?" case studies. */
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { Area, CaseStudy, CaseSummary, ErrorEntry } from '../types.ts';
import { Markdown } from '../components/Markdown.tsx';
import { Alert, Empty, ErrorBox, Loading, ModeBadge, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

export const AREA_RO: Record<Area, string> = {
  tools: 'Unelte esențiale', users: 'Utilizatori și sudo', permissions: 'Permisiuni', processes: 'Procese', systemd: 'systemd și servicii',
  boot: 'Boot și recuperare', logs: 'Jurnale', packages: 'Pachete', networking: 'Rețea', ssh: 'SSH', firewall: 'firewalld',
  selinux: 'SELinux', storage: 'Stocare', lvm: 'LVM', nfs: 'NFS și autofs', shell: 'Scripturi shell',
};
const AREAS = Object.keys(AREA_RO) as Area[];

function AreaFilter({ present, value, onChange }: { present: Set<Area>; value: Area | 'all'; onChange: (a: Area | 'all') => void }) {
  return (
    <div className="chip-list">
      <button className={`badge ${value === 'all' ? 'info' : 'outline'}`} onClick={() => onChange('all')}>Toate</button>
      {AREAS.filter((a) => present.has(a)).map((a) => <button key={a} className={`badge ${value === a ? 'info' : 'outline'}`} onClick={() => onChange(a)}>{AREA_RO[a]}</button>)}
    </div>
  );
}

const matches = (q: string, text: string) => q.trim().toLowerCase().split(/\s+/).every((w) => text.toLowerCase().includes(w));

function useLinks() {
  const m = useMeta();
  const lesson = (id: string) => <Link key={id} to={`/learn/${id}`}>{m.lessons.get(id)?.title ?? id}</Link>;
  const lab = (id: string) => {
    const l = m.labs.get(id);
    return l ? <Link key={id} to={labUrl(l)} className="row" style={{ gap: 6, display: 'inline-flex' }}><span className="mono">{id}</span> {l.title} <ModeBadge mode={l.mode} /></Link> : <span key={id} className="mono">{id}</span>;
  };
  return { lesson, lab };
}

// ------------------------------------------------------------------ error library

export function ErrorsPage() {
  const { id } = useParams();
  const r = useApi<ErrorEntry[]>('/api/errors');
  const [q, setQ] = useState('');
  const [area, setArea] = useState<Area | 'all'>('all');
  useTitle(id ? (r.data?.find((e) => e.id === id)?.title ?? 'Biblioteca de erori') : 'Biblioteca de erori');
  const list = useMemo(() => (r.data ?? [])
    .filter((e) => area === 'all' || e.areas.includes(area))
    .filter((e) => !q || matches(q, `${e.title} ${e.messages.join(' ')} ${e.summary} ${e.causes.map((c) => c.title).join(' ')}`)), [r.data, q, area]);
  if (r.loading) return <Loading />;
  if (!r.data) return <div className="page"><ErrorBox error={r.error} /></div>;
  if (id) {
    const e = r.data.find((x) => x.id === id);
    return e ? <ErrorDetail e={e} all={r.data} /> : <div className="page"><Empty>Intrarea nu există. <Link to="/errors">Înapoi la bibliotecă</Link></Empty></div>;
  }
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Biblioteca de erori</h1><p>Lipește mesajul de eroare sau descrie simptomul. Fiecare intrare îți arată cauzele posibile, cum o dovedești pe fiecare, cum repari corect și cum verifici. Conținutul este în engleză, ca mesajele din sistem.</p></div></div>
      <div className="filter-bar">
        <input type="search" autoFocus placeholder="ex. permission denied, emergency mode, 403…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 360 }} />
        <span className="small muted">{list.length} din {r.data.length}</span>
      </div>
      <div className="mb"><AreaFilter present={new Set(r.data.flatMap((e) => e.areas))} value={area} onChange={setArea} /></div>
      {list.length === 0 ? <Empty>Nimic nu se potrivește. Încearcă un cuvânt din mesaj sau <Link to={`/search?q=${encodeURIComponent(q)}`}>caută peste tot</Link>.</Empty> : (
        <div className="stack" style={{ gap: 8 }}>
          {list.map((e) => (
            <Link key={e.id} to={`/errors/${e.id}`} className="card tile" style={{ textDecoration: 'none', color: 'inherit', padding: '12px 16px' }}>
              <div className="row" style={{ alignItems: 'baseline' }}>
                <b className="grow">{e.title}</b>
                <span className="small muted nowrap">{e.causes.length} cauze posibile</span>
              </div>
              {e.messages.length > 0 && <div style={{ marginTop: 4 }}>{e.messages.slice(0, 3).map((x) => <span key={x} className="mono-msg">{x}</span>)}</div>}
              <div className="chip-list" style={{ marginTop: 6 }}>{e.areas.map((a) => <span key={a} className="badge outline">{AREA_RO[a]}</span>)}</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function ErrorDetail({ e, all }: { e: ErrorEntry; all: ErrorEntry[] }) {
  const { lesson, lab } = useLinks();
  const cases = useApi<CaseSummary[]>(e.cases.length ? '/api/cases' : null);
  return (
    <div className="page narrow">
      <div className="small"><Link to="/errors"><Icon name="left" width={12} /> Biblioteca de erori</Link></div>
      <h1 style={{ margin: '6px 0 4px' }}>{e.title}</h1>
      <div className="chip-list mb">{e.areas.map((a) => <span key={a} className="badge outline">{AREA_RO[a]}</span>)}</div>
      {e.messages.length > 0 && <div className="mb">{e.messages.map((x) => <span key={x} className="mono-msg">{x}</span>)}</div>}
      <Markdown source={e.summary} />
      <h2 style={{ marginTop: 18 }}>Cauze posibile, de verificat în ordine</h2>
      {e.causes.map((c, i) => (
        <div key={i} className="cause">
          <div className="cause-head"><span className="cause-n">{i + 1}</span><b>{c.title}</b></div>
          <table className="evidence"><tbody>{c.evidence.map((v, j) => <tr key={j}><td><code>{v.run}</code></td><td className="muted">{v.look_for}</td></tr>)}</tbody></table>
          <div className="small muted" style={{ fontWeight: 600, marginBottom: 2 }}>Reparare</div>
          <Markdown source={c.fix} />
          {c.verify && <div className="small"><b>Verifică:</b> <code>{c.verify}</code></div>}
          {(c.lesson || c.lab) && <div className="small muted mt">{c.lesson && <>Lecție: {lesson(c.lesson)}</>}{c.lesson && c.lab && ' · '}{c.lab && <>Exersează: {lab(c.lab)}</>}</div>}
        </div>
      ))}
      {e.never && <Alert kind="bad" icon="alert"><b>Ce nu face</b><Markdown source={e.never} /></Alert>}
      {e.cases.length > 0 && cases.data && (
        <><h3 className="mt">Studii de caz</h3><ul>{e.cases.map((id) => <li key={id}><Link to={`/why/${id}`}>{cases.data!.find((c) => c.id === id)?.title ?? id}</Link></li>)}</ul></>
      )}
      {e.related.length > 0 && (
        <><h3 className="mt">Vezi și</h3><ul>{e.related.map((id) => <li key={id}><Link to={`/errors/${id}`}>{all.find((x) => x.id === id)?.title ?? id}</Link></li>)}</ul></>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ "Why did this fail?"

export function CasesPage() {
  const { id } = useParams();
  return id ? <CaseDetail id={id} /> : <CaseList />;
}

function CaseList() {
  useTitle('De ce a eșuat?');
  const r = useApi<CaseSummary[]>('/api/cases');
  const [q, setQ] = useState('');
  const [area, setArea] = useState<Area | 'all'>('all');
  if (r.loading) return <Loading />;
  if (!r.data) return <div className="page"><ErrorBox error={r.error} /></div>;
  const list = r.data.filter((c) => (area === 'all' || c.areas.includes(area)) && (!q || matches(q, `${c.title} ${c.summary} ${c.takeaway}`)));
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>De ce a eșuat?</h1><p>Studii de caz scurte: un administrator face ceva ce pare corect, iar rezultatul se strică mai târziu, după o repornire, de pe altă mașină sau pentru alt utilizator. Fiecare arată ce s-a făcut, ce s-a observat, mecanismul, reparația și verificarea. Conținutul este în engleză.</p></div></div>
      <div className="filter-bar"><input type="search" placeholder="Filtrează studiile de caz" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 300 }} /><span className="small muted">{list.length} din {r.data.length}</span></div>
      <div className="mb"><AreaFilter present={new Set(r.data.flatMap((c) => c.areas))} value={area} onChange={setArea} /></div>
      {list.length === 0 ? <Empty>Niciun studiu de caz nu se potrivește.</Empty> : (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
          {list.map((c) => (
            <Link key={c.id} to={`/why/${c.id}`} className="card tile" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div style={{ fontWeight: 650, marginBottom: 4 }}>{c.title}</div>
              <div className="small muted">{c.summary}</div>
              <div className="chip-list mt">{c.areas.map((a) => <span key={a} className="badge outline">{AREA_RO[a]}</span>)}</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function CaseDetail({ id }: { id: string }) {
  const r = useApi<CaseStudy>(`/api/cases/${id}`);
  const errors = useApi<ErrorEntry[]>(r.data?.errors.length ? '/api/errors' : null);
  const { lesson, lab } = useLinks();
  useTitle(r.data?.title ?? 'De ce a eșuat?');
  if (r.loading) return <Loading />;
  if (!r.data) return <div className="page"><ErrorBox error={r.error} /></div>;
  const c = r.data;
  const part = (title: string, md: string) => <section className="mt"><h2 style={{ fontSize: 17 }}>{title}</h2><Markdown source={md} /></section>;
  return (
    <div className="page narrow">
      <div className="small"><Link to="/why"><Icon name="left" width={12} /> De ce a eșuat?</Link></div>
      <h1 style={{ margin: '6px 0 4px' }}>{c.title}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{c.summary}</p>
      <div className="chip-list mb">{c.areas.map((a) => <span key={a} className="badge outline">{AREA_RO[a]}</span>)}</div>
      <article className="lesson-body" style={{ maxWidth: 'none' }}>
        {part('Situația', c.story)}
        {part('Ce s-a făcut', c.did)}
        {part('Ce s-a întâmplat', c.observed)}
        {part('De ce', c.why)}
        {part('Reparația', c.fix)}
        {part('Verificarea', c.verify)}
      </article>
      <Alert kind="info" icon="bulb"><b>De reținut:</b> {c.takeaway}</Alert>
      {(c.lessons.length > 0 || c.labs.length > 0 || c.errors.length > 0) && (
        <div className="card mt">
          {c.lessons.length > 0 && <div className="mb"><div className="card-title">Lecții</div>{c.lessons.map((l) => <div key={l}>{lesson(l)}</div>)}</div>}
          {c.labs.length > 0 && <div className="mb"><div className="card-title">Exersează</div>{c.labs.map((l) => <div key={l}>{lab(l)}</div>)}</div>}
          {c.errors.length > 0 && <div><div className="card-title">În biblioteca de erori</div>{c.errors.map((e) => <div key={e}><Link to={`/errors/${e}`}>{errors.data?.find((x) => x.id === e)?.title ?? e}</Link></div>)}</div>}
        </div>
      )}
    </div>
  );
}
