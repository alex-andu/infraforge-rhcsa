import { Link, useLocation } from 'react-router';
import { useApi } from '../api.ts';
import type { SearchResults } from '../types.ts';
import { Empty, ErrorBox, Loading, useTitle } from '../components/ui.tsx';
import { Icon, type IconName } from '../components/icons.tsx';

const GROUPS: { id: string; label: string; icon: IconName }[] = [
  { id: 'lessons', label: 'Lessons', icon: 'book' },
  { id: 'commands', label: 'Commands', icon: 'terminal' },
  { id: 'labs', label: 'Labs', icon: 'flask' },
  { id: 'troubleshooting', label: 'Troubleshooting', icon: 'wrench' },
  { id: 'objectives', label: 'Exam objectives', icon: 'target' },
  { id: 'glossary', label: 'Glossary', icon: 'glossary' },
  { id: 'exams', label: 'Mock exams', icon: 'timer' },
];

export function SearchPage() {
  const q = new URLSearchParams(useLocation().search).get('q') ?? '';
  useTitle(`Search: ${q}`);
  const r = useApi<SearchResults>(q ? `/api/search?q=${encodeURIComponent(q)}` : null);
  const total = Object.values(r.data ?? {}).reduce((s, g) => s + g.length, 0);
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Search</h1><p>{q ? <>Results for <b className="mono">{q}</b></> : 'Search lessons, commands, labs, troubleshooting scenarios, objectives and the glossary. Try an error message, a command, or a concept.'}</p></div></div>
      {r.loading && <Loading label="Searching…" />}
      <ErrorBox error={r.error} />
      {r.data && total === 0 && <Empty>Nothing found for “{q}”. Try fewer words or a command name.</Empty>}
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
