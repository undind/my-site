"use client";

import { RichTextEditor } from "@/app/admin/_components/editor/rich-text-editor";

type Props = { value: string; onChange: (value: string) => void; lang: string; invalid: boolean };

export function DescriptionEditor({ value, onChange, lang, invalid }: Props) {
  return (
    <RichTextEditor
      id={`content.${lang}.description`}
      label={`Full description ${lang.toUpperCase()}`}
      lang={lang}
      value={value}
      invalid={invalid}
      onChange={onChange}
      serialize={(editor) => (editor.isEmpty ? "" : editor.getHTML())}
    />
  );
}
