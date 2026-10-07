/** Exam-style task catalog: short tasks without hints, practised one by one and drawn at random into Mock exam 5. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta } from '../meta.tsx';
import type { ExamTaskCategory, ExamTaskSummary, Level } from '../types.ts';
import { Alert, Empty, ErrorBox, LEVEL_LABEL, LevelBadge, Loading, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

export const CATEGORY_RO: Record<ExamTaskCategory, string> = {
  users: 'Utilizatori și grupuri', permissions: 'Permisiuni', files: 'Fișiere și unelte', packages: 'Software',
  systemd: 'Servicii și sistemul în funcțiune', networking: 'Rețea', selinux: 'SELinux', firewall: 'firewalld',
  storage: 'Partiții și sisteme de fișiere', lvm: 'LVM', nfs: 'NFS și autofs', shell: 'Scripturi shell',
  boot: 'Pornire și recuperare',
};
const ORDER = Object.keys(CATEGORY_RO) as ExamTaskCategory[];
const REQ_RO: Record<string, string> = { repo: 'oglindă de pachete', internet: 'internet', console: 'consolă serială' };

export function ExamTasksPage() {
  useTitle('Sarcini de examen');
  const m = useMeta();
  const r = useApi<ExamTaskSummary[]>('/api/exam-tasks');
  const [level, setLevel] = useState<Level | 'all'>('all');
  const [status, setStatus] = useState<'all' | 'new' | 'passed'>('all');
  const [q, setQ] = useState('');
  const generated = m.meta.exams.find((e) => e.generated);
  const tasks = useMemo(() => (r.data ?? [])
    .filter((t) => level === 'all' || t.level === level)
    .filter((t) => status === 'all' || (status === 'passed' ? t.status === 'passed' : t.status !== 'passed'))
    .filter((t) => !q || `${t.id} ${t.title} ${t.summary} ${t.objectives.join(' ')}`.toLowerCase().includes(q.toLowerCase())), [r.data, level, status, q]);
  if (r.loading) return <Loading label="Se încarcă catalogul…" />;
  if (!r.data) return <div className="page"><ErrorBox error={r.error} /></div>;
  const passed = r.data.filter((t) => t.status === 'passed').length;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Sarcini de examen</h1>
          <p>Sarcini scurte, scrise ca la examenul practic: cerința și atât, fără indicii, evaluate după starea sistemului și după o repornire. Exersează-le una câte una, apoi combină-le într-un examen complet.</p>
        </div>
      </div>
      <Alert kind="info" icon="flag">
        {r.data.length} sarcini în {ORDER.filter((c) => r.data!.some((t) => t.category === c)).length} domenii · ai promovat {passed}.
        {generated && <> <Link to="/exam">{generated.title}</Link> alege la fiecare încercare un set nou din acest catalog.</>}
      </Alert>
      <div className="filter-bar mt">
        <input type="search" placeholder="Filtrează după nume sau obiectiv" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />
        <div className="seg">
          <button className={level === 'all' ? 'active' : ''} onClick={() => setLevel('all')}>Toate nivelurile</button>
          {(['foundation', 'intermediate', 'advanced'] as Level[]).map((l) => <button key={l} className={level === l ? 'active' : ''} onClick={() => setLevel(l)}>{LEVEL_LABEL[l]}</button>)}
        </div>
        <div className="seg">
          <button className={status === 'all' ? 'active' : ''} onClick={() => setStatus('all')}>Toate</button>
          <button className={status === 'new' ? 'active' : ''} onClick={() => setStatus('new')}>Nepromovate</button>
          <button className={status === 'passed' ? 'active' : ''} onClick={() => setStatus('passed')}>Promovate</button>
        </div>
      </div>
      {tasks.length === 0 ? <Empty>Nicio sarcină nu se potrivește.</Empty> : ORDER.map((c) => {
        const list = tasks.filter((t) => t.category === c);
        if (!list.length) return null;
        return (
          <section key={c} className="mt">
            <h2 style={{ marginBottom: 10 }}>{CATEGORY_RO[c]} <span className="muted small">· {list.length}</span></h2>
            <div className="grid auto">
              {list.map((t) => (
                <Link key={t.id} to={`/labs/${t.id}`} className="lab-tile mode-exam-task">
                  <div className="row"><span className="lab-id">{t.id}</span><span className="grow" />
                    {t.status === 'passed' ? <span className="badge ok"><Icon name="check" width={11} /> promovată</span> : t.status === 'attempted' ? <span className="badge warn">încercată</span> : null}
                  </div>
                  <h3>{t.title}</h3>
                  <p>{t.summary}</p>
                  <div className="row wrap" style={{ gap: 5 }}>
                    <LevelBadge level={t.level} />
                    <span className="badge outline">{t.points} puncte</span>
                    <span className="badge outline"><Icon name="clock" width={11} /> {t.minutes} min</span>
                    <span className="badge outline"><Icon name="server" width={11} /> {t.nodes}</span>
                    {t.disks > 0 && <span className="badge outline"><Icon name="disk" width={11} /> {t.disks}</span>}
                    {t.requires.map((x) => <span key={x} className={`badge ${t.runnable ? 'outline' : 'warn'}`} title={t.runnable ? undefined : 'Nu este configurat pe acest server'}>{REQ_RO[x] ?? x}</span>)}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
