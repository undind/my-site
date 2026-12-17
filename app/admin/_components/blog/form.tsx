"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Controller, type FieldErrors, useForm, useWatch } from "react-hook-form";
import { useRouter } from "next/navigation";

import { zodResolver } from "@hookform/resolvers/zod";
import { DotsHorizontalIcon } from "@radix-ui/react-icons";
import { Box, Button, DropdownMenu, Flex, Select, Text, TextArea, TextField } from "@radix-ui/themes";
import { ToggleGroup } from "radix-ui";
import { toast } from "sonner";

import { type Locale } from "@/app/[lang]/locales";
import { BlogBodyEditor } from "@/app/admin/_components/blog/body-editor";
import { useAdminEditing } from "@/app/admin/_components/blog/editing-context";
import { BlogPreviewLink } from "@/app/admin/_components/blog/preview-link";
import { archiveBlogAction, type BlogActionResult, createBlogAction, publishBlogAction, refreshBlogEditorAction, saveBlogAction, withdrawBlogAction } from "@/app/admin/(home)/blog/_actions";
import { blogTopics, getBlogWordCount } from "@/lib/blog-content";
import { type BlogEditionState, blogEditionStatusLabels, getBlogEditionState } from "@/lib/blog-edition";
import type { BlogAssetOption } from "@/lib/blog-media";
import { type BlogRecoveryDirty, diffBlogFields, hasBlogRecoveryDirty, hasDirtyValue, isCreatedArticleRedirect, isNextRedirect, mergeBlogRecovery } from "@/lib/blog-recovery";
import { generateSlug } from "@/lib/utils/slug";
import { emptyBlogEdition, type SaveBlogInput, saveBlogSchema } from "@/lib/validations/admin/blog";

export type BlogPublicationState = {
  locale: string;
  sourceDraftVersion: number;
  withdrawnAt: Date | null;
};

type Props = {
  mode: "create" | "edit";
  postId?: string;
  initialLocale?: Locale;
  initialValues?: SaveBlogInput;
  initialVersions?: Record<Locale, number>;
  publications?: BlogPublicationState[];
  slugLocked?: boolean;
  archived?: boolean;
  assetOptions: BlogAssetOption[];
};

const defaults: SaveBlogInput = { slug: "", editions: { en: emptyBlogEdition(), ru: emptyBlogEdition() } };
const editionLocales = ["en", "ru"] as const;
const topicLimit = 6;

/** Optional blocks live in collapsible sections so the editor keeps the article text in view. */
const optionalSections = ["topics", "cover", "seo"] as const;
type OptionalSection = (typeof optionalSections)[number];
const sectionFields: Record<OptionalSection, readonly string[]> = {
  topics: ["topics"],
  cover: ["coverKey", "coverAlt"],
  seo: ["seoTitle", "seoDescription"],
};

function sectionOf(field: string): OptionalSection | null {
  return optionalSections.find((section) => sectionFields[section].includes(field)) ?? null;
}

/** Dotted error paths, so validation and server errors can both point at the same field. */
function errorPaths(fieldErrors: unknown, prefix = ""): string[] {
  if (!fieldErrors || typeof fieldErrors !== "object") return [];
  const paths: string[] = [];
  for (const [key, value] of Object.entries(fieldErrors)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const isLeaf = !value || typeof value !== "object" || typeof (value as { message?: unknown }).message === "string";
    if (isLeaf) paths.push(path);
    else paths.push(...errorPaths(value, path));
  }
  return paths;
}

function FormSection({ title, summary, open, onOpenChange, children }: { title: string; summary: string; open: boolean; onOpenChange: (open: boolean) => void; children: React.ReactNode }) {
  return (
    <details open={open} onToggle={(event) => onOpenChange(event.currentTarget.open)} className="rounded-md border border-(--gray-6) px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium select-none">
        {title}
        <Text size="1" color="gray" ml="2">
          {summary}
        </Text>
      </summary>
      <Box pt="3">{children}</Box>
    </details>
  );
}

