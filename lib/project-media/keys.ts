export const bundledProjectCoverKeys = ["bundled/perfect-panel", "bundled/pampadu", "bundled/mission-crm"] as const;

export type BundledProjectCoverKey = (typeof bundledProjectCoverKeys)[number];

export function isBundledProjectCoverKey(key: string): key is BundledProjectCoverKey {
  return (bundledProjectCoverKeys as readonly string[]).includes(key);
}
