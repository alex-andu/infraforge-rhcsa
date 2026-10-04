import { Link } from 'react-router';
import { useMeta } from '../meta.tsx';
import { Empty, useTitle } from '../components/ui.tsx';
import { Markdown } from '../components/Markdown.tsx';

export function BeyondPage() {
  useTitle('Beyond RHCSA');
  const m = useMeta();
  const lessons = [...m.lessons.values()].filter((l) => l.beyond);
  const commands = m.meta.commands.filter((c) => c.beyond);
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Beyond RHCSA</h1><p>Material that a working administrator needs but the EX200 objectives do not require. It is marked in lessons with a violet <span className="badge violet">Beyond RHCSA</span> callout and never counts towards exam readiness.</p></div></div>
      <h2>Lessons</h2>
      {lessons.length === 0 ? <Empty>No dedicated beyond-RHCSA lessons yet. Look for the violet callouts inside regular lessons.</Empty> : (
        <div className="card flush">{lessons.map((l) => l.planned
          ? <div key={l.id} className="list-item" style={{ opacity: 0.6 }}><span className="grow">{l.title}</span><span className="badge outline">planned</span></div>
          : <Link key={l.id} to={`/learn/${l.id}`} className="list-item"><span className="grow"><b>{l.title}</b><br /><span className="small muted">{l.summary}</span></span></Link>)}</div>
      )}
      <h2 className="mt">Commands</h2>
      {commands.length === 0 ? <Empty>None yet.</Empty> : (
        <div className="grid auto">{commands.map((c) => <Link key={c.id} to={`/commands/${c.id}`} className="card" style={{ color: 'inherit', textDecoration: 'none' }}><b className="mono">{c.name}</b><div className="small muted"><Markdown source={c.purpose} inline /></div></Link>)}</div>
      )}
    </div>
  );
}