export function BlogForm({ mode, postId, initialLocale = "en", initialValues, initialVersions = { en: 1, ru: 1 }, publications = [], slugLocked = false, archived = false, assetOptions }: Props) {
  const router = useRouter();
  const { setIsDirty: setSharedDirty, readRecovery, writeRecovery, clearRecovery, consumeDiscardLeave } = useAdminEditing();
  // The language belongs to the article being edited, so opening another article starts from the
  // language its own link or fallback picked instead of the previous article's tab.
  const [active, setActive] = useState<Locale>(initialLocale);
  const [versions, setVersions] = useState(initialVersions);
  const [expectedSlug, setExpectedSlug] = useState(initialValues?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [revealTarget, setRevealTarget] = useState<{ locale: Locale; field: string; nonce: number } | null>(null);
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [slugRenameNotice, setSlugRenameNotice] = useState<string | null>(null);
  // Fresh server state fetched while restoring stays active until the route props refresh.
  const [freshServer, setFreshServer] = useState<{
    publications: BlogPublicationState[];
    archived: boolean;
    slugLocked: boolean;
    fromProps: { publications: BlogPublicationState[]; archived: boolean; slugLocked: boolean };
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const recoveryScope = postId ?? "create";
  const recovered = readRecovery(recoveryScope);
  // Until the author restores or discards the recovered text, the editor and its actions wait.
  const awaitingRecovery = !!recovered;
  const propsRefreshed = !!freshServer && (freshServer.fromProps.publications !== publications || freshServer.fromProps.archived !== archived || freshServer.fromProps.slugLocked !== slugLocked);
  const activeServer = freshServer && !propsRefreshed ? freshServer : null;
  const activePublications = activeServer?.publications ?? publications;
  const activeArchived = activeServer?.archived ?? archived;
  const slugIsLocked = activeServer?.slugLocked ?? slugLocked;
  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    setError,
    clearErrors,
    reset,
    formState: { errors, isDirty, dirtyFields, defaultValues },
  } = useForm<SaveBlogInput>({
    resolver: zodResolver(saveBlogSchema),
    defaultValues: initialValues ?? defaults,
  });
  // The saved draft is the form baseline: the server values for an article, empty defaults for a
  // new one, and the just-saved values after a save.
  const savedValues = defaultValues as SaveBlogInput | undefined;

  const editions = useWatch({ control, name: "editions" });
  const words = getBlogWordCount(editions[active].body);

  useEffect(() => {
    setSharedDirty(isDirty);
    return () => setSharedDirty(false);
  }, [isDirty, setSharedDirty]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!isDirty) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const mountedRef = useRef(true);
  const createdRef = useRef(false);
  const latest = useRef({ isDirty, versions, expectedSlug, active, baseline: savedValues ?? initialValues ?? defaults });
  useEffect(() => {
    latest.current = { isDirty, versions, expectedSlug, active, baseline: savedValues ?? initialValues ?? defaults };
  }, [active, expectedSlug, initialValues, isDirty, savedValues, versions]);

  // Browser history cannot be cancelled, so leaving the route stores the edits in the layout's
  // memory until the author restores or discards them. Saves, explicit discards, sign-out and
  // successful creation clear the copy instead.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const snapshot = latest.current;
      // Consumed on every leave so a confirmation that outlived its navigation cannot apply later.
      const discarding = consumeDiscardLeave();
      if (createdRef.current) {
        clearRecovery(recoveryScope);
        return;
      }
      if (!snapshot.isDirty) return;
      if (discarding) {
        clearRecovery(recoveryScope);
        return;
      }
      // Values and their modified fields are taken from the same read: React Hook Form can change
      // nested dirty flags in place, so an earlier effect's list of fields can miss later edits.
      const values = getValues();
      const dirty = diffBlogFields(values, snapshot.baseline);
      if (!hasBlogRecoveryDirty(dirty)) return;
      writeRecovery(recoveryScope, {
        values,
        dirty,
        activeLocale: snapshot.active,
        versions: snapshot.versions,
        expectedSlug: snapshot.expectedSlug,
      });
    };
  }, [clearRecovery, consumeDiscardLeave, getValues, recoveryScope, writeRecovery]);

  // Revealing an error can switch the language tab and open a section, so the focus moves after that render.
  useEffect(() => {
    if (!revealTarget) return;
    const element = document.getElementById(`editions.${revealTarget.locale}.${revealTarget.field}`) ?? document.getElementById(revealTarget.field);
    if (!(element instanceof HTMLElement)) return;
    const focusSelector = "button, input, textarea, select, [contenteditable='true'], [tabindex]:not([tabindex='-1'])";
    const focusable = element.matches(focusSelector) ? element : element.querySelector<HTMLElement>(focusSelector);
    (focusable ?? element).focus();
  }, [revealTarget]);

  function isOpen(locale: Locale, section: OptionalSection) {
    return !!openSections[`${locale}.${section}`];
  }

  function setSection(locale: Locale, section: OptionalSection, open: boolean) {
    setOpenSections((current) => ({ ...current, [`${locale}.${section}`]: open }));
  }

  function reveal(paths: string[], preferred: Locale) {
    const ordered = [...paths].sort((left, right) => Number(!left.startsWith(`editions.${preferred}.`)) - Number(!right.startsWith(`editions.${preferred}.`)) || left.localeCompare(right));
    const first = ordered[0];
    if (!first) return;
    const match = /^editions\.(en|ru)\.([^.[\]]+)/.exec(first);
    const locale = (match?.[1] as Locale | undefined) ?? preferred;
    const field = match?.[2] ?? first;
    const section = sectionOf(field);
    if (locale !== active) setActive(locale);
    if (section) setSection(locale, section, true);
    setRevealTarget((current) => ({ locale, field, nonce: (current?.nonce ?? 0) + 1 }));
  }

  function showErrors(result: BlogActionResult) {
    if (result.recoveryRequired) {
      if (result.conflictLocale) setActive(result.conflictLocale);
      setConflict(result.message ?? "A newer draft exists.");
    }
    if (result.errors) {
      for (const [field, messages] of Object.entries(result.errors)) {
        if (messages[0]) setError(field as keyof SaveBlogInput, { type: "server", message: messages[0] });
      }
      if (!result.recoveryRequired) reveal(Object.keys(result.errors), active);
    }
    if (result.message && !result.recoveryRequired) toast.error(result.message);
  }

  /** A pending recovery offer must be answered before anything is saved or published. */
  function blockedByRecovery() {
    if (!recovered) return false;
    toast.error("Restore or discard the unsaved edits from your previous visit first.");
    return true;
  }

  function save(values: SaveBlogInput) {
    if (blockedByRecovery()) return;
    clearErrors();
    setConflict(null);
    setPendingAction("save");
    startTransition(async () => {
      const editedLocales = editionLocales.filter((locale) => hasDirtyValue(dirtyFields.editions?.[locale]));
      const slugDirty = !!dirtyFields.slug;
      try {
        const result = mode === "create" ? await createBlogAction(values) : await saveBlogAction(postId!, values, expectedSlug, versions, editedLocales, slugDirty);
        if (result?.success) {
          clearRecovery(recoveryScope);
          if (mountedRef.current) {
            setSlugRenameNotice(null);
            if (result.versions) setVersions((current) => ({ ...current, ...result.versions }));
            if (slugDirty) setExpectedSlug(values.slug);
            reset(values);
            toast.success(result.message ?? "Draft saved.");
            router.refresh();
          }
        } else if (result && mountedRef.current) showErrors(result);
      } catch (error) {
        if (mode === "create" && isCreatedArticleRedirect(error)) {
          createdRef.current = true;
          clearRecovery(recoveryScope);
        }
        throw error;
      } finally {
        if (mountedRef.current) setPendingAction(null);
      }
    });
  }

  function publish(locale: Locale) {
    if (!postId) return;
    if (blockedByRecovery()) return;
    if (isDirty) {
      toast.error("Save the draft before publishing so the reviewed content is used.");
      return;
    }
    setPendingAction(`publish-${locale}`);
    startTransition(async () => {
      const result = await publishBlogAction(postId, locale, versions[locale], expectedSlug);
      if (result.success) {
        toast.success(result.message);
        setFreshServer(null);
        router.refresh();
      } else showErrors(result);
      setPendingAction(null);
    });
  }

  function withdraw(locale: Locale) {
    if (!postId || blockedByRecovery()) return;
    if (!window.confirm(`Withdraw the ${locale.toUpperCase()} edition? The other language will remain unchanged.`)) return;
    setPendingAction(`withdraw-${locale}`);
    startTransition(async () => {
      const result = await withdrawBlogAction(postId, locale);
      if (result.success) {
        toast.success(result.message);
        setFreshServer(null);
        router.refresh();
      } else showErrors(result);
      setPendingAction(null);
    });
  }

  function archive() {
    if (!postId || blockedByRecovery()) return;
    if (!window.confirm("Archive this article and withdraw both editions? Drafts and publication dates will be preserved.")) return;
    setPendingAction("archive");
    startTransition(async () => {
      const result = await archiveBlogAction(postId);
      if (result.success) {
        toast.success(result.message);
        setFreshServer(null);
        router.refresh();
      } else showErrors(result);
      setPendingAction(null);
    });
  }

  async function copyRecovery() {
    await navigator.clipboard.writeText(JSON.stringify(getValues(), null, 2));
    toast.success("Current editor text copied. Reload to recover the latest saved versions.");
  }

  /**
   * Puts only locally modified fields back onto the latest server baseline so untouched translations
   * stay current. History can restore stale form props, so an article's fresh authenticated state is
   * fetched before merging; when that fails the copy stays and the offer turns into a retry.
   */
  async function restoreRecovery() {
    if (!recovered || restoring) return;
    const snapshot = recovered;
    setRestoreError(null);
    setRestoring(true);
    try {
      let baseline = {
        values: savedValues ?? initialValues ?? defaults,
        versions,
        expectedSlug,
        slugLocked: slugIsLocked,
      };
      let fresh: Awaited<ReturnType<typeof refreshBlogEditorAction>>["state"];
      if (mode === "edit" && postId) {
        const result = await refreshBlogEditorAction(postId);
        if (!mountedRef.current) return;
        if (!result.success || !result.state) {
          setRestoreError(result.message ?? "Could not refresh the article. Your unsaved edits are still here.");
          return;
        }
        fresh = result.state;
        baseline = {
          values: fresh.values,
          versions: fresh.versions,
          expectedSlug: fresh.values.slug,
          slugLocked: fresh.slugLocked,
        };
      }
      const merged = mergeBlogRecovery(baseline, {
        values: snapshot.values as SaveBlogInput,
        dirty: snapshot.dirty as BlogRecoveryDirty | undefined,
        versions: snapshot.versions,
        expectedSlug: snapshot.expectedSlug,
      });
      if (fresh) {
        // The fresh server values become the form baseline before the recovered fields are applied,
        // so untouched translations stay clean and edited editions keep their original versions.
        setFreshServer({
          publications: fresh.publications,
          archived: fresh.archived,
          slugLocked: fresh.slugLocked,
          fromProps: { publications, archived, slugLocked },
        });
        reset(fresh.values);
      }
      reset(merged.values, { keepDefaultValues: true });
      setVersions(merged.versions);
      setExpectedSlug(merged.expectedSlug);
      setActive(snapshot.activeLocale);
      setSlugEdited(merged.slugDirty);
      setSlugRenameNotice(
        merged.slugRenameSkipped ? `The article was published under «${merged.expectedSlug}» in another tab, so the local slug change was skipped. The other recovered edits were restored.` : null,
      );
      // Tiptap editors keep their own copy of the document, so they remount with the restored text.
      setEditorEpoch((epoch) => epoch + 1);
      const hasRecoveredChanges = hasBlogRecoveryDirty(diffBlogFields(merged.values, baseline.values));
      clearRecovery(recoveryScope);
      toast.success(
        !hasRecoveredChanges
          ? "Recovered edits already match the latest saved draft."
          : merged.slugRenameSkipped
            ? "Unsaved edits restored. The published slug was kept."
            : "Unsaved edits restored. Save the draft to keep them.",
      );
    } catch (error) {
      if (isNextRedirect(error)) throw error;
      if (mountedRef.current) setRestoreError("Could not refresh the article. Your unsaved edits are still here.");
    } finally {
      if (mountedRef.current) setRestoring(false);
    }
  }

  function discardRecovery() {
    clearRecovery(recoveryScope);
    setRestoreError(null);
    setSlugRenameNotice(null);
    toast.success("Recovered edits discarded.");
  }

  function editionState(locale: Locale): BlogEditionState & { localDirty: boolean } {
    const draft = savedValues?.editions[locale];
    const publication = activePublications.find((item) => item.locale === locale);
    return {
      ...getBlogEditionState({ draft: draft ? { ...draft, version: versions[locale] } : undefined, publication, archived: activeArchived }),
      localDirty: hasDirtyValue(dirtyFields.editions?.[locale]),
    };
  }

  const editionStates = Object.fromEntries(editionLocales.map((locale) => [locale, editionState(locale)])) as Record<Locale, BlogEditionState & { localDirty: boolean }>;
  const activeIsLive = editionStates[active].live;
  const saveState = pendingAction === "save" ? "Saving…" : awaitingRecovery ? "Restore or discard unsaved edits" : isDirty ? "Unsaved changes" : "All changes saved";
  const livePublications = activeArchived ? [] : activePublications.filter((item) => !item.withdrawnAt);

  return (
    <form onSubmit={(event) => void handleSubmit(save, (issues: FieldErrors<SaveBlogInput>) => reveal(errorPaths(issues), active))(event)} className="pb-2">
      {recovered && (
        <Box p="4" mb="4" role="status" className="rounded-md border border-(--amber-7) bg-(--amber-a2)">
          <Text size="2" as="p">
            Unsaved edits from your previous visit are still here. Restore or discard them before editing, saving or publishing this draft.
          </Text>
          {restoreError && (
            <Text role="alert" size="2" color="red" as="p" mt="2">
              {restoreError}
            </Text>
          )}
          <Flex gap="2" mt="3" wrap="wrap">
            <Button type="button" onClick={() => void restoreRecovery()} loading={restoring} disabled={restoring}>
              {restoreError ? "Retry restore" : "Restore unsaved edits"}
            </Button>
            <Button type="button" variant="surface" color="gray" onClick={discardRecovery} disabled={restoring}>
              Discard
            </Button>
          </Flex>
        </Box>
      )}

      {slugRenameNotice && (
        <Box p="4" mb="4" role="status" className="rounded-md border border-(--amber-7) bg-(--amber-a2)">
          <Text size="2" as="p">
            {slugRenameNotice}
          </Text>
        </Box>
      )}

      <fieldset disabled={isPending || awaitingRecovery} className="space-y-5">
        {conflict && (
          <Box p="4" className="rounded-md border border-(--red-7) bg-(--red-a2)">
            <Text role="alert" size="2" color="red" as="p">
              {conflict} Your editor text is still here.
            </Text>
            <Flex gap="2" mt="3" wrap="wrap">
              <Button type="button" variant="surface" onClick={copyRecovery}>
                Copy current draft
              </Button>
              <Button type="button" color="red" onClick={() => window.location.reload()}>
                Reload latest
              </Button>
            </Flex>
          </Box>
        )}

        <Flex gap="2" wrap="wrap" role="group" aria-label="Edit article language">
          {editionLocales.map((locale) => {
            const state = editionStates[locale];
            return (
              <Button
                type="button"
                key={locale}
                disabled={isPending || awaitingRecovery}
                aria-pressed={active === locale}
                variant={active === locale ? "solid" : "soft"}
                color={errors.editions?.[locale] ? "red" : undefined}
                onClick={() => setActive(locale)}
              >
                {`${locale.toUpperCase()} · ${blogEditionStatusLabels[state.status]}`}
                {state.changed ? " · Unpublished changes" : ""}
                {state.localDirty ? " · Unsaved edits" : ""}
              </Button>
            );
          })}
        </Flex>

        <Box>
          <label htmlFor="slug">
            <Text size="2" weight="medium" as="div" mb="1">
              Slug
            </Text>
          </label>
          <TextField.Root id="slug" readOnly={slugIsLocked} maxLength={100} {...register("slug", { onChange: () => setSlugEdited(true) })} />
          {slugIsLocked && (
            <Text size="1" color="gray" as="p" mt="1">
              The slug is locked after first publication.
            </Text>
          )}
          {errors.slug && (
            <Text size="2" color="red" role="alert">
              {errors.slug.message}
            </Text>
          )}
        </Box>

        {editionLocales.map((locale) => (
          <div key={locale} hidden={active !== locale} className="space-y-4">
            <Box>
              <label htmlFor={`editions.${locale}.title`}>
                <Text size="2" weight="medium" as="div" mb="1">
                  Title ({locale.toUpperCase()})
                </Text>
              </label>
              <TextField.Root
                id={`editions.${locale}.title`}
                lang={locale}
                maxLength={150}
                {...register(`editions.${locale}.title`, {
                  onChange: (event) => {
                    if (mode === "create" && locale === "en" && !slugEdited) setValue("slug", generateSlug(event.target.value), { shouldDirty: true });
                  },
                })}
              />
              {errors.editions?.[locale]?.title && (
                <Text role="alert" size="2" color="red">
                  {errors.editions[locale]?.title?.message}
                </Text>
              )}
            </Box>
            <Box>
              <label htmlFor={`editions.${locale}.summary`}>
                <Text size="2" weight="medium" as="div" mb="1">
                  Summary ({locale.toUpperCase()})
                </Text>
              </label>
              <TextArea id={`editions.${locale}.summary`} lang={locale} rows={3} maxLength={300} {...register(`editions.${locale}.summary`)} />
              {errors.editions?.[locale]?.summary && (
                <Text role="alert" size="2" color="red">
                  {errors.editions?.[locale]?.summary?.message}
                </Text>
              )}
            </Box>
            <Box>
              <Text size="2" weight="medium" as="div" mb="1">
                Body ({locale.toUpperCase()})
              </Text>
              <Controller
                name={`editions.${locale}.body`}
                control={control}
                render={({ field }) => (
                  <BlogBodyEditor
                    key={editorEpoch}
                    lang={locale}
                    value={field.value}
                    onChange={field.onChange}
                    invalid={!!errors.editions?.[locale]?.body}
                    disabled={isPending || awaitingRecovery}
                    assetOptions={assetOptions}
                  />
                )}
              />
              {errors.editions?.[locale]?.body && (
                <Text role="alert" size="2" color="red">
                  {errors.editions?.[locale]?.body?.message}
                </Text>
              )}
            </Box>

            <FormSection
              title="Topics"
              summary={`${editions[locale].topics.length}/${topicLimit} selected`}
              open={isOpen(locale, "topics")}
              onOpenChange={(open) => setSection(locale, "topics", open)}
            >
              <Text size="1" color="gray" as="p" id={`editions.${locale}.topics.hint`} mb="2">
                Select up to {topicLimit} topics.
              </Text>
              <Controller
                name={`editions.${locale}.topics`}
                control={control}
                render={({ field }) => (
                  <ToggleGroup.Root
                    type="multiple"
                    value={field.value}
                    onValueChange={(values) => field.onChange(values.slice(0, topicLimit))}
                    id={`editions.${locale}.topics`}
                    aria-label={`Topics ${locale.toUpperCase()}`}
                    aria-describedby={`editions.${locale}.topics.hint${errors.editions?.[locale]?.topics ? ` editions.${locale}.topics.error` : ""}`}
                    aria-invalid={!!errors.editions?.[locale]?.topics}
                    className="flex flex-wrap gap-2"
                  >
                    {blogTopics.map((topic) => (
                      <ToggleGroup.Item
                        key={topic}
                        value={topic}
                        className="cursor-pointer rounded-sm border border-(--gray-7) px-2 py-1 text-[12px] text-(--gray-11) hover:border-(--accent-9) data-[state=on]:border-(--accent-9) data-[state=on]:bg-(--accent-a3) data-[state=on]:text-(--gray-12)"
                      >
                        {topic}
                      </ToggleGroup.Item>
                    ))}
                  </ToggleGroup.Root>
                )}
              />
              {errors.editions?.[locale]?.topics && (
                <Text id={`editions.${locale}.topics.error`} role="alert" size="2" color="red" as="p" mt="2">
                  {errors.editions?.[locale]?.topics?.message}
                </Text>
              )}
            </FormSection>

            <FormSection title="Cover" summary={editions[locale].coverKey || "no cover"} open={isOpen(locale, "cover")} onOpenChange={(open) => setSection(locale, "cover", open)}>
              <Flex direction="column" gap="3">
                <Box>
                  <label htmlFor={`editions.${locale}.coverKey`}>
                    <Text size="2" weight="medium" as="div" mb="1">
                      Cover
                    </Text>
                  </label>
                  <Controller
                    name={`editions.${locale}.coverKey`}
                    control={control}
                    render={({ field }) => (
                      <Select.Root
                        value={field.value || "none"}
                        onValueChange={(value) => {
                          field.onChange(value === "none" ? "" : value);
                          if (value === "none") setValue(`editions.${locale}.coverAlt`, "", { shouldDirty: true });
                        }}
                      >
                        <Select.Trigger id={`editions.${locale}.coverKey`} />
                        <Select.Content>
                          <Select.Item value="none">No cover</Select.Item>
                          {assetOptions.map((asset) => (
                            <Select.Item key={asset.key} value={asset.key}>
                              {asset.label} · {asset.width}×{asset.height}
                            </Select.Item>
                          ))}
                        </Select.Content>
                      </Select.Root>
                    )}
                  />
                </Box>
                {editions[locale].coverKey && (
                  <Box>
                    <label htmlFor={`editions.${locale}.coverAlt`}>
                      <Text size="2" weight="medium" as="div" mb="1">
                        Cover alt text
                      </Text>
                    </label>
                    <TextArea id={`editions.${locale}.coverAlt`} rows={2} maxLength={300} {...register(`editions.${locale}.coverAlt`)} />
                    {errors.editions?.[locale]?.coverAlt && (
                      <Text role="alert" size="2" color="red">
                        {errors.editions?.[locale]?.coverAlt?.message}
                      </Text>
                    )}
                  </Box>
                )}
              </Flex>
            </FormSection>

            <FormSection
              title="SEO"
              summary={editions[locale].seoTitle ? `${editions[locale].seoTitle.length}/70 title` : "no overrides"}
              open={isOpen(locale, "seo")}
              onOpenChange={(open) => setSection(locale, "seo", open)}
            >
              <Flex direction="column" gap="3">
                <Box>
                  <label htmlFor={`editions.${locale}.seoTitle`}>
                    <Text size="2" weight="medium" as="div" mb="1">
                      SEO title
                    </Text>
                  </label>
                  <TextField.Root id={`editions.${locale}.seoTitle`} maxLength={70} {...register(`editions.${locale}.seoTitle`)} />
                  {errors.editions?.[locale]?.seoTitle && (
                    <Text role="alert" size="2" color="red">
                      {errors.editions?.[locale]?.seoTitle?.message}
                    </Text>
                  )}
                </Box>
                <Box>
                  <label htmlFor={`editions.${locale}.seoDescription`}>
                    <Text size="2" weight="medium" as="div" mb="1">
                      SEO description
                    </Text>
                  </label>
                  <TextArea id={`editions.${locale}.seoDescription`} rows={3} maxLength={170} {...register(`editions.${locale}.seoDescription`)} />
                  {errors.editions?.[locale]?.seoDescription && (
                    <Text role="alert" size="2" color="red">
                      {errors.editions?.[locale]?.seoDescription?.message}
                    </Text>
                  )}
                </Box>
              </Flex>
            </FormSection>
          </div>
        ))}

        <Flex align="center" gap="2" wrap="wrap" className="sticky bottom-0 z-10 -mx-4 border-t border-(--gray-6)! bg-(--color-background) px-4 py-3 backdrop-blur">
          <Button type="submit" disabled={isPending || awaitingRecovery} loading={pendingAction === "save"}>
            {mode === "create" ? "Create draft" : "Save draft"}
          </Button>
          {mode === "edit" && postId && <BlogPreviewLink postId={postId} locale={active} />}
          {mode === "edit" && (
            <Button
              type="button"
              onClick={() => publish(active)}
              disabled={isPending || isDirty || awaitingRecovery}
              loading={pendingAction === `publish-${active}`}
              title={isDirty ? "Save the draft before publishing." : undefined}
              aria-describedby={isDirty ? "blog-publish-hint" : undefined}
            >
              {activeIsLive ? "Republish" : "Publish"} {active.toUpperCase()}
            </Button>
          )}
          {mode === "edit" && (livePublications.length > 0 || !activeArchived) && (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                <Button type="button" variant="soft" color="gray" disabled={isPending || awaitingRecovery} aria-label="More article actions">
                  <DotsHorizontalIcon />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                {livePublications.map((publication) => (
                  <DropdownMenu.Item key={publication.locale} color="red" onSelect={() => withdraw(publication.locale as Locale)}>
                    Withdraw {publication.locale.toUpperCase()}
                  </DropdownMenu.Item>
                ))}
                <DropdownMenu.Item color="red" disabled={activeArchived} onSelect={archive}>
                  Archive article
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          )}
          <Text size="1" color="gray" ml="auto" aria-live="polite">
            {`${active.toUpperCase()} · ${words} ${words === 1 ? "word" : "words"} · ${saveState}`}
          </Text>
          {mode === "edit" && isDirty && (
            <Text id="blog-publish-hint" size="1" color="gray" className="w-full">
              Save the draft before publishing so the reviewed content is used.
            </Text>
          )}
        </Flex>
      </fieldset>
    </form>
  );
}
