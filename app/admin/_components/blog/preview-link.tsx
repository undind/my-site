"use client";

import Link from "next/link";

import { Button } from "@radix-ui/themes";

import { useAdminEditing } from "@/app/admin/_components/blog/editing-context";

/** The single preview entry point: it opens the saved draft of the language being edited. */
export function BlogPreviewLink({ postId }: { postId: string }) {
  const { activeLocale, guardNavigation } = useAdminEditing();
  return (
    <Button asChild type="button" variant="surface">
      <Link href={`/admin/blog/preview/${postId}?lang=${activeLocale}`} onClick={guardNavigation}>
        Preview saved {activeLocale.toUpperCase()}
      </Link>
    </Button>
  );
}
