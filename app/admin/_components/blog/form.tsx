"use client";

import { useEffect, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { zodResolver } from "@hookform/resolvers/zod";
import { Box, Button, CheckboxGroup, Flex, Select, Text, TextArea, TextField } from "@radix-ui/themes";
import { toast } from "sonner";

import { type Locale } from "@/app/[lang]/locales";
import { BlogBodyEditor } from "@/app/admin/_components/blog/body-editor";
import { useAdminEditing } from "@/app/admin/_components/blog/editing-context";
import { archiveBlogAction, type BlogActionResult, createBlogAction, publishBlogAction, saveBlogAction, withdrawBlogAction } from "@/app/admin/(home)/blog/_actions";
import { blogTopics } from "@/lib/blog-content";
import type { BlogAssetOption } from "@/lib/blog-media";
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
  initialValues?: SaveBlogInput;
  initialVersions?: Record<Locale, number>;
  publications?: BlogPublicationState[];
  slugLocked?: boolean;
  archived?: boolean;
  assetOptions: BlogAssetOption[];
};

const defaults: SaveBlogInput = { slug: "", editions: { en: emptyBlogEdition(), ru: emptyBlogEdition() } };

export function BlogForm({ mode, postId, initialValues, initialVersions = { en: 1, ru: 1 }, publications = [], slugLocked = false, archived = false, assetOptions }: Props) {
  const router = useRouter();
  const { activeLocale: active, setActiveLocale: setActive, setIsDirty: setSharedDirty, guardNavigation } = useAdminEditing();
  const [versions, setVersions] = useState(initialVersions);
  const [expectedSlug, setExpectedSlug] = useState(initialValues?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    setError,
    clearErrors,
    reset,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<SaveBlogInput>({
    resolver: zodResolver(saveBlogSchema),
    defaultValues: initialValues ?? defaults,
  });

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

  function showErrors(result: BlogActionResult) {
    if (result.recoveryRequired) {
      if (result.conflictLocale) setActive(result.conflictLocale);
      setConflict(result.message ?? "A newer draft exists.");
    }
    if (result.errors) {
      const locale = Object.keys(result.errors).find((key) => key.startsWith("editions.ru")) ? "ru" : Object.keys(result.errors).some((key) => key.startsWith("editions.en")) ? "en" : null;
      if (locale) setActive(locale);
      for (const [field, messages] of Object.entries(result.errors)) {
        if (messages[0]) setError(field as keyof SaveBlogInput, { type: "server", message: messages[0] });
      }
    }
    if (result.message && !result.recoveryRequired) toast.error(result.message);
  }

  function save(values: SaveBlogInput) {
    clearErrors();
    setConflict(null);
    setPendingAction("save");
    startTransition(async () => {
      const editedLocales = (["en", "ru"] as const).filter((locale) => {
        const fields = dirtyFields.editions?.[locale];
        return !!fields && Object.values(fields).some(Boolean);
      });
      const slugDirty = !!dirtyFields.slug;
      const result = mode === "create" ? await createBlogAction(values) : await saveBlogAction(postId!, values, expectedSlug, versions, editedLocales, slugDirty);
      if (result.success) {
        if (result.versions) setVersions((current) => ({ ...current, ...result.versions }));
        if (slugDirty) setExpectedSlug(values.slug);
        reset(values);
        toast.success(result.message ?? "Draft saved.");
        router.refresh();
      } else showErrors(result);
      setPendingAction(null);
    });
  }

  function publish(locale: Locale) {
    if (!postId) return;
    if (isDirty) {
      toast.error("Save the draft before publishing so the reviewed content is used.");
      return;
    }
    setPendingAction(`publish-${locale}`);
    startTransition(async () => {
      const result = await publishBlogAction(postId, locale, versions[locale], expectedSlug);
      if (result.success) {
        toast.success(result.message);
        router.refresh();
      } else showErrors(result);
      setPendingAction(null);
    });
  }

  function withdraw(locale: Locale) {
    if (!postId || !window.confirm(`Withdraw the ${locale.toUpperCase()} edition? The other language will remain unchanged.`)) return;
    setPendingAction(`withdraw-${locale}`);
    startTransition(async () => {
      const result = await withdrawBlogAction(postId, locale);
      if (result.success) {
        toast.success(result.message);
        router.refresh();
      } else showErrors(result);
      setPendingAction(null);
    });
  }

  function archive() {
    if (!postId || !window.confirm("Archive this article and withdraw both editions? Drafts and publication dates will be preserved.")) return;
    setPendingAction("archive");
    startTransition(async () => {
      const result = await archiveBlogAction(postId);
      if (result.success) {
        toast.success(result.message);
        router.refresh();
      } else showErrors(result);
      setPendingAction(null);
    });
  }

  async function copyRecovery() {
    await navigator.clipboard.writeText(JSON.stringify(getValues(), null, 2));
    toast.success("Current editor text copied. Reload to recover the latest saved versions.");
  }

  return (
    <form
      onSubmit={handleSubmit(save, (issues) => {
        if (issues.editions?.ru) setActive("ru");
        else if (issues.editions?.en) setActive("en");
      })}
    >
      <fieldset disabled={isPending} className="space-y-5">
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

        <Flex gap="2" role="group" aria-label="Edit article language">
          {(["en", "ru"] as const).map((locale) => {
            const publication = publications.find((item) => item.locale === locale);
            const changed = !publication || versions[locale] > publication.sourceDraftVersion;
            return (
              <Button
                type="button"
                key={locale}
                aria-pressed={active === locale}
                variant={active === locale ? "solid" : "soft"}
                color={errors.editions?.[locale] ? "red" : undefined}
                onClick={() => setActive(locale)}
              >
                {locale.toUpperCase()}
                {publication && !publication.withdrawnAt && !archived ? " · Live" : " · Draft"}
                {changed && publication ? " · Unpublished changes" : ""}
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
          <TextField.Root id="slug" readOnly={slugLocked} maxLength={100} {...register("slug", { onChange: () => setSlugEdited(true) })} />
          {slugLocked && (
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

        {(["en", "ru"] as const).map((locale) => {
          const publication = publications.find((item) => item.locale === locale);
          return (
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
                    {errors.editions[locale]?.summary?.message}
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
                    <BlogBodyEditor lang={locale} value={field.value} onChange={field.onChange} invalid={!!errors.editions?.[locale]?.body} disabled={isPending} assetOptions={assetOptions} />
                  )}
                />
                {errors.editions?.[locale]?.body && (
                  <Text role="alert" size="2" color="red">
                    {errors.editions[locale]?.body?.message}
                  </Text>
                )}
              </Box>
              <Box>
                <Text size="2" weight="medium" as="div" mb="1">
                  Topics
                </Text>
                <Text size="1" color="gray" as="p" id={`editions.${locale}.topics.hint`} mb="2">
                  Select up to six topics.
                </Text>
                <Controller
                  name={`editions.${locale}.topics`}
                  control={control}
                  render={({ field }) => (
                    <CheckboxGroup.Root
                      value={field.value}
                      onValueChange={field.onChange}
                      aria-label={`Topics ${locale.toUpperCase()}`}
                      aria-describedby={`editions.${locale}.topics.hint${errors.editions?.[locale]?.topics ? ` editions.${locale}.topics.error` : ""}`}
                      aria-invalid={!!errors.editions?.[locale]?.topics}
                    >
                      {blogTopics.map((topic) => (
                        <CheckboxGroup.Item key={topic} value={topic}>
                          {topic}
                        </CheckboxGroup.Item>
                      ))}
                    </CheckboxGroup.Root>
                  )}
                />
                {errors.editions?.[locale]?.topics && (
                  <Text id={`editions.${locale}.topics.error`} role="alert" size="2" color="red" as="p">
                    {errors.editions[locale]?.topics?.message}
                  </Text>
                )}
              </Box>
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
              <Box>
                <label htmlFor={`editions.${locale}.coverAlt`}>
                  <Text size="2" weight="medium" as="div" mb="1">
                    Cover alt text
                  </Text>
                </label>
                <TextArea id={`editions.${locale}.coverAlt`} rows={2} maxLength={300} {...register(`editions.${locale}.coverAlt`)} />
                {errors.editions?.[locale]?.coverAlt && (
                  <Text role="alert" size="2" color="red">
                    {errors.editions[locale]?.coverAlt?.message}
                  </Text>
                )}
              </Box>
              <Box>
                <label htmlFor={`editions.${locale}.seoTitle`}>
                  <Text size="2" weight="medium" as="div" mb="1">
                    SEO title
                  </Text>
                </label>
                <TextField.Root id={`editions.${locale}.seoTitle`} maxLength={70} {...register(`editions.${locale}.seoTitle`)} />
              </Box>
              <Box>
                <label htmlFor={`editions.${locale}.seoDescription`}>
                  <Text size="2" weight="medium" as="div" mb="1">
                    SEO description
                  </Text>
                </label>
                <TextArea id={`editions.${locale}.seoDescription`} rows={3} maxLength={170} {...register(`editions.${locale}.seoDescription`)} />
              </Box>
              {mode === "edit" && (
                <Flex gap="2" wrap="wrap">
                  <Button type="button" onClick={() => publish(locale)} disabled={isPending || isDirty} loading={pendingAction === `publish-${locale}`}>
                    {publication && !publication.withdrawnAt && !archived ? "Republish" : "Publish"} {locale.toUpperCase()}
                  </Button>
                  {publication && !publication.withdrawnAt && (
                    <Button type="button" variant="soft" color="red" onClick={() => withdraw(locale)} disabled={isPending}>
                      Withdraw {locale.toUpperCase()}
                    </Button>
                  )}
                </Flex>
              )}
            </div>
          );
        })}

        <Flex gap="2" wrap="wrap" pt="3" className="border-t border-(--gray-6)">
          <Button type="submit" disabled={isPending} loading={pendingAction === "save"}>
            {mode === "create" ? "Create draft" : "Save draft"}
          </Button>
          {mode === "edit" && postId && (
            <Button asChild type="button" variant="surface">
              <Link href={`/admin/blog/preview/${postId}?lang=${active}`} onClick={guardNavigation}>
                Preview saved {active.toUpperCase()}
              </Link>
            </Button>
          )}
          {mode === "edit" && (
            <Button type="button" variant="soft" color="red" onClick={archive} disabled={isPending || archived}>
              Archive article
            </Button>
          )}
        </Flex>
      </fieldset>
    </form>
  );
}
