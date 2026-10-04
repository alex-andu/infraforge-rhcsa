/** Cheat sheets and quick-reference pages: Markdown pages with a list, a reader and a print button. */
import type { ReactNode } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta } from '../meta.tsx';
import type { CheatSheetMeta, MdPage, ReferenceMeta } from '../types.ts';
import { Markdown, useHashScroll } from '../components/Markdown.tsx';
import { Empty, ErrorBox, Loading, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

const REF_GROUPS: { id: ReferenceMeta['group']; title: string }[] = [
  { id: 'system', title: 'Sistemul: porturi, căi, fișiere, jurnale' },
  { id: 'commands', title: 'Comenzi pe domenii' },
  { id: 'platform', title: 'Mediul de laborator InfraForge' },
];

interface LibraryProps<M extends { id: string; title: string; summary: string }> {
  base: string;
  api: string;
  title: string;
  intro: string;
  sideTitle: string;
  groups?: { id: string; title: string; of: (m: M) => boolean }[];
  aside?: (m: M, linked: boolean) => ReactNode;
}

function Library<M extends { id: string; title: string; summary: string }>({ base, api, title, intro, sideTitle, groups, aside }: LibraryProps<M>) {
  const { id } = useParams();
  const list = useApi<M[]>(api);
  const page = useApi<MdPage<M>>(id ? `${api}/${id}` : null);
  useTitle(page.data?.meta.title ?? title);
  useHashScroll(page.data);
  if (list.loading) return <Loading />;
  if (!list.data) return <div className="page"><ErrorBox error={list.error} /></div>;
  const sections = groups ?? [{ id: 'all', title: '', of: () => true }];

  if (!id) return (
    <div className="page">
      <div className="page-head"><div><h1>{title}</h1><p>{intro}</p></div></div>
      {list.data.length === 0 && <Empty>Nu există încă pagini aici.</Empty>}
      {sections.map((g) => {
        const items = list.data!.filter(g.of);
        if (!items.length) return null;
        return (
          <section key={g.id} className="mb">
            {g.title && <h2 style={{ marginTop: 18 }}>{g.title}</h2>}
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
              {items.map((x) => (
                <Link key={x.id} to={`${base}/${x.id}`} className="card tile" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div style={{ fontWeight: 650, marginBottom: 4 }}>{x.title}</div>
                  <div className="small muted">{x.summary}</div>
                  {aside && <div className="mt">{aside(x, false)}</div>}
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );

  return (
    <div className="page">
      <div className="lesson">
        <nav className="toc no-print" aria-label={sideTitle}>
          <div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 600, margin: '0 0 8px 10px' }}>{sideTitle}</div>
          {list.data.map((x) => <NavLink key={x.id} to={`${base}/${x.id}`} className={x.id === id ? 'active' : ''}>{x.title}</NavLink>)}
        </nav>
        <article className="lesson-body">
          {page.loading && <Loading />}
          {page.error && <ErrorBox error={page.error} />}
          {page.data && (
            <>
              <div className="row no-print" style={{ marginBottom: 6 }}>
                <Link to={base} className="small"><Icon name="left" width={12} /> {title}</Link>
                <span className="grow" />
                <button className="btn sm" onClick={() => window.print()}><Icon name="docs" width={13} /> Tipărește</button>
              </div>
              <h1 style={{ marginBottom: 4 }}>{page.data.meta.title}</h1>
              <p className="muted" style={{ marginTop: 0 }}>{page.data.meta.summary}</p>
              {aside && <div className="mb no-print">{aside(page.data.meta, true)}</div>}
              <Markdown source={page.data.body} />
            </>
          )}
        </article>
      </div>
    </div>
  );
}

export function CheatSheetsPage() {
  const m = useMeta();
  const chapters = (s: CheatSheetMeta, linked: boolean) => (
    <div className="chip-list">
      {s.modules.map((id) => {
        const mod = m.meta.curriculum.modules.find((x) => x.id === id);
        if (!mod) return null;
        const label = `Capitolul ${mod.number}: ${mod.title}`;
        return linked ? <Link key={id} to={`/learn#${id}`} className="badge outline" style={{ textDecoration: 'none' }}>{label}</Link> : <span key={id} className="badge outline">{label}</span>;
      })}
    </div>
  );
  return <Library<CheatSheetMeta> base="/cheatsheets" api="/api/cheatsheets" title="Fișe de recapitulare" sideTitle="Fișe (în engleză)"
    intro="O pagină pe domeniu, de ținut lângă tastatură: comenzile exacte, cum verifici, ce trebuie făcut persistent și capcanele care costă puncte. Se pot tipări."
    aside={chapters} />;
}

export function ReferencePage() {
  return <Library<ReferenceMeta> base="/reference" api="/api/reference" title="Referință rapidă" sideTitle="Referință (în engleză)"
    intro="Tabele de consultat repede: porturi și servicii, căi și fișiere de configurare importante, jurnale, unelte SELinux, comenzi pe domenii și cum funcționează mediul de laborator."
    groups={REF_GROUPS.map((g) => ({ id: g.id, title: g.title, of: (x: ReferenceMeta) => x.group === g.id }))} />;
}
