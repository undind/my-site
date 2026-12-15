import type { StaticImageData } from "next/image";

import missionCrm from "@/app/[lang]/(home)/_assets/projects/mission-crm.png";
import pampadu from "@/app/[lang]/(home)/_assets/projects/pampadu.png";
import perfectPanel from "@/app/[lang]/(home)/_assets/projects/perfect-panel.png";

export type BlogAsset = {
  key: string;
  image: StaticImageData;
};

const blogAssets: Record<string, { label: string; image: StaticImageData }> = {
  "bundled/mission-crm": { label: "Mission CRM workspace", image: missionCrm },
  "bundled/pampadu": { label: "Pampadu insurance overview", image: pampadu },
  "bundled/perfect-panel": { label: "Perfect Panel site builder", image: perfectPanel },
};

export function getBlogAsset(key: string): BlogAsset | null {
  const asset = blogAssets[key];
  return asset ? { key, image: asset.image } : null;
}

export function isRegisteredBlogAsset(key: string): boolean {
  return Object.hasOwn(blogAssets, key);
}

export type BlogAssetOption = ReturnType<typeof getBlogAssetOptions>[number];

export function getBlogAssetOptions() {
  return Object.entries(blogAssets).map(([key, asset]) => ({
    key,
    label: asset.label,
    src: asset.image.src,
    width: asset.image.width,
    height: asset.image.height,
  }));
}
