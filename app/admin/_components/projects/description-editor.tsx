"use client";

import { Button, Flex } from "@radix-ui/themes";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

import styles from "@/app/project-description.module.css";

type Props = { value: string; onChange: (value: string) => void; lang: string; invalid: boolean };

export function DescriptionEditor({ value, onChange, lang, invalid }: Props) {
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, link: false })],
    content: value,
    editorProps: {
      attributes: { id: "content." + lang + ".description", lang, role: "textbox", "aria-label": "Full description " + lang.toUpperCase(), "aria-multiline": "true", class: styles.content },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
  });
  const chain = () => editor!.chain().focus();
  const tools = [
    ["Bold", "bold", () => chain().toggleBold().run()],
    ["Italic", "italic", () => chain().toggleItalic().run()],
    ["H2", "heading", () => chain().toggleHeading({ level: 2 }).run()],
    ["H3", "heading", () => chain().toggleHeading({ level: 3 }).run()],
    ["Bullets", "bulletList", () => chain().toggleBulletList().run()],
    ["Numbers", "orderedList", () => chain().toggleOrderedList().run()],
    ["Quote", "blockquote", () => chain().toggleBlockquote().run()],
    ["Code", "code", () => chain().toggleCode().run()],
    ["Undo", "", () => chain().undo().run()],
    ["Redo", "", () => chain().redo().run()],
  ] as const;
  return (
    <div className={styles.editor} data-invalid={invalid}>
      <Flex role="group" aria-label="Text formatting" gap="1" wrap="wrap" p="2" className="border-b border-(--gray-6)">
        {tools.map(([label, mark, run]) => {
          const active = !!mark && editor?.isActive(mark, mark === "heading" ? { level: Number(label[1]) } : {});
          return (
            <Button
              key={label}
              type="button"
              size="1"
              color={active ? "blue" : "gray"}
              variant={active ? "solid" : "soft"}
              aria-pressed={mark ? !!active : undefined}
              disabled={!editor}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run()}
            >
              {label}
            </Button>
          );
        })}
      </Flex>
      <EditorContent editor={editor} />
    </div>
  );
}
