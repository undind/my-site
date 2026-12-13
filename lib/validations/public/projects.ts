import { z } from "zod";

const pageSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(10000))
  .catch(1);

export function parsePublicProjectPage(searchParams: Record<string, string | string[] | undefined>): number {
  return z.object({ page: pageSchema }).catch({ page: 1 }).parse(searchParams).page;
}
