"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import Image from "next/image";

import { zodResolver } from "@hookform/resolvers/zod";
import { Box, Button, Flex, Select, Text, TextArea, TextField } from "@radix-ui/themes";
import { toast } from "sonner";

import { type Locale } from "@/app/[lang]/locales";
import { type ProjectTagOption, ProjectTagsSelect } from "@/app/admin/_components/projects/project-tags-select";
import { createProjectAction, updateProjectAction } from "@/app/admin/(home)/projects/_actions/action";
import { ProjectStatus } from "@/generated/prisma/enums";
import { shouldClearCoverAlt } from "@/lib/project-content";
import type { ProjectCoverOption } from "@/lib/project-media/types";
import { generateSlug } from "@/lib/utils/slug";
import { type CreateProjectInput, createProjectSchema, emptyContent, getUpdateProjectFormSchema } from "@/lib/validations/admin/project/create";

import { DescriptionEditor } from "./description-editor";

type Props = {
  mode: "create" | "edit";
  projectId?: string;
  initialValues?: CreateProjectInput & { updatedAt: string };
  tags: ProjectTagOption[];
  coverOptions: ProjectCoverOption[];
  slugLocked?: boolean;
};

const defaultValues: CreateProjectInput = {
  content: { en: { ...emptyContent }, ru: { ...emptyContent } },
  slug: "",
  coverImage: "",
  demoUrl: "",
  repositoryUrl: "",
  tags: [],
  status: "DRAFT",
  featuredPosition: null,
  sourceLocale: "en",
};

