"use client";

import { useRouter } from "next/navigation";

import { ExitIcon } from "@radix-ui/react-icons";
import { DropdownMenu } from "@radix-ui/themes";

import { useAdminEditing } from "@/app/admin/_components/blog/editing-context";
import { authClient } from "@/lib/auth-client";

export function LogoutButton() {
  const router = useRouter();
  const { confirmDiscardChanges } = useAdminEditing();

  async function logout() {
    if (!confirmDiscardChanges()) return;
    await authClient.signOut();

    router.replace("/admin");
    router.refresh();
  }

  return (
    <DropdownMenu.Item onClick={logout}>
      <ExitIcon />
      Log out
    </DropdownMenu.Item>
  );
}
