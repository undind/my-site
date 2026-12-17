"use client";

import Link from "next/link";

import { Button } from "@radix-ui/themes";

import type { Locale } from "@/app/[lang]/locales";
import { useAdminEditing } from "@/app/admin/_components/blog/editing-context";

/** The single preview entry point: it opens the saved draft of the language being edited. */
export function BlogPreviewLink({ postId, locale }: { postId: string; locale: Locale }) {
  const { guardNavigation } = useAdminEditing();
  return (
    <Button asChild type="button" variant="surface">
      <Link href={`/admin/blog/preview/${postId}?lang=${locale}`} onNavigate={guardNavigation}>
        Preview saved {locale.toUpperCase()}
      </Link>
    </Button>
  );
}
