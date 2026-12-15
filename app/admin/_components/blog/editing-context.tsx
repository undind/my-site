"use client";

import { createContext, type MouseEvent, type ReactNode, useContext, useMemo, useState } from "react";

import type { Locale } from "@/app/[lang]/locales";

type AdminEditingContextValue = {
  isDirty: boolean;
  setIsDirty: (value: boolean) => void;
  activeLocale: Locale;
  setActiveLocale: (locale: Locale) => void;
  guardNavigation: (event: MouseEvent<HTMLAnchorElement>) => void;
  confirmDiscardChanges: () => boolean;
};

const AdminEditingContext = createContext<AdminEditingContextValue | null>(null);

export function AdminEditingProvider({ children }: { children: ReactNode }) {
  const [isDirty, setIsDirty] = useState(false);
  const [activeLocale, setActiveLocale] = useState<Locale>("en");
  const value = useMemo<AdminEditingContextValue>(() => {
    const confirmDiscardChanges = () => !isDirty || window.confirm("You have unsaved changes. Leave without saving?");
    return {
      isDirty,
      setIsDirty,
      activeLocale,
      setActiveLocale,
      guardNavigation: (event) => {
        if (!confirmDiscardChanges()) event.preventDefault();
      },
      confirmDiscardChanges,
    };
  }, [activeLocale, isDirty]);

  return <AdminEditingContext.Provider value={value}>{children}</AdminEditingContext.Provider>;
}

export function useAdminEditing() {
  const context = useContext(AdminEditingContext);
  if (!context) throw new Error("useAdminEditing must be used within AdminEditingProvider");
  return context;
}
