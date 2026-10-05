/** Validates /content: schemas, cross-references, lesson structure. `--strict` also fails on warnings. */
import { loadContent } from '../server/content/loader.ts';
import { IMPLEMENTED_CHECKS } from '../server/grading/checks.ts';
import { CHECK_TYPES } from '../shared/checks.ts';

const strict = process.argv.includes('--strict');
const c = loadContent();
const missing = CHECK_TYPES.filter((t) => !IMPLEMENTED_CHECKS.includes(t));
if (missing.length) c.issues.push({ level: 'error', file: 'shared/checks.ts', message: `check types without implementation: ${missing.join(', ')}` });
const errors = c.issues.filter((i) => i.level === 'error');
const warns = c.issues.filter((i) => i.level === 'warn');
for (const i of [...errors, ...warns]) console.log(`${i.level === 'error' ? 'ERROR' : 'warn '} ${i.file}: ${i.message}`);
const words = [...c.lessons.values()].reduce((s, l) => s + l.words, 0);
console.log(`\n${c.lessons.size} lessons (${words} words), ${c.questions.size} questions, ${c.labs.size - c.examTasks.size} labs, ${c.examTasks.size} exam tasks, ${c.exams.size + c.generators.size} mock exams (${c.generators.size} generated), ${c.commands.size} commands, ${c.terms.size} terms, ${c.components.size} scenario components\n${c.cheatsheets.size} cheat sheets, ${c.errors.size} error library entries, ${c.cases.size} case studies, ${c.reference.size} reference pages`);
console.log(`${errors.length} errors, ${warns.length} warnings`);
if (errors.length || (strict && warns.length)) process.exit(1);
