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
      {c.lostOnReboot && <div style={{ marginBottom: 6 }}><b style={{ color: 'var(--warn)' }}>Lost on reboot.</b> {LOST_ON_REBOOT}{ex?.persist && <> {ex.persist}</>}</div>}
      {ex && (
        <>
          <b>Common causes</b>
          <ul>{ex.causes.map((x) => <li key={x}>{x}</li>)}</ul>
          <b>Inspect</b>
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
          {c.persistent && c.lostOnReboot && <span className="badge warn">lost on reboot</span>}
          {c.error && <span className="badge warn">could not inspect</span>}
        </div>
        {!c.pass && (
          <>
            {c.expected && <div className="ck-obs">expected: {c.expected}</div>}
            <div className="ck-obs">observed: {c.observed || '(nothing)'}</div>
            <button className="btn sm ghost" style={{ marginTop: 4, paddingLeft: 0 }} onClick={() => setOpen(!open)}>
              <Icon name={open ? 'down' : 'right'} /> Why did this fail?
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
          <div className="small muted">pass mark {report.passScore}%</div>
        </div>
        <div className="grow">
          <div style={{ fontSize: 17, fontWeight: 700 }}>{report.passed ? 'Passed' : 'Not passed yet'}</div>
          <div className="small muted">
            {failures ? `${failures} check${failures > 1 ? 's' : ''} failed` : 'All checks passed'} · graded in {fmtDuration(report.durationMs / 1000)} · {report.persistence.tested ? 'reboot tested' : 'live state only'}
          </div>
        </div>
      </div>

      {report.persistence.tested ? (
        report.persistence.ok ? <Alert kind="ok" icon="power"><b>Persistence check passed.</b> The machines were rebooted and every persistent requirement was still met.</Alert>
          : !report.reboot.ok ? <Alert kind="bad" icon="power"><b>Persistence check failed: the system did not come back after the reboot.</b><br />{report.reboot.error}</Alert>
            : <Alert kind="bad" icon="power"><b>Persistence check failed.</b> {report.persistence.failures.length} requirement{report.persistence.failures.length > 1 ? 's' : ''} passed live but not after the reboot:<ul>{report.persistence.failures.map((f, i) => <li key={i}>{f.label} <span className="muted">({taskTitles?.[f.task] ?? f.task})</span></li>)}</ul></Alert>
      ) : !compact && <Alert kind="info" icon="info">Graded on the live state only. Use <b>Check with reboot</b> to verify that your configuration survives a restart, as the exam does.</Alert>}

      <div className="stack" style={{ marginTop: 16 }}>
        {report.final.map((t, i) => {
          const groups = [...new Set(t.checks.map((c) => c.group))];
          const pct = Math.round(t.score * 100);
          return (
            <div key={t.id} className="card" style={{ padding: '12px 16px' }}>
              <div className="row" style={{ marginBottom: 6 }}>
                <b className="grow">{i + 1}. {taskTitles?.[t.id] ?? t.title}</b>
                {t.points > 1 && <span className="small muted">{Math.round(t.points * t.score * 10) / 10} / {t.points} pts</span>}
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
