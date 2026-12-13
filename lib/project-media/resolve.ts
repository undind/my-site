import "server-only";

import { getBundledProjectCover } from "@/lib/project-media/catalog";
import type { ResolvedProjectCover } from "@/lib/project-media/types";

export function resolveProjectCover(key: string | null | undefined): ResolvedProjectCover | null {
  if (!key) return null;

  const cover = getBundledProjectCover(key);
  return cover ? { key, image: cover.image } : null;
}
