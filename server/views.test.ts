import { describe, it, expect } from 'vitest';
import { loadContent } from './content/loader.ts';
import { labView, examView } from './views.ts';

const content = loadContent();

describe('help panel in views', () => {
  it('labView exposes help for every task of a SET lab', () => {
    const lab = content.labs.get('SET-01')!;
    const v = labView(lab, content);
    expect(v.tasks.length).toBeGreaterThan(0);
    for (const t of v.tasks) {
      expect(t.help, t.id).toBeDefined();
      expect(t.help!.hints.length).toBeGreaterThan(0);
      expect(t.help!.explanation.length).toBeGreaterThan(0);
    }
  });

  it('examView never exposes help', () => {
    for (const ex of content.exams.values()) {
      for (const t of examView(ex, content).tasks) expect(t.help, `${ex.id}/${t.id}`).toBeUndefined();
    }
  });
});
