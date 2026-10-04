/** Grading report: score, per-task checks grouped by area, persistence check, and "Why did this fail?" for each failure. */
import { useState } from 'react';
import type { CheckResult, GradeReport } from '../types.ts';
import { EXPLAIN, LOST_ON_REBOOT } from '../../../shared/diagnose.ts';
import type { CheckType } from '../../../shared/checks.ts';
import { Alert, Bar, fmtDuration, scoreKind } from './ui.tsx';
import { Icon } from './icons.tsx';

function WhyFailed({ c }: { c: CheckResult }) {
  const ex = EXPLAIN[c.type as CheckType];
  if (!ex && !c.lostOnReboot) return null;
  return (
    <div className="why-box">
      {c.lostOnReboot && <div style={{ marginBottom: 6 }}><b style={{ color: 'var(--warn)' }}>Pierdut la repornire.</b> {LOST_ON_REBOOT}{ex?.persist && <> {ex.persist}</>}</div>}
      {ex && (
        <>
          <b>Cauze frecvente</b>
          <ul>{ex.causes.map((x) => <li key={x}>{x}</li>)}</ul>
          <b>Ce să verifici</b>
          <ul>{ex.inspect.map((x) => <li key={x}><code className="mono">{x}</code></li>)}</ul>
        </>
      )}
    </div>
  );
}

function Check({ c }: { c: CheckResult }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`check ${c.pass ? 'pass' : 'fail'}`}>
      <span className="ck-icon">{c.pass ? '✓' : '✗'}</span>
      <div>
        <div className="row wrap">
          <span className="grow">{c.label}</span>
          <span className="badge mono outline">{c.node}</span>
          {c.persistent && c.lostOnReboot && <span className="badge warn">pierdut la repornire</span>}
          {c.error && <span className="badge warn">nu a putut fi verificat</span>}
        </div>
        {!c.pass && (
          <>
            {c.expected && <div className="ck-obs">așteptat: {c.expected}</div>}
            <div className="ck-obs">observat: {c.observed || '(nimic)'}</div>
            <button className="btn sm ghost" style={{ marginTop: 4, paddingLeft: 0 }} onClick={() => setOpen(!open)}>
              <Icon name={open ? 'down' : 'right'} /> De ce a eșuat?
            </button>
            {open && <WhyFailed c={c} />}
          </>
        )}
      </div>
    </div>
  );
}

export function ReportView({ report, compact, taskTitles }: { report: GradeReport; compact?: boolean; taskTitles?: Record<string, string> }) {
  const failures = report.final.flatMap((t) => t.checks.filter((c) => !c.pass)).length;
  return (
    <div>
      <div className={`result-hero ${report.passed ? 'pass' : 'fail'}`}>
        <div>
          <div className="result-score" style={{ color: report.passed ? 'var(--ok)' : 'var(--bad)' }}>{Math.round(report.score)}%</div>
          <div className="small muted">prag de promovare {report.passScore}%</div>
        </div>
        <div className="grow">
          <div style={{ fontSize: 17, fontWeight: 700 }}>{report.passed ? 'Promovat' : 'Încă nepromovat'}</div>
          <div className="small muted">
            {failures ? (failures === 1 ? '1 verificare eșuată' : `${failures} verificări eșuate`) : 'Toate verificările au trecut'} · evaluat în {fmtDuration(report.durationMs / 1000)} · {report.persistence.tested ? 'cu test de repornire' : 'doar starea curentă'}
          </div>
        </div>
      </div>

      {report.persistence.tested ? (
        report.persistence.ok ? <Alert kind="ok" icon="power"><b>Verificarea persistenței a trecut.</b> Mașinile au fost repornite și toate cerințele persistente erau încă îndeplinite.</Alert>
          : !report.reboot.ok ? <Alert kind="bad" icon="power"><b>Verificarea persistenței a eșuat: sistemul nu a revenit după repornire.</b><br />{report.reboot.error}</Alert>
            : <Alert kind="bad" icon="power"><b>Verificarea persistenței a eșuat.</b> {report.persistence.failures.length === 1 ? 'O cerință a trecut' : `${report.persistence.failures.length} cerințe au trecut`} înainte de repornire, dar nu și după:<ul>{report.persistence.failures.map((f, i) => <li key={i}>{f.label} <span className="muted">({taskTitles?.[f.task] ?? f.task})</span></li>)}</ul></Alert>
      ) : !compact && <Alert kind="info" icon="info">Evaluat doar pe starea curentă. Folosește <b>Verifică cu repornire</b> ca să confirmi că configurația rezistă la o repornire, așa cum se verifică la examen.</Alert>}

      <div className="stack" style={{ marginTop: 16 }}>
        {report.final.map((t, i) => {
          const groups = [...new Set(t.checks.map((c) => c.group))];
          const pct = Math.round(t.score * 100);
          return (
            <div key={t.id} className="card" style={{ padding: '12px 16px' }}>
              <div className="row" style={{ marginBottom: 6 }}>
                <b className="grow">{i + 1}. {taskTitles?.[t.id] ?? t.title}</b>
                {t.points > 1 && <span className="small muted">{Math.round(t.points * t.score * 10) / 10} / {t.points} puncte</span>}
                <span className={`badge ${scoreKind(pct) ?? ''}`}>{pct}%</span>
              </div>
              <Bar value={pct} kind={scoreKind(pct)} thin />
              {groups.map((g) => (
                <div key={g}>
                  {groups.length > 1 && <div className="group-label">{g}</div>}
                  {t.checks.filter((c) => c.group === g).map((c) => <Check key={c.id} c={c} />)}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
