/**
 * Learning analytics: skill mastery, objective readiness, exam readiness and recommendations.
 * Pure functions over evidence gathered from the database. Deterministic rules, documented in docs/MASTERY.md.
 */
import type { Content } from '../content/loader.ts';

export type Dimension = 'theory' | 'commands' | 'guided' | 'independent' | 'troubleshooting' | 'exam';
export const DIMENSIONS: Dimension[] = ['theory', 'commands', 'guided', 'independent', 'troubleshooting', 'exam'];
export const DIM_WEIGHT: Record<Dimension, number> = { theory: 15, commands: 10, guided: 10, independent: 25, troubleshooting: 15, exam: 25 };
/** Pseudo-evidence of value 0 that every dimension starts with: one success is never 100%. */
const PRIOR: Record<Dimension, number> = { theory: 3, commands: 2, guided: 0.6, independent: 0.6, troubleshooting: 0.6, exam: 0.6 };
const HALF_LIFE_DAYS = 45;

export interface EvidenceItem {
  dim: Dimension;
  value: number;           // 0..1
  at: number;              // epoch ms
  skills: string[];
  objectives: string[];
  ref: string;             // question / drill / lab / exam id
}

export interface Evidence {
  items: EvidenceItem[];
  lessonsCompleted: Set<string>;
  attempts: AttemptSummary[];
  now: number;
}

export interface AttemptSummary {
  id: number; kind: 'lab' | 'exam'; refId: string; mode: string; score: number; passed: boolean; hints: number; resets: number;
  finishedAt: number; startedAt: number; rebootTested: boolean; persistenceOk: boolean | null;
  tasks: { id: string; score: number }[];
}

export interface DimScore { score: number | null; evidence: number; available: boolean }
export interface Mastery { overall: number; state: 'not-started' | 'learning' | 'practicing' | 'proficient' | 'mastered'; dims: Record<Dimension, DimScore> }

const decay = (at: number, now: number) => 0.5 ** (Math.max(0, now - at) / 86400000 / HALF_LIFE_DAYS);

/** Which dimensions have content for a skill or objective (only those count towards mastery). */
export function availability(content: Content) {
  const skill = new Map<string, Set<Dimension>>();
  const obj = new Map<string, Set<Dimension>>();
  const add = (m: Map<string, Set<Dimension>>, keys: string[], d: Dimension) => { for (const k of keys) { if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(d); } };
  for (const l of content.lessons.values()) { add(skill, l.meta.skills, 'theory'); add(obj, l.meta.objectives, 'theory'); }
  for (const c of content.commands.values()) if (c.drills.length) { add(skill, c.skills, 'commands'); add(obj, c.objectives, 'commands'); }
  for (const lab of content.labs.values()) {
    const d = labDimension(lab.mode);
    const skills = [...new Set([...lab.skills, ...lab.tasks.flatMap((t) => t.skills)])];
    add(skill, skills, d); add(obj, lab.objectives, d);
  }
  for (const ex of content.exams.values()) for (const t of ex.tasks) { add(skill, t.skills, 'exam'); add(obj, t.objectives, 'exam'); }
  return { skill, obj };
}

export function labDimension(mode: string): Dimension {
  switch (mode) {
    case 'guided': case 'assisted': return 'guided';
    case 'troubleshooting': return 'troubleshooting';
    case 'command': return 'commands';
    case 'exam': return 'exam';
    default: return 'independent';
  }
}

function dimScores(items: EvidenceItem[], available: Set<Dimension> | undefined, now: number, theoryCoverage: number | null): Record<Dimension, DimScore> {
  const out = {} as Record<Dimension, DimScore>;
  for (const d of DIMENSIONS) {
    const ev = items.filter((i) => i.dim === d);
    const avail = !!available?.has(d);
    if (!ev.length && !(d === 'theory' && theoryCoverage)) { out[d] = { score: avail ? 0 : null, evidence: 0, available: avail }; continue; }
    let w = 0; let s = 0;
    for (const e of ev) { const k = decay(e.at, now); w += k; s += k * e.value; }
    let score = (s / (w + PRIOR[d])) * 100;
    if (d === 'theory' && theoryCoverage !== null) score = ev.length ? 0.7 * score + 30 * theoryCoverage : 30 * theoryCoverage;
    out[d] = { score: Math.round(score), evidence: ev.length, available: avail || ev.length > 0 };
  }
  return out;
}

