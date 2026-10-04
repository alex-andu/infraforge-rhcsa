import { NavLink, useParams } from 'react-router';
import { useApi } from '../api.ts';
import { Markdown, useHashScroll } from '../components/Markdown.tsx';
import { Empty, ErrorBox, Loading, useTitle } from '../components/ui.tsx';

export function DocsPage() {
  const { id } = useParams();
  const list = useApi<{ id: string; title: string }[]>('/api/docs');
  const current = id ?? list.data?.find((d) => d.id === 'README')?.id ?? list.data?.[0]?.id;
  const doc = useApi<{ id: string; title: string; body: string }>(current ? `/api/docs/${current}` : null);
  useTitle(doc.data?.title ?? 'Documentație');
  useHashScroll(doc.data);
  return (
    <div className="page">
      <div className="lesson">
        <nav className="toc" aria-label="Documente">
          <div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 600, margin: '0 0 8px 10px' }}>Documentație (în engleză)</div>
          {list.data?.map((d) => <NavLink key={d.id} to={`/docs/${d.id}`} className={d.id === current ? 'active' : ''}>{d.title}</NavLink>)}
        </nav>
        <article className="lesson-body">
          {list.error && <ErrorBox error={list.error} />}
          {list.data && list.data.length === 0 && <Empty>Nu există documentație pe acest server.</Empty>}
          {doc.loading && <Loading />}
          {doc.error && <ErrorBox error={doc.error} />}
          {doc.data && <Markdown source={doc.data.body} />}
        </article>
      </div>
    </div>
  );
}
