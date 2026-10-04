/** Lesson quiz: answers are graded on the server; correct answers are revealed only after an attempt. */
import { useState } from 'react';
import { post } from '../api.ts';
import type { QuestionView, QuizResult } from '../types.ts';
import { Markdown } from './Markdown.tsx';
import { Icon } from './icons.tsx';
import { LEVEL_LABEL } from './ui.tsx';

const KIND: Record<string, string> = { concept: 'Concept', command: 'Comandă', output: 'Citește rezultatul', scenario: 'Scenariu', order: 'Ordonează pașii' };

function Question({ q, n, previous }: { q: QuestionView; n: number; previous?: boolean }) {
  const [choice, setChoice] = useState<string>();
  const [choices, setChoices] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [items, setItems] = useState<string[]>(q.items ?? []);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = q.type === 'single' ? !!choice : q.type === 'multi' ? choices.length === q.select : q.type === 'command' ? text.trim().length > 0 : true;
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const response = q.type === 'single' ? { choice } : q.type === 'multi' ? { choices } : q.type === 'command' ? { text } : { items };
      setResult(await post<QuizResult>(`/api/quiz/${q.id}/answer`, { response }));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const retry = () => { setResult(null); setChoice(undefined); setChoices([]); setText(''); setItems(q.items ?? []); };
  const move = (i: number, d: number) => { const a = [...items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setItems(a); };
  const answer = result?.answer;
  const optClass = (id: string, selected: boolean) => {
    if (!result) return selected ? 'q-opt sel' : 'q-opt';
    const right = Array.isArray(answer) ? (answer as string[]).includes(id) : answer === id;
    return right ? 'q-opt right' : selected ? 'q-opt wrong' : 'q-opt';
  };

  return (
    <div className="q">
      <div className="q-head">
        <b style={{ color: 'var(--text)' }}>Î{n}</b><span className="badge outline">{KIND[q.kind] ?? q.kind}</span><span className="badge outline">{LEVEL_LABEL[q.level as keyof typeof LEVEL_LABEL] ?? q.level}</span>
        {q.type === 'multi' && <span className="badge info">Alege {q.select}</span>}
        {previous !== undefined && !result && <span className={`badge ${previous ? 'ok' : 'warn'}`}>{previous ? 'răspuns corect anterior' : 'greșit anterior'}</span>}
      </div>
      {q.context && <Markdown source={q.context} />}
      <div className="q-stem"><Markdown source={q.stem} /></div>

      {(q.type === 'single' || q.type === 'multi') && (
        <div className="q-opts">
          {q.options!.map((o) => {
            const selected = q.type === 'single' ? choice === o.id : choices.includes(o.id);
            return (
              <label key={o.id} className={optClass(o.id, selected)}>
                <input type={q.type === 'single' ? 'radio' : 'checkbox'} name={q.id} disabled={!!result} checked={selected}
                  onChange={() => q.type === 'single' ? setChoice(o.id) : setChoices((c) => (c.includes(o.id) ? c.filter((x) => x !== o.id) : [...c, o.id]))} />
                <div className="grow">
                  <Markdown source={o.text} inline />
                  {result?.why?.[o.id] && (selected || (Array.isArray(answer) ? (answer as string[]).includes(o.id) : answer === o.id)) && <div className="why"><Markdown source={result.why[o.id]} inline /></div>}
                </div>
              </label>
            );
          })}
        </div>
      )}
      {q.type === 'command' && (
        <div className="row">
          <span className="mono" style={{ color: 'var(--bad)' }}>#</span>
          <input className="mono grow" value={text} disabled={!!result} placeholder={q.placeholder ?? 'scrie comanda'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ready && !result) void submit(); }} spellCheck={false} autoCapitalize="off" autoComplete="off" />
        </div>
      )}
      {q.type === 'order' && (
        <div className="q-order">
          {items.map((it, i) => (
            <div key={it} className="q-order-item">
              <span className="n">{i + 1}</span><span className="grow"><Markdown source={it} inline /></span>
              {!result && <><button className="btn sm ghost icon-btn" onClick={() => move(i, -1)} aria-label="Mută în sus" disabled={i === 0}>↑</button><button className="btn sm ghost icon-btn" onClick={() => move(i, 1)} aria-label="Mută în jos" disabled={i === items.length - 1}>↓</button></>}
            </div>
          ))}
        </div>
      )}

      {!result && <div className="row mt" style={{ marginTop: 10 }}><button className="btn primary sm" disabled={!ready || busy} onClick={submit}>Verifică răspunsul</button>{error && <span className="small" style={{ color: 'var(--bad)' }}>{error}</span>}</div>}
      {result && (
        <div className={`q-result ${result.correct ? 'right' : 'wrong'}`}>
          <div className="row" style={{ marginBottom: 6 }}>
            <Icon name={result.correct ? 'check' : 'x'} width={16} style={{ color: result.correct ? 'var(--ok)' : 'var(--bad)' }} />
            <b>{result.correct ? 'Corect' : 'Nu chiar'}</b>
            <span className="grow" />
            <button className="btn sm ghost" onClick={retry}>Încearcă din nou</button>
          </div>
          {!result.correct && q.type === 'command' && <div className="small" style={{ marginBottom: 6 }}>Un răspuns acceptat: <code className="mono">{String(result.answer)}</code></div>}
          {!result.correct && q.type === 'order' && <ol className="small" style={{ margin: '0 0 6px', paddingLeft: 18 }}>{(result.answer as string[]).map((x) => <li key={x}><Markdown source={x} inline /></li>)}</ol>}
          <Markdown source={result.explanation} />
        </div>
      )}
    </div>
  );
}

export function Quiz({ questions, answered }: { questions: QuestionView[]; answered?: { item_id: string; correct: number }[] }) {
  if (!questions.length) return null;
  const prev = new Map((answered ?? []).map((a) => [a.item_id, !!a.correct]));
  return <div className="quiz">{questions.map((q, i) => <Question key={q.id} q={q} n={i + 1} previous={prev.get(q.id)} />)}</div>;
}