function combine(dims: Record<Dimension, DimScore>): Mastery {
  let w = 0; let s = 0; let any = false;
  for (const d of DIMENSIONS) {
    if (!dims[d].available) continue;
    w += DIM_WEIGHT[d];
    s += DIM_WEIGHT[d] * (dims[d].score ?? 0);
    if (dims[d].evidence > 0) any = true;
  }
  const overall = w ? Math.round(s / w) : 0;
  const practical = (dims.independent.score ?? 0) >= 60 || (dims.exam.score ?? 0) >= 60;
  const state = !any && overall === 0 ? 'not-started' : overall >= 85 && practical ? 'mastered' : overall >= 70 ? 'proficient' : overall >= 35 ? 'practicing' : 'learning';
  return { overall, state, dims };
}

export function skillMastery(content: Content, ev: Evidence, avail = availability(content)): Map<string, Mastery> {
  const out = new Map<string, Mastery>();
  for (const skillId of content.skillIndex.keys()) {
    const lessons = [...content.lessons.values()].filter((l) => l.meta.skills.includes(skillId));
    const coverage = lessons.length ? lessons.filter((l) => ev.lessonsCompleted.has(l.meta.id)).length / lessons.length : null;
    out.set(skillId, combine(dimScores(ev.items.filter((i) => i.skills.includes(skillId)), avail.skill.get(skillId), ev.now, coverage)));
  }
  return out;
}

export interface ObjectiveReadiness extends Mastery {
  id: string;
  lessonsTotal: number; lessonsDone: number;
  labsTotal: number; labsPassed: number;
  troubleTotal: number; troublePassed: number;
  examTasks: number; examScore: number | null;
}

export function objectiveReadiness(content: Content, ev: Evidence, avail = availability(content)): Map<string, ObjectiveReadiness> {
  const out = new Map<string, ObjectiveReadiness>();
  const passed = new Set(ev.attempts.filter((a) => a.passed && a.kind === 'lab').map((a) => a.refId));
  for (const o of content.objectiveIndex.keys()) {
    const lessons = [...content.lessons.values()].filter((l) => l.meta.objectives.includes(o));
    const done = lessons.filter((l) => ev.lessonsCompleted.has(l.meta.id)).length;
    const coverage = lessons.length ? done / lessons.length : null;
    const m = combine(dimScores(ev.items.filter((i) => i.objectives.includes(o)), avail.obj.get(o), ev.now, coverage));
    const labs = [...content.labs.values()].filter((l) => l.objectives.includes(o));
    const practice = labs.filter((l) => l.mode !== 'troubleshooting');
    const trouble = labs.filter((l) => l.mode === 'troubleshooting');
    const examItems = ev.items.filter((i) => i.dim === 'exam' && i.objectives.includes(o));
    out.set(o, {
      ...m, id: o, lessonsTotal: lessons.length, lessonsDone: done,
      labsTotal: practice.length, labsPassed: practice.filter((l) => passed.has(l.id)).length,
      troubleTotal: trouble.length, troublePassed: trouble.filter((l) => passed.has(l.id)).length,
      examTasks: examItems.length, examScore: examItems.length ? Math.round((examItems.reduce((s, x) => s + x.value, 0) / examItems.length) * 100) : null,
    });
  }
  return out;
}

export interface Readiness {
  score: number;
  raw: number;
  cap: { value: number; reason: string } | null;
  components: { id: string; label: string; weight: number; score: number | null }[];
}

