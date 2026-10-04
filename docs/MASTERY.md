# Skill mastery, readiness and recommendations

All learning analytics are deterministic functions of recorded evidence (`server/learning/mastery.ts`). There is no
machine learning and no hidden state: the same history always gives the same numbers, and every number on the
dashboard can be traced back to answers and graded attempts.

## Evidence

| Evidence | Dimension | Value |
|---|---|---|
| Quiz answer | theory | 1 correct, 0 wrong |
| Command drill answer | commands | 1 correct, 0 wrong |
| Guided or assisted lab task | guided | task score (0–1), reduced by 5% per hint used, at most 25% |
| Independent or exam-style lab task | independent | task score, same hint reduction |
| Troubleshooting lab task | troubleshooting | task score, same hint reduction |
| Mock exam task | exam | task score |
| Completed lesson | theory | coverage: share of a skill's lessons completed |

Each item counts for the skills and objectives of its question, command, lab task or exam task. Lab task scores
are the final scores, so a task that worked only until the reboot counts as failed.

## Six dimensions per skill

For each skill (and each EX200 objective) the six dimensions are computed separately:

- **Recency.** Evidence loses half its weight every 45 days.
- **Caution with little evidence.** Each dimension starts with prior evidence of value 0 (3 items for theory,
  2 for commands, 0.6 for lab and exam dimensions), so one correct answer is never 100%.
- **Theory** combines quiz results (70%) with lesson coverage (30%).

Score of a dimension = Σ(weight × value) / (Σ weight + prior) × 100.

Only dimensions that have content for the skill count. The overall mastery is the weighted average of the available
dimensions:

| Dimension | Weight |
|---|---|
| theory | 15 |
| commands | 10 |
| guided | 10 |
| independent | 25 |
| troubleshooting | 15 |
| exam | 25 |

States: **learning** below 35, **practicing** 35–69, **proficient** 70–84, **mastered** at 85 or more *and* at least
60% in independent labs or mock exams. Reading and quizzes alone can never make a skill mastered.

## Exam readiness

Readiness averages each dimension over **all** EX200 objectives (an objective without evidence counts as zero) and
adds two practice signals:

| Component | Weight |
|---|---|
| Theory comprehension | 10 |
| Command mastery | 10 |
| Guided & assisted labs | 10 |
| Independent labs | 20 |
| Troubleshooting | 15 |
| Mock exam performance | 20 |
| Persistence verification: share of reboot-tested attempts in the last 60 days whose configuration survived | 10 |
| Recent performance: average score of attempts in the last 14 days | 5 |

Caps:

- Without any mock exam, readiness is capped at **60%**.
- If the last mock exam is older than 30 days, readiness is capped at **80%**.

The dashboard shows the raw value, the cap and its reason, and every component.

## Recommendations

At most six, ordered by priority:

| Priority | Rule |
|---|---|
| 100 | A running environment exists: return to it before it expires. |
| 90 / 85 | Two or more failed troubleshooting attempts in one skill in 30 days: review its lesson, then a fresh troubleshooting lab. |
| 88 | Two or more recent attempts that passed before the reboot but not after: review persistent mounts and configuration. |
| 75 | Readiness at least 45% and no mock exam in 14 days: take a mock exam. |
| 70–76 | Theory at least 65% but practice below 40%: the next guided or independent lab for that skill. |
| 65 | Guided lab passed, independent lab never tried: the independent lab. |
| 60 | Last attempt of a lab failed: redo it. |
| 50 | Labs go well (70%+) but theory is weak (below 40%): the lesson. |
| 40 | Otherwise: the next lesson in course order. |

Each recommendation carries the reason in plain language, so the learner can see why it was chosen.
