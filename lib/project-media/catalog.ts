import "server-only";

import missionCrm from "@/app/[lang]/(home)/_assets/projects/mission-crm.png";
import pampadu from "@/app/[lang]/(home)/_assets/projects/pampadu.png";
import perfectPanel from "@/app/[lang]/(home)/_assets/projects/perfect-panel.png";
import type { BundledProjectCoverKey } from "@/lib/project-media/keys";
import type { ProjectCoverOption } from "@/lib/project-media/types";

const bundledCovers = {
  "bundled/perfect-panel": { label: "Perfect Panel — site builder", image: perfectPanel },
  "bundled/pampadu": { label: "Pampadu — insurance dashboard", image: pampadu },
  "bundled/mission-crm": { label: "Mission-CRM — customer management", image: missionCrm },
} as const satisfies Record<BundledProjectCoverKey, { label: string; image: typeof perfectPanel }>;

export function getBundledProjectCover(key: string) {
  return bundledCovers[key as BundledProjectCoverKey] ?? null;
}

export function getProjectCoverOptions(): ProjectCoverOption[] {
  return Object.entries(bundledCovers).map(([key, cover]) => ({
    key,
    label: cover.label,
    src: cover.image.src,
    width: cover.image.width,
    height: cover.image.height,
  }));
}
