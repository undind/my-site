import { z } from "zod";

import { isBundledProjectCoverKey } from "@/lib/project-media/keys";

export const projectCoverKeySchema = z
  .string()
  .trim()
  .max(200)
  .regex(/^(?:bundled\/[a-z0-9]+(?:-[a-z0-9]+)*|media\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/, "Select a valid cover");

export function isRegisteredProjectCoverKey(key: string): boolean {
  return isBundledProjectCoverKey(key);
}
