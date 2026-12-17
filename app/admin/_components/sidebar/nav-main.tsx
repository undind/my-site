"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useAdminEditing } from "@/app/admin/_components/blog/editing-context";
import { SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/app/admin/_components/ui/sidebar";
import { routes } from "@/app/admin/constants/routes";

export function NavMain() {
  const currentPath = usePathname();
  const { guardNavigation } = useAdminEditing();
  const { isMobile, setOpenMobile } = useSidebar();

  const capitalize = ([firstLetter, ...restOfWord]: string) => firstLetter.toUpperCase() + restOfWord.join("");

  function handleNavigate(event: { preventDefault: () => void }) {
    let prevented = false;
    guardNavigation({
      preventDefault: () => {
        prevented = true;
        event.preventDefault();
      },
    });
    if (!prevented && isMobile) setOpenMobile(false);
  }

  return (
    <SidebarGroup>
      <SidebarGroupContent className="flex flex-col gap-2">
        <SidebarMenu className="gap-1">
          {routes
            ?.filter((item) => item.sidebar)
            .map((item) => (
              <SidebarMenuItem key={item.key}>
                <SidebarMenuButton asChild tooltip={capitalize(item.key)} isActive={currentPath.includes(item.href)}>
                  <Link href={item.href} onNavigate={handleNavigate}>
                    {item.icon && <item.icon />}
                    <span>{capitalize(item.key)}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