export function examReadiness(content: Content, ev: Evidence, objectives: Map<string, ObjectiveReadiness>): Readiness {
  const avg = (d: Dimension) => {
    const vals = [...objectives.values()].filter((o) => o.dims[d].available).map((o) => o.dims[d].score ?? 0);
    // Average over all objectives: an objective with no content for this dimension counts as uncovered.
    return vals.length ? vals.reduce((a, b) => a + b, 0) / content.objectiveIndex.size : null;
  };
  const graded = ev.attempts;
  const rebootTested = graded.filter((a) => a.rebootTested && ev.now - a.finishedAt < 60 * 86400000);
  const persistence = rebootTested.length ? (rebootTested.filter((a) => a.persistenceOk).length / (rebootTested.length + 1)) * 100 : 0;
  const recent = graded.filter((a) => ev.now - a.finishedAt < 14 * 86400000);
  const recentScore = recent.length ? (recent.reduce((s, a) => s + a.score, 0) / (recent.length + 1)) : 0;
  const components = [
    { id: 'theory', label: 'Înțelegerea teoriei', weight: 10, score: avg('theory') },
    { id: 'commands', label: 'Stăpânirea comenzilor', weight: 10, score: avg('commands') },
    { id: 'guided', label: 'Laboratoare ghidate și asistate', weight: 10, score: avg('guided') },
    { id: 'independent', label: 'Laboratoare independente', weight: 20, score: avg('independent') },
    { id: 'troubleshooting', label: 'Depanare', weight: 15, score: avg('troubleshooting') },
    { id: 'exam', label: 'Rezultate la examenele de probă', weight: 20, score: avg('exam') },
    { id: 'persistence', label: 'Verificarea persistenței', weight: 10, score: persistence },
    { id: 'recent', label: 'Rezultate recente (14 zile)', weight: 5, score: recentScore },
  ].map((c) => ({ ...c, score: c.score === null ? null : Math.round(c.score) }));
  let w = 0; let s = 0;
  for (const c of components) if (c.score !== null) { w += c.weight; s += c.weight * c.score; }
  const raw = w ? Math.round(s / w) : 0;
  const exams = graded.filter((a) => a.kind === 'exam');
  let cap: Readiness['cap'] = null;
  if (!exams.length) cap = { value: 60, reason: 'Niciun examen de probă dat încă: pregătirea este plafonată la 60% până când ești testat în condiții de examen.' };
  else if (ev.now - Math.max(...exams.map((e) => e.finishedAt)) > 30 * 86400000) cap = { value: 80, reason: 'Ultimul tău examen de probă este mai vechi de 30 de zile.' };
  return { score: cap ? Math.min(raw, cap.value) : raw, raw, cap, components };
}

// ------------------------------------------------------------------ recommendations
export interface Recommendation { priority: number; kind: 'lesson' | 'lab' | 'exam' | 'resume'; ref: string; title: string; url: string; reason: string }

