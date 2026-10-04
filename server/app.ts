/** HTTP API, WebSocket terminal routes and static hosting of the built web app. */
import Fastify, { type FastifyBaseLogger, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import staticFiles from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './db.ts';
import { tx } from './db.ts';
import type { Content } from './content/loader.ts';
import type { LoadedConfig } from './config.ts';
import { LabEngine, LabError, STATE_RO, examEnvironment, labEnvironment, type InstanceRow } from './lab/engine.ts';
import { SESSION_COOKIE, createUser, login, logout, sessionUser, userCount, type User } from './auth.ts';
import { questionView, gradeQuestion, commandView, labView, labSummary, examView, normCommand } from './views.ts';
import { buildIndex, search } from './search.ts';
import { gatherEvidence } from './learning/evidence.ts';
import { availability, examReadiness, objectiveReadiness, recommendations, skillMastery } from './learning/mastery.ts';
import { attachConsole, attachSshTerminal } from './terminal/gateway.ts';
import { resolveFactsLenient } from './lab/shell.ts';
import type { GradeReport } from './grading/grader.ts';
import { examBase, generateExam, resolveExam } from './exams.ts';
import { CATEGORY_ORDER, CATEGORY_TITLES, topologyFor, usesOf } from './content/compose.ts';
import { completeness } from './content/completeness.ts';
import type { TComposedExam, TMockExam } from '../shared/schema.ts';

declare module 'fastify' { interface FastifyRequest { user: User | null } }

export interface AppDeps { db: DB; content: Content; cfg: LoadedConfig; engine: LabEngine; webDir?: string; logger?: FastifyBaseLogger }

export async function buildApp(deps: AppDeps) {
  const { db, content, cfg, engine } = deps;
  const app = Fastify({ ...(deps.logger ? { loggerInstance: deps.logger } : { logger: false }), trustProxy: cfg.config.server.trust_proxy, bodyLimit: 256 * 1024 });
  await app.register(cookie);
  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });
  const index = buildIndex(content);
  const avail = availability(content);
  const moduleStatus = new Map(completeness(content).map((m) => [m.id, m]));

  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req) => { req.user = sessionUser(db, req.cookies[SESSION_COOKIE]); });
  // Same-origin protection for state-changing requests (cookies are SameSite=Strict as well).
  app.addHook('onRequest', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || !req.url.startsWith('/api/')) return;
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return reply.code(403).send({ error: 'Cerere din altă origine refuzată.' });
  });

  const needUser = (req: FastifyRequest, reply: FastifyReply): User | null => {
    if (!req.user) { void reply.code(401).send({ error: 'Nu ești autentificat.' }); return null; }
    return req.user;
  };
  const fail = (reply: FastifyReply, e: unknown) => {
    if (e instanceof LabError) return reply.code(e.status).send({ error: e.message });
    app.log.error(e);
    return reply.code(500).send({ error: (e as Error).message });
  };
  const setCookie = (reply: FastifyReply, sid: string) => reply.setCookie(SESSION_COOKIE, sid, { httpOnly: true, sameSite: 'strict', secure: cfg.config.server.secure_cookies, path: '/', maxAge: cfg.config.server.session_ttl_hours * 3600 });
  const touch = (userId: number, kind: string, ref: string, title: string, url: string) =>
    db.prepare('INSERT OR REPLACE INTO activity (user_id, kind, ref, title, url, at) VALUES (?, ?, ?, ?, ?, ?)').run(userId, kind, ref, title, url, Date.now());

  // ------------------------------------------------------------- auth
  app.get('/api/auth/state', async (req) => ({ setupRequired: userCount(db) === 0, user: req.user }));
  app.post<{ Body: { username: string; displayName?: string; password: string } }>('/api/auth/setup', async (req, reply) => {
    if (userCount(db) > 0) return reply.code(409).send({ error: 'Configurarea inițială este deja făcută.' });
    try {
      createUser(db, String(req.body?.username ?? ''), String(req.body?.displayName ?? ''), String(req.body?.password ?? ''), 'admin');
      const s = login(db, req.body.username, req.body.password, cfg.config.server.session_ttl_hours)!;
      setCookie(reply, s.sid);
      return { user: s.user };
    } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });
  // Brute-force guard: 5 failed sign-ins for one account from one address lock that pair for 5 minutes.
  const failures = new Map<string, { n: number; until: number }>();
  app.post<{ Body: { username: string; password: string } }>('/api/auth/login', async (req, reply) => {
    const key = `${req.ip}|${String(req.body?.username ?? '').toLowerCase()}`;
    const f = failures.get(key);
    if (f && f.until > Date.now()) return reply.code(429).send({ error: 'Prea multe autentificări eșuate. Încearcă din nou peste câteva minute.' });
    const s = login(db, String(req.body?.username ?? ''), String(req.body?.password ?? ''), cfg.config.server.session_ttl_hours);
    if (!s) {
      const n = (f && f.until > Date.now() - 15 * 60000 ? f.n : 0) + 1;
      failures.set(key, { n, until: n >= 5 ? Date.now() + 5 * 60000 : Date.now() });
      if (failures.size > 10000) failures.clear();
      return reply.code(401).send({ error: 'Nume de utilizator sau parolă greșite.' });
    }
    failures.delete(key);
    setCookie(reply, s.sid);
    return { user: s.user };
  });
  app.post('/api/auth/logout', async (req, reply) => { logout(db, req.cookies[SESSION_COOKIE]); reply.clearCookie(SESSION_COOKIE, { path: '/' }); return { ok: true }; });
  app.post<{ Body: { username: string; displayName?: string; password: string; role?: 'admin' | 'learner' } }>('/api/users', async (req, reply) => {
    const u = needUser(req, reply); if (!u) return;
    if (u.role !== 'admin') return reply.code(403).send({ error: 'Doar un administrator poate adăuga conturi.' });
    try { return { user: createUser(db, String(req.body.username), String(req.body.displayName ?? ''), String(req.body.password), req.body.role === 'admin' ? 'admin' : 'learner') }; } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });

  // ------------------------------------------------------------- content (requires sign-in)
  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/auth/') || req.url === '/api/health') return;
    if (!req.user) return reply.code(401).send({ error: 'Nu ești autentificat.' });
  });
  app.get('/api/health', async () => ({ ok: true }));

  app.get('/api/meta', async () => ({
    objectives: content.objectives,
    skills: content.skills,
    curriculum: {
      course: content.curriculum.course,
      modules: content.curriculum.modules.map((m) => ({
        ...m,
        completeness: moduleStatus.get(m.id),
        cheatsheets: [...content.cheatsheets.values()].filter((c) => c.meta.modules.includes(m.id)).map((c) => ({ id: c.meta.id, title: c.meta.title })),
        lessons: m.lessons.map((l) => {
          if (typeof l !== 'string') return { ...l, planned: true };
          const x = content.lessons.get(l)!;
          return { id: x.meta.id, title: x.meta.title, planned: false, minutes: x.meta.minutes, level: x.meta.level, summary: x.meta.summary, objectives: x.meta.objectives, skills: x.meta.skills, labs: x.meta.labs, beyond: x.meta.beyond, words: x.words, questions: content.quizzes.get(x.meta.id)?.length ?? 0 };
        }),
      })),
    },
    labs: [...content.labs.values()].map(labSummary),
    exams: examList(),
    commands: [...content.commands.values()].map((c) => ({ id: c.id, name: c.name, group: c.group, skills: c.skills, objectives: c.objectives, purpose: c.purpose, syntax: c.syntax, drills: c.drills.length, beyond: c.beyond })),
    terms: [...content.terms.values()],
    templates: [...content.templates.values()],
  }));

  // ------------------------------------------------------------- reference layer
  const pageSummary = <M extends { id: string; title: string; summary: string; order: number }>(p: { meta: M }) => ({ ...p.meta });
  const byOrder = <T extends { order: number; title: string }>(a: T, b: T) => a.order - b.order || a.title.localeCompare(b.title);
  app.get('/api/cheatsheets', async () => [...content.cheatsheets.values()].map(pageSummary).sort(byOrder));
  app.get<{ Params: { id: string } }>('/api/cheatsheets/:id', async (req, reply) => {
    const p = content.cheatsheets.get(req.params.id);
    if (!p) return reply.code(404).send({ error: 'Fișa nu există.' });
    return { meta: p.meta, body: p.body };
  });
  app.get('/api/reference', async () => [...content.reference.values()].map(pageSummary).sort(byOrder));
  app.get<{ Params: { id: string } }>('/api/reference/:id', async (req, reply) => {
    const p = content.reference.get(req.params.id);
    if (!p) return reply.code(404).send({ error: 'Pagina nu există.' });
    return { meta: p.meta, body: p.body };
  });
  app.get('/api/errors', async () => [...content.errors.values()]);
  app.get('/api/cases', async () => [...content.cases.values()].map(({ id, title, summary, areas, takeaway, objectives }) => ({ id, title, summary, areas, takeaway, objectives })));
  app.get<{ Params: { id: string } }>('/api/cases/:id', async (req, reply) => {
    const c = content.cases.get(req.params.id);
    if (!c) return reply.code(404).send({ error: 'Studiul de caz nu există.' });
    return c;
  });

  app.get<{ Params: { id: string } }>('/api/lessons/:id', async (req, reply) => {
    const l = content.lessons.get(req.params.id);
    if (!l) return reply.code(404).send({ error: 'Lecția nu există.' });
    const progress = db.prepare('SELECT status, position FROM lesson_progress WHERE user_id = ? AND lesson_id = ?').get(req.user!.id, l.meta.id);
    const answered = db.prepare(`SELECT item_id, correct, MAX(created_at) AS at FROM answers WHERE user_id = ? AND source = 'quiz' AND ref = ? GROUP BY item_id`).all(req.user!.id, l.meta.id);
    return { meta: l.meta, body: l.body, quiz: (content.quizzes.get(l.meta.id) ?? []).map(questionView), progress: progress ?? null, answered };
  });
  app.post<{ Params: { id: string }; Body: { status?: 'started' | 'completed'; position?: string } }>('/api/lessons/:id/progress', async (req, reply) => {
    const l = content.lessons.get(req.params.id);
    if (!l) return reply.code(404).send({ error: 'Lecția nu există.' });
    const u = req.user!;
    const cur = db.prepare('SELECT status FROM lesson_progress WHERE user_id = ? AND lesson_id = ?').get(u.id, l.meta.id) as { status: string } | undefined;
    const status = req.body?.status === 'completed' || cur?.status === 'completed' ? 'completed' : 'started';
    const t = Date.now();
    db.prepare(`INSERT INTO lesson_progress (user_id, lesson_id, status, position, updated_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, lesson_id) DO UPDATE SET status = excluded.status, position = COALESCE(excluded.position, position), updated_at = excluded.updated_at, completed_at = COALESCE(completed_at, excluded.completed_at)`)
      .run(u.id, l.meta.id, status, req.body?.position ?? null, t, status === 'completed' ? t : null);
    touch(u.id, 'lesson', l.meta.id, l.meta.title, `/learn/${l.meta.id}${req.body?.position ? `#${req.body.position}` : ''}`);
    return { status };
  });
  app.post<{ Params: { id: string }; Body: { response: unknown } }>('/api/quiz/:id/answer', async (req, reply) => {
    const q = content.questions.get(req.params.id);
    if (!q) return reply.code(404).send({ error: 'Întrebarea nu există.' });
    const g = gradeQuestion(q, req.body?.response);
    db.prepare('INSERT INTO answers (user_id, source, item_id, ref, correct, response, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(req.user!.id, 'quiz', q.id, q.lesson, g.correct ? 1 : 0, JSON.stringify(req.body?.response ?? null).slice(0, 2000), Date.now());
    return g;
  });

  app.get<{ Params: { id: string } }>('/api/commands/:id', async (req, reply) => {
    const c = content.commands.get(req.params.id);
    if (!c) return reply.code(404).send({ error: 'Comanda nu există.' });
    const drills = db.prepare(`SELECT item_id, SUM(correct) AS correct, COUNT(*) AS total FROM answers WHERE user_id = ? AND source = 'drill' AND ref = ? GROUP BY item_id`).all(req.user!.id, c.id);
    const lessons = [...content.lessons.values()].filter((l) => l.meta.commands.includes(c.id)).map((l) => ({ id: l.meta.id, title: l.meta.title }));
    const labs = [...content.labs.values()].filter((l) => l.commands.includes(c.id)).map(labSummary);
    return { command: commandView(c), drills, lessons, labs };
  });
  app.post<{ Params: { id: string; drill: string }; Body: { text: string } }>('/api/commands/:id/drills/:drill', async (req, reply) => {
    const c = content.commands.get(req.params.id);
    const d = c?.drills.find((x) => x.id === req.params.drill);
    if (!c || !d) return reply.code(404).send({ error: 'Exercițiul nu există.' });
    const text = normCommand(String(req.body?.text ?? ''));
    const correct = d.answers.some((a) => new RegExp(`^(?:${a})$`).test(text));
    db.prepare('INSERT INTO answers (user_id, source, item_id, ref, correct, response, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(req.user!.id, 'drill', d.id, c.id, correct ? 1 : 0, JSON.stringify(text).slice(0, 1000), Date.now());
    return { correct, explain: d.explain, example: d.example ?? d.answers[0] };
  });

  app.get<{ Querystring: { q?: string } }>('/api/search', async (req) => search(index, String(req.query.q ?? '')));

  // ------------------------------------------------------------- labs & exams (definitions)
  const gradedAttempt = (userId: number, refId: string) => !!db.prepare('SELECT 1 FROM lab_attempts WHERE user_id = ? AND ref_id = ? AND score IS NOT NULL LIMIT 1').get(userId, refId);

  app.get<{ Params: { id: string } }>('/api/labs/:id', async (req, reply) => {
    const lab = content.labs.get(req.params.id);
    if (!lab) return reply.code(404).send({ error: 'Laboratorul nu există.' });
    const u = req.user!;
    const attempts = db.prepare('SELECT id, started_at, finished_at, duration_s, hints_used, resets, score, passed, reboot_tested, persistence_ok FROM lab_attempts WHERE user_id = ? AND ref_id = ? AND score IS NOT NULL ORDER BY id DESC LIMIT 20').all(u.id, lab.id);
    return { lab: labView(lab, content), blockers: engine.blockers(labEnvironment(lab)), attempts, solutionAvailable: attempts.length > 0 };
  });
  app.get<{ Params: { id: string } }>('/api/labs/:id/solution', async (req, reply) => {
    const lab = content.labs.get(req.params.id);
    if (!lab) return reply.code(404).send({ error: 'Laboratorul nu există.' });
    if (!gradedAttempt(req.user!.id, lab.id)) return reply.code(403).send({ error: 'Soluția se deblochează după ce ai verificat laboratorul cel puțin o dată.' });
    return { solution: lab.solution, diagnosis: lab.diagnosis ?? null };
  });
  app.get<{ Params: { id: string } }>('/api/exams/:id', async (req, reply) => {
    const gen = content.generators.get(req.params.id);
    if (gen) {
      const pool = generatorPool(gen);
      const topology = topologyFor(pool, content.templates);
      const view = examView({ ...gen, instructions: gen.instructions, topology, requires: [], setup: [], faults: [], tasks: [], solution: '' }, content);
      const byCategory = CATEGORY_ORDER.map((c) => ({ id: c, title: CATEGORY_TITLES[c], tasks: pool.filter((t) => t.category === c).length })).filter((c) => c.tasks > 0);
      return { exam: { ...view, ...generatorSummary(gen), pool: pool.length, categories: byCategory }, blockers: engine.blockers({ kind: 'exam', id: gen.id, title: gen.title, version: gen.version, mode: 'exam', topology, requires: [], setup: [], faults: [], tasks: [], passScore: gen.pass_score, reboot: true, minutes: gen.minutes }) };
    }
    const ex = content.exams.get(req.params.id);
    if (!ex) return reply.code(404).send({ error: 'Examenul nu există.' });
    return { exam: { ...examView(ex, content), ...fixedSummary(ex), tasks: ex.tasks.map((t) => ({ id: t.id, title: t.title, points: t.points, objectives: t.objectives })) }, blockers: engine.blockers(examEnvironment(ex)) };
  });

  // ------------------------------------------------------------- mock exams and the exam-task catalog
  const DIFFICULTY = ['beginner', 'intermediate', 'realistic', 'difficult', 'generated'];
  const fixedSummary = (e: TMockExam) => ({ id: e.id, title: e.title, difficulty: e.difficulty, generated: false, minutes: e.minutes, summary: e.summary, tasks: e.tasks.length, points: e.tasks.reduce((s, t) => s + t.points, 0), pass_score: e.pass_score, nodes: e.topology.nodes.length });
  const generatorPool = (g: TComposedExam) => [...content.examTasks.values()].filter((t) => !('random' in g.compose) || !g.compose.random.levels || g.compose.random.levels.includes(t.level));
  const generatorSummary = (g: TComposedExam) => ({ id: g.id, title: g.title, difficulty: g.difficulty, generated: true, minutes: g.minutes, summary: g.summary, tasks: 'random' in g.compose ? g.compose.random.count : 0, points: null, pass_score: g.pass_score, nodes: topologyFor(generatorPool(g), content.templates).nodes.length });
  function examList() {
    return [...[...content.exams.values()].map(fixedSummary), ...[...content.generators.values()].map(generatorSummary)]
      .sort((a, b) => DIFFICULTY.indexOf(a.difficulty) - DIFFICULTY.indexOf(b.difficulty) || a.id.localeCompare(b.id));
  }
  app.get('/api/exam-tasks', async (req) => {
    const passed = new Set((db.prepare(`SELECT DISTINCT ref_id FROM lab_attempts WHERE user_id = ? AND kind = 'lab' AND passed = 1`).all(req.user!.id) as { ref_id: string }[]).map((r) => r.ref_id));
    const tried = new Set((db.prepare(`SELECT DISTINCT ref_id FROM lab_attempts WHERE user_id = ? AND kind = 'lab' AND score IS NOT NULL`).all(req.user!.id) as { ref_id: string }[]).map((r) => r.ref_id));
    const available = engine.capabilities();
    return [...content.examTasks.values()].map((t) => ({
      id: t.id, category: t.category, level: t.level, title: t.title, summary: t.summary, points: t.points, minutes: t.minutes, objectives: t.objectives, skills: t.skills,
      nodes: t.needs.serverb ? 2 : 1, disks: t.needs.disks, nic2: t.needs.nic2, requires: t.requires, runnable: t.requires.every((r) => available.has(r)),
      status: passed.has(t.id) ? 'passed' : tried.has(t.id) ? 'attempted' : 'new', uses: [...usesOf(t)],
    }));
  });

  // ------------------------------------------------------------- lab engine
  app.get('/api/engine/status', async () => engine.status());
  const ownInstance = (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply): InstanceRow | null => {
    const inst = engine.instance(req.params.id);
    if (!inst || inst.user_id !== req.user!.id) { void reply.code(404).send({ error: 'Mediul de laborator nu există.' }); return null; }
    return inst;
  };
  app.post<{ Params: { id: string } }>('/api/labs/:id/start', async (req, reply) => {
    const lab = content.labs.get(req.params.id);
    if (!lab) return reply.code(404).send({ error: 'Laboratorul nu există.' });
    try {
      const id = await engine.createLab(req.user!.id, labEnvironment(lab));
      touch(req.user!.id, 'lab', lab.id, `${lab.id} — ${lab.title}`, lab.mode === 'troubleshooting' ? `/troubleshooting/${lab.id}` : `/labs/${lab.id}`);
      return { instance: id };
    } catch (e) { return fail(reply, e); }
  });
  app.post<{ Params: { id: string } }>('/api/exams/:id/start', async (req, reply) => {
    const gen = content.generators.get(req.params.id);
    const fixed = content.exams.get(req.params.id);
    if (!gen && !fixed) return reply.code(404).send({ error: 'Examenul nu există.' });
    try {
      const ex = gen ? generateExam(content, db, req.user!.id, gen.id, engine.capabilities()) : fixed!;
      const id = await engine.createLab(req.user!.id, examEnvironment(ex));
      return { instance: id };
    } catch (e) { return fail(reply, e); }
  });
  app.get('/api/instances/active', async (req) => {
    return db.prepare(`SELECT id, kind, ref_id, state, stage, created_at, expires_at FROM lab_instances WHERE user_id = ? AND state != 'destroyed' ORDER BY created_at DESC`).all(req.user!.id);
  });
  app.get<{ Params: { id: string } }>('/api/instances/:id', async (req, reply) => {
    const inst = ownInstance(req, reply); if (!inst) return;
    const env = engine.environmentFor(inst);
    const facts = engine.facts(inst.id);
    const nodes = engine.nodes(inst.id).map((n) => {
      const def = env.topology.nodes.find((x) => x.name === n.name);
      const f = JSON.parse(n.facts) as Record<string, unknown>;
      return { name: n.name, role: def?.role, terminal: def?.terminal ?? true, ssh: def?.ssh ?? true, template: n.template, vmid: n.vmid, ip: n.ip, hostname: facts[n.name]?.fqdn,
        disks: Object.entries(f).filter(([k]) => /^disk\d+$/.test(k)).map(([k, v]) => ({ key: k, path: v })), nics: Object.entries(f).filter(([k]) => /^nic\d+$/.test(k)).map(([k, v]) => ({ key: k, dev: v })), spareIps: f.spare_ips ?? [] };
    });
    const last = db.prepare('SELECT id, score, passed, report, finished_at FROM lab_attempts WHERE instance_id = ? AND score IS NOT NULL ORDER BY id DESC LIMIT 1').get(inst.id) as { id: number; report: string } | undefined;
    const marks = Object.fromEntries((db.prepare('SELECT task_id, mark FROM task_marks WHERE instance_id = ?').all(inst.id) as { task_id: string; mark: string }[]).map((m) => [m.task_id, m.mark]));
    const isExam = inst.kind === 'exam';
    const def = isExam ? { ...examView(resolveExam(content, db, inst.ref_id)!, content, facts), base: examBase(inst.ref_id, content) } : labView(content.labs.get(inst.ref_id)!, content, facts);
    const diag = db.prepare(`SELECT level FROM hints_revealed WHERE instance_id = ? AND task_id = '__diagnosis' ORDER BY level`).all(inst.id) as { level: number }[];
    const lab = !isExam ? content.labs.get(inst.ref_id) : undefined;
    return {
      instance: { id: inst.id, kind: inst.kind, refId: inst.ref_id, state: inst.state, stage: inst.stage, error: inst.error, createdAt: inst.created_at, readyAt: inst.ready_at, expiresAt: inst.expires_at, resetCount: inst.reset_count, hintsUsed: inst.hints_used, busy: engine.isBusy(inst.id),
        deadline: isExam && inst.ready_at ? inst.ready_at + env.minutes! * 60000 : null },
      definition: def,
      nodes,
      hints: isExam ? {} : engine.hintsShown(inst.id),
      diagnosis: lab?.diagnosis ? {
        causes: diag.some((d) => d.level >= 1) ? lab.diagnosis.causes.map((c) => resolveFactsLenient(c, facts)) : null,
        inspect: diag.some((d) => d.level >= 2) ? lab.diagnosis.inspect.map((x) => ({ run: resolveFactsLenient(x.run, facts), look_for: resolveFactsLenient(x.look_for, facts) })) : null,
      } : null,
      report: last ? JSON.parse(last.report) : null,
      marks,
      events: engine.events(inst.id, 25),
      console: !!engine.consoleConfig(),
    };
  });
  for (const action of ['check', 'reset', 'destroy'] as const) {
    app.post<{ Params: { id: string }; Body: { reboot?: boolean } }>(`/api/instances/:id/${action}`, async (req, reply) => {
      const inst = ownInstance(req, reply); if (!inst) return;
      try {
        if (action === 'check') engine.gradeLab(inst.id, inst.kind === 'exam' ? {} : { reboot: req.body?.reboot });
        else if (action === 'reset') engine.resetLab(inst.id);
        else engine.destroyLab(inst.id);
        return { ok: true };
      } catch (e) { return fail(reply, e); }
    });
  }
  app.post<{ Params: { id: string; node: string } }>('/api/instances/:id/nodes/:node/power-reset', async (req, reply) => {
    const inst = ownInstance(req, reply); if (!inst) return;
    try { await engine.powerReset(inst.id, req.params.node); return { ok: true }; } catch (e) { return fail(reply, e); }
  });
  app.post<{ Params: { id: string }; Body: { taskId: string } }>('/api/instances/:id/hint', async (req, reply) => {
    const inst = ownInstance(req, reply); if (!inst) return;
    try { return engine.revealHint(inst.id, req.user!.id, String(req.body?.taskId ?? '')); } catch (e) { return fail(reply, e); }
  });
  app.post<{ Params: { id: string } }>('/api/instances/:id/diagnosis', async (req, reply) => {
    const inst = ownInstance(req, reply); if (!inst) return;
    const lab = inst.kind === 'lab' ? content.labs.get(inst.ref_id) : undefined;
    if (!lab?.diagnosis) return reply.code(404).send({ error: 'Acest laborator nu are un ghid de diagnosticare.' });
    const shown = (db.prepare(`SELECT COUNT(*) AS n FROM hints_revealed WHERE instance_id = ? AND task_id = '__diagnosis'`).get(inst.id) as { n: number }).n;
    if (shown >= 2) return reply.code(409).send({ error: 'Cauza, remedierea și verificarea se deblochează după ce verifici laboratorul.' });
    tx(db, () => {
      db.prepare(`INSERT INTO hints_revealed (instance_id, task_id, level, created_at) VALUES (?, '__diagnosis', ?, ?)`).run(inst.id, shown + 1, Date.now());
      db.prepare('UPDATE lab_instances SET hints_used = hints_used + 1 WHERE id = ?').run(inst.id);
    });
    return { level: shown + 1 };
  });
  app.post<{ Params: { id: string }; Body: { taskId: string; mark: string } }>('/api/instances/:id/marks', async (req, reply) => {
    const inst = ownInstance(req, reply); if (!inst) return;
    const mark = String(req.body?.mark);
    if (!['untouched', 'in-progress', 'review', 'completed'].includes(mark)) return reply.code(400).send({ error: 'marcaj invalid' });
    db.prepare('INSERT OR REPLACE INTO task_marks (instance_id, task_id, mark) VALUES (?, ?, ?)').run(inst.id, String(req.body.taskId), mark);
    return { ok: true };
  });
  app.get<{ Params: { id: string } }>('/api/instances/:id/events', async (req, reply) => {
    const inst = ownInstance(req, reply); if (!inst) return;
    return engine.events(inst.id, 500);
  });

  // ------------------------------------------------------------- history
  app.get<{ Querystring: { ref?: string; kind?: string } }>('/api/attempts', async (req) => {
    const where = ['user_id = ?', 'score IS NOT NULL'];
    const args: (string | number)[] = [req.user!.id];
    if (req.query.ref) { where.push('ref_id = ?'); args.push(req.query.ref); }
    if (req.query.kind) { where.push('kind = ?'); args.push(req.query.kind); }
    return db.prepare(`SELECT id, instance_id, kind, ref_id, mode, started_at, finished_at, duration_s, hints_used, resets, score, passed, reboot_tested, persistence_ok FROM lab_attempts WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 200`).all(...args);
  });
  app.get<{ Params: { id: string } }>('/api/attempts/:id', async (req, reply) => {
    const row = db.prepare('SELECT * FROM lab_attempts WHERE id = ? AND user_id = ?').get(Number(req.params.id), req.user!.id) as { report: string | null } | undefined;
    if (!row) return reply.code(404).send({ error: 'Încercarea nu există.' });
    return { ...row, report: row.report ? JSON.parse(row.report) as GradeReport : null };
  });

  // ------------------------------------------------------------- progress & dashboard
  app.get('/api/progress', async (req) => {
    const u = req.user!;
    const ev = gatherEvidence(db, content, u.id);
    const skills = skillMastery(content, ev, avail);
    const objectives = objectiveReadiness(content, ev, avail);
    const readiness = examReadiness(content, ev, objectives);
    const active = db.prepare(`SELECT id, ref_id, kind FROM lab_instances WHERE user_id = ? AND state NOT IN ('destroyed') ORDER BY created_at DESC LIMIT 1`).get(u.id) as { id: string; ref_id: string; kind: string } | undefined;
    const recs = recommendations(content, ev, skills, readiness, active ? { id: active.id, refId: active.ref_id, kind: active.kind } : null);
    const lessons = db.prepare('SELECT lesson_id, status, position, updated_at FROM lesson_progress WHERE user_id = ?').all(u.id);
    const lastActivity = db.prepare('SELECT kind, ref, title, url, at FROM activity WHERE user_id = ? ORDER BY at DESC LIMIT 5').all(u.id);
    const recentLabs = db.prepare(`SELECT id, ref_id, mode, finished_at, duration_s, hints_used, resets, score, passed, persistence_ok, reboot_tested FROM lab_attempts WHERE user_id = ? AND kind = 'lab' AND score IS NOT NULL ORDER BY finished_at DESC LIMIT 8`).all(u.id) as { id: number; ref_id: string }[];
    const exams = db.prepare(`SELECT id, ref_id, finished_at, duration_s, score, passed, persistence_ok FROM lab_attempts WHERE user_id = ? AND kind = 'exam' AND score IS NOT NULL ORDER BY finished_at`).all(u.id);
    // Skill impact of each recent lab: the skills it trains and their current mastery.
    const labImpact = recentLabs.map((a) => ({ ...a, skills: (content.labs.get(a.ref_id)?.skills ?? []).map((s) => ({ id: s, mastery: skills.get(s)?.overall ?? 0 })) }));
    const answers = db.prepare(`SELECT COUNT(*) AS n, SUM(correct) AS c FROM answers WHERE user_id = ? AND source = 'quiz'`).get(u.id) as { n: number; c: number | null };
    const redo = [...new Map(ev.attempts.filter((a) => a.kind === 'lab').sort((a, b) => a.finishedAt - b.finishedAt).map((a) => [a.refId, a])).values()]
      .filter((a) => !a.passed || a.persistenceOk === false || a.hints >= 3)
      .map((a) => ({ refId: a.refId, score: a.score, reason: !a.passed ? `ultimul scor ${Math.round(a.score)}%` : a.persistenceOk === false ? 'a picat verificarea persistenței' : `${a.hints} indicii folosite` }));
    return {
      readiness,
      skills: Object.fromEntries(skills),
      objectives: Object.fromEntries(objectives),
      recommendations: recs,
      lessons,
      lastActivity,
      recentLabs: labImpact,
      exams,
      redo,
      labsPassed: new Set(ev.attempts.filter((a) => a.kind === 'lab' && a.passed).map((a) => a.refId)).size,
      quiz: { answered: answers.n, correct: answers.c ?? 0 },
    };
  });

  // ------------------------------------------------------------- documentation (docs/*.md, rendered in the app)
  const docsDir = path.resolve(import.meta.dirname, '..', 'docs');
  const docList = () => (fs.existsSync(docsDir) ? fs.readdirSync(docsDir) : []).filter((f) => /^[A-Za-z0-9_-]+\.md$/.test(f)).sort().map((f) => {
    const body = fs.readFileSync(path.join(docsDir, f), 'utf8');
    return { id: f.replace(/\.md$/, ''), title: body.match(/^# (.+)$/m)?.[1] ?? f, body };
  });
  app.get('/api/docs', async () => docList().map(({ id, title }) => ({ id, title })));
  app.get<{ Params: { id: string } }>('/api/docs/:id', async (req, reply) => {
    const d = docList().find((x) => x.id === req.params.id);
    if (!d) return reply.code(404).send({ error: 'Documentul nu există.' });
    return d;
  });

  // ------------------------------------------------------------- infrastructure (admin)
  app.get('/api/infra/orphans', async (req, reply) => {
    if (req.user!.role !== 'admin') return reply.code(403).send({ error: 'Doar pentru administratori.' });
    try { return await engine.orphans(); } catch (e) { return fail(reply, e); }
  });
  app.post<{ Params: { vmid: string } }>('/api/infra/orphans/:vmid/destroy', async (req, reply) => {
    if (req.user!.role !== 'admin') return reply.code(403).send({ error: 'Doar pentru administratori.' });
    try { await engine.destroyOrphan(Number(req.params.vmid)); return { ok: true }; } catch (e) { return fail(reply, e); }
  });
  app.get('/api/infra/instances', async (req, reply) => {
    if (req.user!.role !== 'admin') return reply.code(403).send({ error: 'Doar pentru administratori.' });
    return db.prepare(`SELECT i.id, i.kind, i.ref_id, i.state, i.stage, i.created_at, i.expires_at, u.username, (SELECT GROUP_CONCAT(name || ':' || COALESCE(vmid,'-') || ':' || COALESCE(ip,'-'), ' ') FROM lab_nodes WHERE instance_id = i.id) AS nodes FROM lab_instances i JOIN users u ON u.id = i.user_id WHERE i.state != 'destroyed' ORDER BY i.created_at DESC`).all();
  });

  // ------------------------------------------------------------- terminal websocket
  app.get<{ Params: { id: string; node: string }; Querystring: { mode?: string; cols?: string; rows?: string } }>('/ws/terminal/:id/:node', { websocket: true }, (socket, req) => {
    const origin = req.headers.origin;
    const deny = (msg: string) => { socket.send(JSON.stringify({ t: 'x', d: msg })); socket.close(); };
    if (origin && new URL(origin).host !== req.headers.host) return deny('Cerere de terminal din altă origine refuzată.');
    const user = sessionUser(db, req.cookies[SESSION_COOKIE]);
    if (!user) return deny('Nu ești autentificat.');
    const inst = engine.instance(req.params.id);
    if (!inst || inst.user_id !== user.id) return deny('Mediul de laborator nu există.');
    if (!['ready', 'running', 'passed', 'failed', 'grading'].includes(inst.state) && req.query.mode !== 'console') return deny(`Mediul este în starea „${STATE_RO[inst.state]}”; terminalul se deschide când este gata.`);
    const env = engine.environmentFor(inst);
    const def = env.topology.nodes.find((n) => n.name === req.params.node);
    const node = engine.nodes(inst.id).find((n) => n.name === req.params.node);
    if (!def || !node || !def.terminal || !node.ip) return deny('Acest nod nu are terminal.');
    if (req.query.mode !== 'console' && def.ssh === false) return deny('Pe acest nod lucrezi doar din consola serială.');
    const cols = Math.max(20, Math.min(500, Number(req.query.cols) || 120));
    const rows = Math.max(5, Math.min(300, Number(req.query.rows) || 32));
    if (req.query.mode === 'console') void attachConsole(socket, engine, inst.id, node, cols, rows);
    else void attachSshTerminal(socket, engine, inst.id, node, cols, rows);
  });

  // ------------------------------------------------------------- static web app
  const webDir = deps.webDir ?? path.resolve(import.meta.dirname, '..', 'dist');
  if (fs.existsSync(path.join(webDir, 'index.html'))) {
    await app.register(staticFiles, { root: webDir, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/ws/')) return reply.code(404).send({ error: 'Nu a fost găsit' });
      return reply.type('text/html').sendFile('index.html');
    });
  }
  return app;
}
