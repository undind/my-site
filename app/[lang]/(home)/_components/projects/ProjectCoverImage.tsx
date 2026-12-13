"use client";

import { useState } from "react";
import Image, { type StaticImageData } from "next/image";

type Props = {
  image: StaticImageData;
  alt: string;
  sizes: string;
  missingLabel: string;
};

export function ProjectCoverImage({ image, alt, sizes, missingLabel }: Props) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <div className="flex h-full items-center justify-center px-4 text-center font-(family-name:--font-geist-mono) text-[13px] text-(--color-grey)">{missingLabel}</div>;
  }

  return <Image src={image} alt={alt} fill sizes={sizes} className="object-contain" onError={() => setFailed(true)} />;
}
