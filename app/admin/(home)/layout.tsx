import type { Metadata } from "next";

import { AdminEditingProvider } from "@/app/admin/_components/blog/editing-context";
import { AppHeader } from "@/app/admin/_components/header";
import { AppSidebar } from "@/app/admin/_components/sidebar";
import { SidebarInset, SidebarProvider } from "@/app/admin/_components/ui/sidebar";
import { requireAuth } from "@/lib/auth-server";

import "@/app/admin/style.css";

export const metadata: Metadata = {
  title: "Admin",
  description: "Admin",
};

export default async function AdminAuthRootLayout({ children }: LayoutProps<"/admin">) {
  const session = await requireAuth();

  return (
    <SidebarProvider>
      <AdminEditingProvider authorId={session.user.id}>
        <AppSidebar />

        <SidebarInset>
          <AppHeader />

          <div className="flex flex-1 flex-col gap-4 pt-3">{children}</div>
        </SidebarInset>
      </AdminEditingProvider>
    </SidebarProvider>
  );
}
