// The parts of a review's criteria file (criteria/<id>.yaml) the screener uses.
import { z } from "zod";

export const Stage = z.enum(["abstract", "full_text"]);
export type Stage = z.infer<typeof Stage>;

export const Rule = z.object({
  id: z.string().regex(/^[A-Z]+\d+$/),
  stage: Stage,
  rule: z.string(),
  detail: z.string().optional(),
});
export type Rule = z.infer<typeof Rule>;

export const Criteria = z
  .object({
    id: z.string(),
    /** Identifying details of the review. Never sent to the model. */
    review: z.object({ title: z.string(), journal: z.string().optional() }).loose(),
    question: z.string(),
    criteria: z.object({
      include: z.array(Rule),
      exclude: z.array(Rule),
    }).loose(),
  })
  .loose();
export type Criteria = z.infer<typeof Criteria>;

export function rulesForStages(c: Criteria, stages: readonly Stage[]) {
  const keep = (r: Rule) => stages.includes(r.stage);
  return { include: c.criteria.include.filter(keep), exclude: c.criteria.exclude.filter(keep) };
}

export function ruleIds(c: Criteria, stages: readonly Stage[]): string[] {
  const r = rulesForStages(c, stages);
  return [...r.include, ...r.exclude].map((x) => x.id);
}
