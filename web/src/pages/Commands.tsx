import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { post, useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { LabSummary, TCommand } from '../types.ts';
import { Markdown } from '../components/Markdown.tsx';
import { Empty, ErrorBox, Loading, ModeBadge, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

export function CommandsPage() {
  useTitle('Command Mastery');
  const m = useMeta();
  const [q, setQ] = useState('');
  const list = m.meta.commands.filter((c) => !q || `${c.name} ${c.purpose} ${c.syntax} ${c.group}`.toLowerCase().includes(q.toLowerCase()));
  const groups = [...new Set(list.map((c) => c.group))];
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Command Mastery</h1><p>Every command the exam relies on: syntax, the options that matter, real output, verification, common mistakes and recall drills. Drills feed the command dimension of your skill mastery.</p></div>
      </div>
      <div className="filter-bar"><input type="search" placeholder="Filter commands" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 300 }} autoFocus /></div>
      {list.length === 0 && <Empty>No command matches.</Empty>}
      <div className="stack" style={{ gap: 20 }}>
        {groups.map((g) => (
          <section key={g}>
            <h3 className="muted" style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{g}</h3>
            <div className="grid auto" style={{ gap: 10 }}>
              {list.filter((c) => c.group === g).map((c) => (
                <Link key={c.id} to={`/commands/${c.id}`} className="card" style={{ color: 'inherit', textDecoration: 'none', padding: '12px 14px' }}>
                  <div className="row"><b className="mono" style={{ color: 'var(--accent-2)' }}>{c.name}</b><span className="grow" />{c.beyond && <span className="badge violet">beyond</span>}{c.drills > 0 && <span className="badge outline">{c.drills} drills</span>}</div>
                  <div className="small muted" style={{ marginTop: 4 }}><Markdown source={c.purpose} inline /></div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Drill({ cmd, d, stats }: { cmd: string; d: { id: string; prompt: string }; stats?: { correct: number; total: number } }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState<{ correct: boolean; explain: string; example: string } | null>(null);
  const submit = async () => { setRes(await post(`/api/commands/${cmd}/drills/${d.id}`, { text })); };
  return (
    <div className="q">
      <div className="q-head"><Icon name="terminal" width={13} /><span className="grow">Drill</span>{stats && <span className="tiny">{stats.correct}/{stats.total} correct so far</span>}</div>
      <div className="q-stem"><Markdown source={d.prompt} /></div>
      <div className="row">
        <span className="mono" style={{ color: 'var(--bad)' }}>#</span>
        <input className="mono grow" value={text} onChange={(e) => { setText(e.target.value); setRes(null); }} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) void submit(); }} spellCheck={false} autoCapitalize="off" autoComplete="off" placeholder="type the command" />
        <button className="btn sm primary" disabled={!text.trim()} onClick={submit}>Check</button>
      </div>
      {res && (
        <div className={`q-result ${res.correct ? 'right' : 'wrong'}`}>
          <b>{res.correct ? 'Correct.' : 'Not accepted.'}</b>{!res.correct && <> One accepted answer: <code className="mono">{res.example}</code></>}
          <Markdown source={res.explain} />
        </div>
      )}
    </div>
  );
}

export function CommandPage() {
  const { id } = useParams();
  const m = useMeta();
  const r = useApi<{ command: Omit<TCommand, 'drills'> & { drills: { id: string; prompt: string }[] }; drills: { item_id: string; correct: number; total: number }[]; lessons: { id: string; title: string }[]; labs: LabSummary[] }>(`/api/commands/${id}`);
  useTitle(r.data?.command.name ?? 'Command');
  if (r.loading) return <Loading />;
  if (!r.data) return <div className="page"><ErrorBox error={r.error} /></div>;
  const c = r.data.command;
  const stats = new Map(r.data.drills.map((x) => [x.item_id, x]));
  return (
    <div className="page narrow">
      <div className="crumbs"><Link to="/commands">Command Mastery</Link> › {c.group}</div>
      <div className="row" style={{ alignItems: 'baseline', gap: 12 }}><h1 className="mono" style={{ fontSize: 28 }}>{c.name}</h1>{c.beyond && <span className="badge violet">Beyond RHCSA</span>}</div>
      <div className="md" style={{ fontSize: 15.5 }}><Markdown source={c.purpose} /></div>
      <Markdown source={'```text\n' + c.syntax + '\n```'} />

      {c.options.length > 0 && (
        <><h2>Options that matter</h2>
          <table className="table card flush" style={{ marginBottom: 20 }}><tbody>{c.options.map((o) => <tr key={o.flag}><td className="mono nowrap" style={{ color: 'var(--accent-2)', width: 1 }}>{o.flag}</td><td><Markdown source={o.meaning} inline /></td></tr>)}</tbody></table></>
      )}

      <h2>Examples</h2>
      {c.examples.map((e, i) => (
        <div key={i} style={{ marginBottom: 14 }}>
          <Markdown source={e.explain} />
          <Markdown source={'```console\n# ' + e.run + (e.output ? '\n' + e.output.replace(/\n$/, '') : '') + '\n```'} />
        </div>
      ))}
      {c.output && <><h2>Reading the output</h2><Markdown source={c.output} /></>}
      {c.verify && <><h2>Verify</h2><Markdown source={c.verify} /></>}
      {c.mistakes.length > 0 && <><h2>Common mistakes</h2><div className="callout mistake">{c.mistakes.map((x, i) => <Markdown key={i} source={`- ${x}`} />)}</div></>}
      <h2>Exam focus</h2>
      <div className="callout exam"><Markdown source={c.exam} /></div>

      {c.drills.length > 0 && (<><h2>Recall drills</h2><p className="muted small">Type the command that does what is asked. Answers are checked on the server; spacing does not matter, but options do.</p><div className="quiz">{c.drills.map((d) => <Drill key={d.id} cmd={c.id} d={d} stats={stats.get(d.id)} />)}</div></>)}

      <div className="grid c2 mt">
        <div className="card"><div className="card-title">Lessons</div>{r.data.lessons.length ? r.data.lessons.map((l) => <div key={l.id}><Link to={`/learn/${l.id}`}>{l.title}</Link></div>) : <span className="small muted">None yet</span>}</div>
        <div className="card"><div className="card-title">Labs that use it</div>{r.data.labs.length ? r.data.labs.map((l) => <div key={l.id} className="row" style={{ marginBottom: 4 }}><Link to={labUrl(l)} className="mono small">{l.id}</Link><span className="small grow ellipsis">{l.title}</span><ModeBadge mode={l.mode} /></div>) : <span className="small muted">None yet</span>}</div>
      </div>
      {c.related.length > 0 && <div className="mt"><span className="small muted">Related: </span><span className="chip-list" style={{ display: 'inline-flex' }}>{c.related.map((x) => <Link key={x} to={`/commands/${x}`} className="cmd-link">{m.commands.get(x)?.name ?? x}</Link>)}</span></div>}
    </div>
  );
}
