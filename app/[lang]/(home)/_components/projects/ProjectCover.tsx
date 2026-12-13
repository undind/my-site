import { cn } from "cn";

import { ProjectCoverImage } from "@/app/[lang]/(home)/_components/projects/ProjectCoverImage";
import { resolveProjectCover } from "@/lib/project-media/resolve";

export const projectCardImageSizes = "(min-width: 1312px) 616px, (min-width: 1024px) calc(50vw - 40px), (min-width: 832px) 800px, calc(100vw - 32px)";
export const projectDetailImageSizes = "(min-width: 832px) 800px, calc(100vw - 32px)";

type Props = {
  coverImage: string | null;
  alt: string;
  missingLabel: string;
  placement?: "card" | "detail";
  className?: string;
};

export function ProjectCover({ coverImage, alt, missingLabel, placement = "card", className }: Props) {
  const cover = resolveProjectCover(coverImage);
  const sizes = placement === "detail" ? projectDetailImageSizes : projectCardImageSizes;

  return (
    <div className={cn("relative aspect-[8/5] w-full overflow-hidden rounded-2xl border border-(--color-dark-light) bg-(--background-secondary)", className)}>
      {cover ? (
        <ProjectCoverImage key={cover.key} image={cover.image} alt={alt} sizes={sizes} missingLabel={missingLabel} />
      ) : (
        <div className="flex h-full items-center justify-center px-4 text-center font-(family-name:--font-geist-mono) text-[13px] text-(--color-grey)">{missingLabel}</div>
      )}
    </div>
  );
}