export function recommendations(content: Content, ev: Evidence, skills: Map<string, Mastery>, readiness: Readiness, active: { id: string; refId: string; kind: string } | null): Recommendation[] {
  const out: Recommendation[] = [];
  const recent = ev.attempts.filter((a) => ev.now - a.finishedAt < 30 * 86400000);
  const labTitle = (id: string) => content.labs.get(id)?.title ?? id;
  const attemptedLabs = new Set(ev.attempts.map((a) => a.refId));
  const passedLabs = new Set(ev.attempts.filter((a) => a.passed).map((a) => a.refId));
  const firstLesson = (skill: string) => [...content.lessons.values()].find((l) => l.meta.skills.includes(skill));
  const skillTitle = (s: string) => content.skillIndex.get(s)?.title ?? s;
  const labsFor = (skill: string, modes: string[]) => [...content.labs.values()].filter((l) => modes.includes(l.mode) && (l.skills.includes(skill) || l.tasks.some((t) => t.skills.includes(skill))));

  if (active) out.push({ priority: 100, kind: 'resume', ref: active.refId, title: active.kind === 'exam' ? `Revino la examenul de probă ${active.refId}` : `Revino la ${labTitle(active.refId)}`, url: `/session/${active.id}`, reason: 'Ai un mediu pornit; termină-l sau șterge-l înainte să expire.' });

  // Repeated troubleshooting failures in one skill.
  const trbFails = new Map<string, number>();
  for (const a of recent) if (a.mode === 'troubleshooting' && !a.passed) for (const s of content.labs.get(a.refId)?.skills ?? []) trbFails.set(s, (trbFails.get(s) ?? 0) + 1);
  for (const [s, n] of trbFails) if (n >= 2) {
    const lesson = firstLesson(s);
    const next = labsFor(s, ['troubleshooting']).find((l) => !passedLabs.has(l.id));
    if (lesson) out.push({ priority: 90, kind: 'lesson', ref: lesson.meta.id, title: `Recitește ${lesson.meta.title}`, url: `/learn/${lesson.meta.id}`, reason: `Ai picat recent ${n} încercări de depanare la ${skillTitle(s)}. Recitește secțiunea de diagnosticare înainte să încerci din nou.` });
    if (next) out.push({ priority: 85, kind: 'lab', ref: next.id, title: `${next.id} — ${next.title}`, url: `/labs/${next.id}`, reason: `Exersează diagnosticarea la ${skillTitle(s)} pe un defect nou.` });
  }

  // Persistence failures.
  const persistFails = recent.filter((a) => a.rebootTested && a.persistenceOk === false);
  if (persistFails.length >= 2) {
    const l = content.lessons.get('persistent-mounts-swap');
    if (l) out.push({ priority: 88, kind: 'lesson', ref: l.meta.id, title: `Recitește ${l.meta.title}`, url: `/learn/${l.meta.id}`, reason: `${persistFails.length} încercări recente au funcționat înainte de repornire, dar nu și după. La examen, configurația trebuie să supraviețuiască unei reporniri.` });
  }

  // Strong theory, weak practice → practice; strong practice, weak theory → read.
  for (const [s, m] of skills) {
    const theory = m.dims.theory.score ?? 0;
    const practice = Math.max(m.dims.guided.score ?? 0, m.dims.independent.score ?? 0);
    if (theory >= 65 && practice < 40 && (m.dims.guided.available || m.dims.independent.available)) {
      const lab = labsFor(s, ['guided', 'assisted', 'independent']).find((l) => !passedLabs.has(l.id));
      if (lab) out.push({ priority: 70 + (65 - practice) / 10, kind: 'lab', ref: lab.id, title: `${lab.id} — ${lab.title}`, url: `/labs/${lab.id}`, reason: `Stăpânești ${skillTitle(s)} în teorie (${theory}%), dar ai puțină practică (${practice}%). Exersează acum în loc să mai citești.` });
    }
    if (practice >= 70 && theory < 40 && m.dims.theory.available) {
      const lesson = firstLesson(s);
      if (lesson) out.push({ priority: 50, kind: 'lesson', ref: lesson.meta.id, title: lesson.meta.title, url: `/learn/${lesson.meta.id}`, reason: `Laboratoarele de ${skillTitle(s)} îți merg bine, dar rezultatele la teste sunt slabe (${theory}%). Teoria explică situațiile-limită pe care le testează examenul.` });
    }
    // Guided passed, independent never tried.
    const guidedDone = labsFor(s, ['guided', 'assisted']).some((l) => passedLabs.has(l.id));
    const indep = labsFor(s, ['independent', 'exam-task']).find((l) => !attemptedLabs.has(l.id));
    if (guidedDone && indep) out.push({ priority: 65, kind: 'lab', ref: indep.id, title: `${indep.id} — ${indep.title}`, url: `/labs/${indep.id}`, reason: `Ai terminat laboratorul ghidat de ${skillTitle(s)}. Repetă competența fără instrucțiuni.` });
  }

  // Failed labs worth redoing.
  const lastByLab = new Map<string, AttemptSummary>();
  for (const a of [...ev.attempts].sort((x, y) => x.finishedAt - y.finishedAt)) if (a.kind === 'lab') lastByLab.set(a.refId, a);
  for (const a of lastByLab.values()) if (!a.passed) out.push({ priority: 60, kind: 'lab', ref: a.refId, title: `Reia ${a.refId} — ${labTitle(a.refId)}`, url: `/labs/${a.refId}`, reason: `Ultima ta încercare a obținut ${Math.round(a.score)}%.` });

  // Next lesson in course order.
  for (const mod of content.curriculum.modules) {
    const next = mod.lessons.find((l) => typeof l === 'string' && !ev.lessonsCompleted.has(l));
    if (typeof next === 'string') {
      const l = content.lessons.get(next)!;
      out.push({ priority: 40, kind: 'lesson', ref: l.meta.id, title: l.meta.title, url: `/learn/${l.meta.id}`, reason: `Următoarea lecție din modulul ${mod.number} — ${mod.title}.` });
      break;
    }
  }

  // Mock exam cadence.
  const exams = ev.attempts.filter((a) => a.kind === 'exam');
  const lastExam = exams.length ? Math.max(...exams.map((e) => e.finishedAt)) : 0;
  const firstExam = [...content.exams.values()][0];
  if (firstExam && readiness.raw >= 45 && ev.now - lastExam > 14 * 86400000) out.push({ priority: 75, kind: 'exam', ref: firstExam.id, title: `Dă examenul de probă ${firstExam.title}`, url: '/exam', reason: exams.length ? 'Ultimul tău examen de probă a fost acum mai mult de două săptămâni.' : 'Ai destulă practică pentru a profita de un prim examen de probă cronometrat.' });

  const seen = new Set<string>();
  return out.sort((a, b) => b.priority - a.priority).filter((r) => { const k = `${r.kind}:${r.ref}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
}
