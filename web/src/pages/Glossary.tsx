import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMeta } from '../meta.tsx';
import { Markdown } from '../components/Markdown.tsx';
import { Empty, useTitle } from '../components/ui.tsx';

export function GlossaryPage() {
  useTitle('Glosar');
  const { id } = useParams();
  const m = useMeta();
  const [q, setQ] = useState('');
  const terms = [...m.meta.terms].sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' }))
    .filter((t) => !q || `${t.term} ${t.expansion ?? ''} ${t.definition}`.toLowerCase().includes(q.toLowerCase()));
  const letters = [...new Set(terms.map((t) => t.term[0].toUpperCase()))];
  useEffect(() => { if (id) setTimeout(() => document.getElementById(`term-${id}`)?.scrollIntoView({ block: 'center' }), 50); }, [id]);
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Glosar</h1><p>Termenii folosiți în lecții și laboratoare. Ține cursorul pe un termen subliniat din orice lecție ca să-i vezi definiția.</p></div></div>
      <div className="filter-bar">
        <input type="search" placeholder="Filtrează termenii" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 300 }} />
        <div className="row wrap" style={{ gap: 3 }}>{letters.map((l) => <a key={l} href={`#letter-${l}`} className="badge outline" style={{ textDecoration: 'none' }}>{l}</a>)}</div>
      </div>
      {terms.length === 0 && <Empty>Niciun termen nu se potrivește.</Empty>}
      {letters.map((l) => (
        <section key={l} id={`letter-${l}`}>
          <h2 className="mono" style={{ color: 'var(--accent)', marginTop: 20 }}>{l}</h2>
          {terms.filter((t) => t.term[0].toUpperCase() === l).map((t) => (
            <div key={t.id} id={`term-${t.id}`} className="card" style={{ marginBottom: 8, padding: '12px 16px', borderColor: id === t.id ? 'var(--accent)' : undefined }}>
              <div className="row"><b>{t.term}</b>{t.expansion && <span className="small muted">· {t.expansion}</span>}</div>
              <Markdown source={t.definition} className="small" />
              {t.see.length > 0 && <div className="small muted">Vezi și: {t.see.map((s, i) => <span key={s}>{i ? ', ' : ''}<Link to={`/glossary/${s}`}>{m.terms.get(s)?.term ?? s}</Link></span>)}</div>}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