function ProjectForm({ mode, projectId, initialValues, tags, coverOptions, slugLocked = false }: Props) {
  const [slugEdited, setSlugEdited] = useState(false);
  const [isPending, startTransition] = useTransition();
  const isEdit = mode === "edit";
  const statuses = Object.values(ProjectStatus || {});

  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    setError,
    clearErrors,
    control,
    formState: { errors, dirtyFields },
  } = useForm<CreateProjectInput>({
    resolver: zodResolver(isEdit ? getUpdateProjectFormSchema(initialValues?.slug ?? "") : createProjectSchema),
    defaultValues: initialValues ?? defaultValues,
  });

  const [active, setActive] = useState<Locale>(initialValues?.sourceLocale ?? "en");
  const source = useWatch({ control, name: "sourceLocale" });
  const title = useWatch({ control, name: `content.${source}.title` });

  const coverImage = useWatch({ control, name: "coverImage" });
  const coverAlt = useWatch({ control, name: `content.${source}.coverAlt` });
  const selectedCover = coverOptions.find((option) => option.key === coverImage);

  function handleTitleChange(value: string) {
    if (!isEdit && !slugEdited) {
      setValue("slug", generateSlug(value), { shouldValidate: true, shouldDirty: true });
    }
  }

  function clearCoverAlt() {
    for (const lang of ["en", "ru"] as const) {
      setValue(`content.${lang}.coverAlt`, "", { shouldDirty: true, shouldValidate: true });
    }
  }

  async function onSubmit(values: CreateProjectInput) {
    clearErrors();
    const formData = new FormData();

    for (const [key, value] of Object.entries(values)) {
      if (key === "coverImage" && isEdit && !dirtyFields.coverImage) continue;
      if (key === "content") {
        for (const lang of ["en", "ru"] as const) for (const [field, text] of Object.entries(values.content[lang])) formData.set("content." + lang + "." + field, text);
      } else if (key === "tags" && Array.isArray(value)) {
        value.forEach((id) => formData.append("tags", id));
      } else if (typeof value === "string" || typeof value === "number") {
        formData.set(key, String(value));
      }
    }

    if (isEdit) formData.set("updatedAt", initialValues?.updatedAt ?? "");

    startTransition(async () => {
      const result = isEdit && projectId ? await updateProjectAction(projectId, formData) : await createProjectAction({ success: false }, formData);

      if (result.success) return;
      if (result.errors) {
        if (Object.keys(result.errors).some((k) => k.startsWith("content.en."))) setActive("en");
        else if (Object.keys(result.errors).some((k) => k.startsWith("content.ru."))) setActive("ru");
        for (const [field, messages] of Object.entries(result.errors)) {
          if (messages?.[0]) {
            setError(field as keyof CreateProjectInput, { type: "server", message: messages[0] });
          }
        }
      }
      if (result.message) toast.error(result.message);
    });
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit, (issues) => {
        if (issues.content?.[active]) return;
        if (issues.content?.en) setActive("en");
        else if (issues.content?.ru) setActive("ru");
      })}
      className="space-y-4"
    >
      <Box>
        <label htmlFor="status">
          <Text size="2" weight="medium" as="div" mb="1">
            Status
          </Text>
        </label>
        <Controller
          name="status"
          control={control}
          render={({ field }) => (
            <Select.Root size="2" value={field.value} onValueChange={field.onChange} disabled={isPending}>
              <Select.Trigger variant="surface" id="status" />
              <Select.Content>
                {statuses.map((item) => (
                  <Select.Item key={item} value={item}>
                    {item}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          )}
        />
        {errors.status?.message && (
          <Text size="2" color="red" mt="1">
            {errors.status.message}
          </Text>
        )}
      </Box>

      <Box>
        <label htmlFor="sourceLocale">
          <Text size="2" weight="medium" as="div" mb="1">
            Primary language
          </Text>
        </label>
        <Controller
          name="sourceLocale"
          control={control}
          render={({ field }) => (
            <Select.Root
              size="2"
              value={field.value}
              onValueChange={(value) => {
                field.onChange(value);
                setActive(value as Locale);
                handleTitleChange(getValues(`content.${value as Locale}.title`));
              }}
              disabled={isPending}
            >
              <Select.Trigger variant="surface" id="sourceLocale" />
              <Select.Content>
                <Select.Item value="en">English</Select.Item>
                <Select.Item value="ru">Russian</Select.Item>
              </Select.Content>
            </Select.Root>
          )}
        />
        {errors.sourceLocale?.message && (
          <Text size="2" color="red" mt="1">
            {errors.sourceLocale.message}
          </Text>
        )}
      </Box>

      <Box>
        <Flex gap="2" mb="2" role="group" aria-label="Edit project language">
          {(["en", "ru"] as const).map((lang) => (
            <Button
              type="button"
              key={lang}
              aria-pressed={active === lang}
              variant={active === lang ? "solid" : "soft"}
              color={errors.content?.[lang] ? "red" : undefined}
              onClick={() => setActive(lang)}
            >
              {lang.toUpperCase()}
              {lang === source ? " · Primary" : ""}
              {errors.content?.[lang] ? " · Check fields" : ""}
            </Button>
          ))}
        </Flex>
        <Text size="2" color="gray">
          Complete the primary language. Leave the other language empty to use the primary text in both languages.
        </Text>
        {(["en", "ru"] as const).map((lang) => (
          <div key={lang} hidden={lang !== active} className="space-y-4 pt-4">
            {(["title", "shortDescription", "description", "coverAlt", "seoTitle", "seoDescription"] as const).map((field) => {
              const label = {
                title: "Title",
                shortDescription: "Short description",
                description: "Full description",
                coverAlt: "Cover alt text",
                seoTitle: "SEO title",
                seoDescription: "SEO description",
              }[field];
              const name = `content.${lang}.${field}` as const;
              const error = errors.content?.[lang]?.[field]?.message;
              return (
                <Box key={name}>
                  <Text as="div" size="2" weight="medium" mb="1">
                    <label htmlFor={name}>
                      {label} ({lang.toUpperCase()})
                    </label>
                  </Text>
                  {field === "description" ? (
                    <Controller name={name} control={control} render={({ field: input }) => <DescriptionEditor lang={lang} value={input.value} onChange={input.onChange} invalid={!!error} />} />
                  ) : field === "title" || field === "seoTitle" ? (
                    <TextField.Root
                      lang={lang}
                      id={name}
                      maxLength={field === "title" ? 150 : 70}
                      {...register(name, {
                        onChange: (e) => {
                          if (field === "title" && lang === source) handleTitleChange(e.target.value);
                        },
                      })}
                    />
                  ) : (
                    <TextArea lang={lang} id={name} rows={3} maxLength={field === "seoDescription" ? 170 : 300} {...register(name)} />
                  )}
                  {error && (
                    <Text role="alert" size="2" color="red">
                      {error}
                    </Text>
                  )}
                </Box>
              );
            })}
          </div>
        ))}
      </Box>

      <Box>
        <Flex align="end" gap="2">
          <Box className="flex-1">
            <label htmlFor="slug">
              <Text size="2" weight="medium" as="div" mb="1">
                Slug
              </Text>
            </label>
            <TextField.Root id="slug" readOnly={slugLocked} {...register("slug", { onChange: () => setSlugEdited(true) })} />
          </Box>
          {!slugLocked && (
            <Button
              type="button"
              mt="1"
              variant="surface"
              onClick={() => {
                setSlugEdited(false);
                setValue("slug", generateSlug(title), { shouldValidate: true, shouldDirty: true });
              }}
            >
              Generate
            </Button>
          )}
        </Flex>
        {slugLocked && (
          <Text size="1" color="gray" mt="1">
            The slug is locked after first publication.
          </Text>
        )}
        {errors.slug?.message && (
          <Text size="2" color="red" mt="1">
            {errors.slug.message}
          </Text>
        )}
      </Box>

      <Box>
        <Controller name="tags" control={control} render={({ field }) => <ProjectTagsSelect tags={tags} value={field.value} onChange={field.onChange} disabled={isPending} />} />
        {errors.tags?.message && (
          <Text size="2" color="red" mt="1">
            {errors.tags.message}
          </Text>
        )}
      </Box>

      <Box>
        <label htmlFor="featuredPosition">
          <Text size="2" weight="medium" as="div" mb="1">
            Featured position
          </Text>
        </label>
        <Controller
          name="featuredPosition"
          control={control}
          render={({ field }) => (
            <Select.Root size="2" value={String(field.value ?? "none")} onValueChange={(value) => field.onChange(value === "none" ? null : Number(value))} disabled={isPending}>
              <Select.Trigger variant="surface" id="featuredPosition" />
              <Select.Content>
                <Select.Item value="none">Not featured</Select.Item>
                <Select.Item value="1">1 — first</Select.Item>
                <Select.Item value="2">2 — second</Select.Item>
                <Select.Item value="3">3 — third</Select.Item>
              </Select.Content>
            </Select.Root>
          )}
        />
        <Text size="1" color="gray" mt="1">
          Featured positions apply while the project is published.
        </Text>
        {errors.featuredPosition?.message && (
          <Text size="2" color="red" mt="1">
            {errors.featuredPosition.message}
          </Text>
        )}
      </Box>

      <Box>
        <label htmlFor="coverImage">
          <Text size="2" weight="medium" as="div" mb="1">
            Cover
          </Text>
        </label>
        <Controller
          name="coverImage"
          control={control}
          render={({ field }) => (
            <Select.Root
              size="2"
              value={field.value || "none"}
              onValueChange={(value) => {
                const nextCover = value === "none" ? "" : value;
                if (shouldClearCoverAlt(field.value, nextCover)) clearCoverAlt();
                field.onChange(nextCover);
              }}
              disabled={isPending}
            >
              <Select.Trigger variant="surface" id="coverImage" />
              <Select.Content>
                <Select.Item value="none">No cover</Select.Item>
                {coverOptions.map((option) => (
                  <Select.Item key={option.key} value={option.key}>
                    {option.label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          )}
        />
        {selectedCover ? (
          <Box mt="3" className="max-w-[480px] overflow-hidden rounded-lg border border-(--gray-6)">
            <Image src={selectedCover.src} width={selectedCover.width} height={selectedCover.height} alt={coverAlt || "Cover preview"} className="h-auto w-full" />
          </Box>
        ) : (
          <Text size="2" color="gray" mt="2">
            {coverImage ? "The current unregistered cover is preserved unless you replace or clear it." : "No cover selected."}
          </Text>
        )}
        {coverImage && (
          <Button
            type="button"
            variant="soft"
            color="red"
            mt="2"
            onClick={() => {
              setValue("coverImage", "", { shouldDirty: true, shouldValidate: true });
              clearCoverAlt();
            }}
          >
            Clear cover
          </Button>
        )}
        {errors.coverImage?.message && (
          <Text size="2" color="red" mt="1">
            {errors.coverImage.message}
          </Text>
        )}
      </Box>

      <Box>
        <label htmlFor="demoUrl">
          <Text size="2" weight="medium" as="div" mb="1">
            Demo
          </Text>
        </label>
        <TextField.Root id="demoUrl" {...register("demoUrl")} type="url" />
        {errors.demoUrl?.message && (
          <Text size="2" color="red" mt="1">
            {errors.demoUrl.message}
          </Text>
        )}
      </Box>

      <Box>
        <label htmlFor="repositoryUrl">
          <Text size="2" weight="medium" as="div" mb="1">
            Repository
          </Text>
        </label>
        <TextField.Root id="repositoryUrl" {...register("repositoryUrl")} type="url" />
        {errors.repositoryUrl?.message && (
          <Text size="2" color="red" mt="1">
            {errors.repositoryUrl.message}
          </Text>
        )}
      </Box>

      <Button type="submit" disabled={isPending} loading={isPending}>
        {isEdit ? "Save" : "Create"}
      </Button>
    </form>
  );
}

export default ProjectForm;
