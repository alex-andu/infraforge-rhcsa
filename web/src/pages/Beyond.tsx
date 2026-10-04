import { Link } from 'react-router';
import { useMeta } from '../meta.tsx';
import { Empty, useTitle } from '../components/ui.tsx';
import { Markdown } from '../components/Markdown.tsx';

export function BeyondPage() {
  useTitle('Dincolo de RHCSA');
  const m = useMeta();
  const lessons = [...m.lessons.values()].filter((l) => l.beyond);
  const commands = m.meta.commands.filter((c) => c.beyond);
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Dincolo de RHCSA</h1><p>Materiale de care un administrator are nevoie în practică, dar pe care obiectivele EX200 nu le cer. În lecții sunt marcate cu o casetă violet <span className="badge violet">Beyond RHCSA</span> și nu contează niciodată la pregătirea pentru examen.</p></div></div>
      <h2>Lecții</h2>
      {lessons.length === 0 ? <Empty>Încă nu există lecții dedicate. Caută casetele violet din lecțiile obișnuite.</Empty> : (
        <div className="card flush">{lessons.map((l) => l.planned
          ? <div key={l.id} className="list-item" style={{ opacity: 0.6 }}><span className="grow">{l.title}</span><span className="badge outline">planificată</span></div>
          : <Link key={l.id} to={`/learn/${l.id}`} className="list-item"><span className="grow"><b>{l.title}</b><br /><span className="small muted">{l.summary}</span></span></Link>)}</div>
      )}
      <h2 className="mt">Comenzi</h2>
      {commands.length === 0 ? <Empty>Niciuna încă.</Empty> : (
        <div className="grid auto">{commands.map((c) => <Link key={c.id} to={`/commands/${c.id}`} className="card" style={{ color: 'inherit', textDecoration: 'none' }}><b className="mono">{c.name}</b><div className="small muted"><Markdown source={c.purpose} inline /></div></Link>)}</div>
      )}
    </div>
  );
}
