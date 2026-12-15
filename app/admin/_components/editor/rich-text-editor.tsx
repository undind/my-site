"use client";

import { useEffect } from "react";

import { Button, Flex } from "@radix-ui/themes";
import type { Content, Editor, Extensions } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

import type { BlogAssetOption } from "@/lib/blog-media";

import styles from "@/app/project-description.module.css";

const defaultExtensions = [StarterKit.configure({ heading: { levels: [2, 3] }, link: false })];

type Props<T> = {
  value: T;
  onChange: (value: T) => void;
  serialize: (editor: Editor) => T;
  lang: string;
  invalid: boolean;
  id: string;
  label: string;
  extensions?: Extensions;
  richLinks?: boolean;
  codeBlocks?: boolean;
  disabled?: boolean;
  assetOptions?: BlogAssetOption[];
};

export function RichTextEditor<T>({
  value,
  onChange,
  serialize,
  lang,
  invalid,
  id,
  label,
  extensions = defaultExtensions,
  richLinks = false,
  codeBlocks = false,
  disabled = false,
  assetOptions = [],
}: Props<T>) {
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions,
    editable: !disabled,
    content: value as Content,
    editorProps: {
      attributes: { id, lang, role: "textbox", "aria-label": label, "aria-multiline": "true", class: styles.content },
    },
    onUpdate: ({ editor: current }) => onChange(serialize(current)),
  });

  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [disabled, editor]);

  const run = (command: (editor: Editor) => void) => {
    if (editor) command(editor);
  };
  const tools = [
    ["Bold", "bold", () => run((current) => current.chain().focus().toggleBold().run())],
    ["Italic", "italic", () => run((current) => current.chain().focus().toggleItalic().run())],
    ["H2", "heading", () => run((current) => current.chain().focus().toggleHeading({ level: 2 }).run())],
    ["H3", "heading", () => run((current) => current.chain().focus().toggleHeading({ level: 3 }).run())],
    ["Bullets", "bulletList", () => run((current) => current.chain().focus().toggleBulletList().run())],
    ["Numbers", "orderedList", () => run((current) => current.chain().focus().toggleOrderedList().run())],
    ["Quote", "blockquote", () => run((current) => current.chain().focus().toggleBlockquote().run())],
    ["Code", "code", () => run((current) => current.chain().focus().toggleCode().run())],
    ...(codeBlocks ? [["Code block", "codeBlock", () => run((current) => current.chain().focus().toggleCodeBlock().run())] as const] : []),
    ...(richLinks
      ? [
          [
            "Link",
            "link",
            () =>
              run((current) => {
                if (current.isActive("link")) {
                  current.chain().focus().extendMarkRange("link").unsetLink().run();
                  return;
                }
                const href = window.prompt("Link URL");
                if (href) current.chain().focus().extendMarkRange("link").setLink({ href }).run();
              }),
          ] as const,
        ]
      : []),
    ["Undo", "", () => run((current) => current.chain().focus().undo().run())],
    ["Redo", "", () => run((current) => current.chain().focus().redo().run())],
  ] as const;

  return (
    <div className={styles.editor} data-invalid={invalid}>
      <Flex role="group" aria-label="Text formatting" gap="1" wrap="wrap" p="2" className="border-b border-(--gray-6)">
        {tools.map(([toolLabel, mark, command]) => {
          const active = !!mark && editor?.isActive(mark, mark === "heading" ? { level: Number(toolLabel[1]) } : {});
          return (
            <Button
              key={toolLabel}
              type="button"
              size="1"
              color={active ? "blue" : "gray"}
              variant={active ? "solid" : "soft"}
              aria-pressed={mark ? !!active : undefined}
              disabled={!editor || disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={command}
            >
              {toolLabel}
            </Button>
          );
        })}
        {!!assetOptions.length && (
          <Button
            type="button"
            size="1"
            color="gray"
            variant="soft"
            disabled={!editor || disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const key = window.prompt(`Image key:\n${assetOptions.map((asset) => `${asset.key} — ${asset.label}`).join("\n")}`, assetOptions[0].key);
              const asset = assetOptions.find((option) => option.key === key);
              if (!asset) return;
              const alt = window.prompt(`Localized image alt text (${lang.toUpperCase()})`);
              if (alt?.trim())
                editor
                  ?.chain()
                  .focus()
                  .insertContent({ type: "image", attrs: { assetKey: asset.key, alt: alt.trim() } })
                  .run();
            }}
          >
            Image
          </Button>
        )}
      </Flex>
      <EditorContent editor={editor} />
    </div>
  );
}
