import type { StaticImageData } from "next/image";

export type ResolvedProjectCover = {
  key: string;
  image: StaticImageData;
};

export type ProjectCoverOption = {
  key: string;
  label: string;
  src: string;
  width: number;
  height: number;
};
