"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import type { Locale } from "@/app/[lang]/locales";

/**
 * Unsaved editor text kept in memory when the author leaves through browser history, where the
 * navigation cannot be cancelled. It never leaves this browser tab and is not written to storage.
 */
export type AdminEditorRecovery = {
  values: unknown;
  dirty?: unknown;
  activeLocale: Locale;
  versions?: Record<Locale, number>;
  expectedSlug?: string;
};

type AdminEditingContextValue = {
  isDirty: boolean;
  setIsDirty: (value: boolean) => void;
  /** Goes on `Link` `onNavigate`, which only runs for same-tab client-side navigation. */
  guardNavigation: (event: { preventDefault: () => void }) => void;
  confirmDiscardChanges: () => boolean;
  /** True once after the author confirmed leaving without saving: the editor must not keep a recovery copy. */
  consumeDiscardLeave: () => boolean;
  readRecovery: (scope: string) => AdminEditorRecovery | undefined;
  writeRecovery: (scope: string, snapshot: AdminEditorRecovery) => void;
  clearRecovery: (scope: string) => void;
};

const AdminEditingContext = createContext<AdminEditingContextValue | null>(null);

export function AdminEditingProvider({ authorId, children }: { authorId: string; children: ReactNode }) {
  const [isDirty, setIsDirtyState] = useState(false);
  // Lives above the route, so it survives client-side navigation inside the admin. Recovery copies
  // are kept in memory only, scoped to the author and the article (or to a new article), and are
  // dropped on sign-out together with this provider.
  const [recovery, setRecovery] = useState<Record<string, AdminEditorRecovery>>({});
  const discardLeave = useRef(false);
  const setIsDirty = useCallback((value: boolean) => {
    // A fresh unsaved edit makes an earlier leave confirmation stale.
    if (value) discardLeave.current = false;
    setIsDirtyState(value);
  }, []);
  const scopeKey = useCallback((scope: string) => `${authorId}:${scope}`, [authorId]);
  const hasRecovery = Object.keys(recovery).some((key) => key.startsWith(`${authorId}:`));
  const readRecovery = useCallback((scope: string) => recovery[scopeKey(scope)], [recovery, scopeKey]);
  const writeRecovery = useCallback(
    (scope: string, snapshot: AdminEditorRecovery) => {
      setRecovery((current) => ({ ...current, [scopeKey(scope)]: snapshot }));
    },
    [scopeKey],
  );
  const clearRecovery = useCallback(
    (scope: string) => {
      setRecovery((current) => {
        const key = scopeKey(scope);
        if (!(key in current)) return current;
        const next = { ...current };
        delete next[key];
        return next;
      });
    },
    [scopeKey],
  );
  const consumeDiscardLeave = useCallback(() => {
    const requested = discardLeave.current;
    discardLeave.current = false;
    return requested;
  }, []);
  useEffect(() => {
    if (!hasRecovery) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasRecovery]);

  const value = useMemo<AdminEditingContextValue>(() => {
    const confirmLeave = (atRisk: boolean) => {
      if (!atRisk) {
        // Nothing is at risk, and any earlier confirmation no longer applies.
        discardLeave.current = false;
        return true;
      }
      if (!window.confirm("You have unsaved changes. Leave without saving?")) return false;
      discardLeave.current = true;
      return true;
    };
    return {
      isDirty,
      setIsDirty,
      guardNavigation: (event) => {
        if (!confirmLeave(isDirty)) event.preventDefault();
      },
      // Sign-out unmounts the layout and drops any in-memory recovery copies as well as active edits.
      confirmDiscardChanges: () => confirmLeave(isDirty || hasRecovery),
      consumeDiscardLeave,
      readRecovery,
      writeRecovery,
      clearRecovery,
    };
  }, [clearRecovery, consumeDiscardLeave, hasRecovery, isDirty, readRecovery, setIsDirty, writeRecovery]);

  return <AdminEditingContext.Provider value={value}>{children}</AdminEditingContext.Provider>;
}

export function useAdminEditing() {
  const context = useContext(AdminEditingContext);
  if (!context) throw new Error("useAdminEditing must be used within AdminEditingProvider");
  return context;
}
