import { Link, useLocation } from 'react-router';
import { useApi } from '../api.ts';
import type { SearchResults } from '../types.ts';
import { Empty, ErrorBox, Loading, useTitle } from '../components/ui.tsx';
import { Icon, type IconName } from '../components/icons.tsx';

const GROUPS: { id: string; label: string; icon: IconName }[] = [
  { id: 'lessons', label: 'Lecții', icon: 'book' },
  { id: 'errors', label: 'Biblioteca de erori', icon: 'bug' },
  { id: 'commands', label: 'Comenzi', icon: 'terminal' },
  { id: 'labs', label: 'Laboratoare', icon: 'flask' },
  { id: 'troubleshooting', label: 'Depanare', icon: 'wrench' },
  { id: 'objectives', label: 'Obiectivele examenului', icon: 'target' },
  { id: 'glossary', label: 'Glosar', icon: 'glossary' },
  { id: 'cases', label: 'De ce a eșuat?', icon: 'help' },
  { id: 'cheatsheets', label: 'Fișe de recapitulare', icon: 'sheet' },
  { id: 'reference', label: 'Referință rapidă', icon: 'bookmark' },
  { id: 'exams', label: 'Examene de probă', icon: 'timer' },
];

export function SearchPage() {
  const q = new URLSearchParams(useLocation().search).get('q') ?? '';
  useTitle(`Căutare: ${q}`);
  const r = useApi<SearchResults>(q ? `/api/search?q=${encodeURIComponent(q)}` : null);
  const total = Object.values(r.data ?? {}).reduce((s, g) => s + g.length, 0);
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Căutare</h1><p>{q ? <>Rezultate pentru <b className="mono">{q}</b></> : 'Caută în lecții, comenzi, laboratoare, scenarii de depanare, obiective și glosar. Încearcă un mesaj de eroare, o comandă sau un concept (termenii tehnici sunt în engleză).'}</p></div></div>
      {r.loading && <Loading label="Se caută…" />}
      <ErrorBox error={r.error} />
      {r.data && total === 0 && <Empty>Niciun rezultat pentru „{q}”. Încearcă mai puține cuvinte sau numele unei comenzi.</Empty>}
      {r.data && GROUPS.filter((g) => r.data![g.id]?.length).map((g) => (
        <section key={g.id} className="mb">
          <h3 className="row muted" style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.07em' }}><Icon name={g.icon} width={14} /> {g.label}</h3>
          <div className="card flush">
            {r.data![g.id].map((x) => (
              <Link key={x.url} to={x.url} className="list-item" style={{ borderRadius: 0, borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{x.title}</div>
                  {x.context && <div className="small muted ellipsis">{x.context}</div>}
                  {x.snippet && <div className="small" style={{ color: 'var(--text-2)', marginTop: 3 }}>{x.snippet}</div>}
                </div>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
