import { BackpackIcon, DashboardIcon, Pencil2Icon } from "@radix-ui/react-icons";

export const routes = [
  {
    href: "/admin/dashboard",
    key: "dashboard",
    icon: DashboardIcon,
    sidebar: true,
  },
  {
    href: "/admin/projects",
    key: "projects",
    icon: BackpackIcon,
    sidebar: true,
  },
  {
    href: "/admin/projects/create",
    key: "projects.create",
    sidebar: false,
  },
  {
    href: "/admin/projects/edit/[id]",
    key: "projects.edit",
    sidebar: false,
  },
  {
    href: "/admin/blog",
    key: "blog",
    icon: Pencil2Icon,
    sidebar: true,
  },
  {
    href: "/admin/blog/create",
    key: "blog.create",
    sidebar: false,
  },
  {
    href: "/admin/blog/edit/[id]",
    key: "blog.edit",
    sidebar: false,
  },
  {
    href: "/admin/blog/preview/[id]",
    key: "blog.preview",
    sidebar: false,
  },
  {
    href: "/admin/account",
    key: "account",
    icon: null,
    sidebar: false,
  },
] as const;

export type Routes = typeof routes;
type RouteKey = (typeof routes)[number]["key"];

export function getRouteByKey(key: RouteKey) {
  return routes.find((route) => route.key === key);
}
