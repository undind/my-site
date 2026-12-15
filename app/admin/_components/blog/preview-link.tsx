"use client";

import Link from "next/link";

import { Button } from "@radix-ui/themes";

import { useAdminEditing } from "@/app/admin/_components/blog/editing-context";

export function BlogPreviewLink({ postId }: { postId: string }) {
  const { activeLocale, guardNavigation } = useAdminEditing();
  return (
    <Button asChild variant="surface">
      <Link href={`/admin/blog/preview/${postId}?lang=${activeLocale}`} onClick={guardNavigation}>
        Preview
      </Link>
    </Button>
  );
}
