"use client";

import { Node } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

import { RichTextEditor } from "@/app/admin/_components/editor/rich-text-editor";
import type { BlogDocument } from "@/lib/blog-content";
import type { BlogAssetOption } from "@/lib/blog-media";

const BlogImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  addAttributes: () => ({ assetKey: { default: null }, alt: { default: null } }),
  parseHTML: () => [{ tag: "img[data-asset-key]", getAttrs: (element) => ({ assetKey: element.getAttribute("data-asset-key"), alt: element.getAttribute("alt") }) }],
  renderHTML: ({ HTMLAttributes }) => ["img", { "data-asset-key": HTMLAttributes.assetKey, alt: HTMLAttributes.alt }],
});

const extensions = [StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true }, strike: false, underline: false }), BlogImage];

type Props = {
  value: BlogDocument;
  onChange: (value: BlogDocument) => void;
  lang: string;
  invalid: boolean;
  disabled: boolean;
  assetOptions: BlogAssetOption[];
};

export function BlogBodyEditor({ value, onChange, lang, invalid, disabled, assetOptions }: Props) {
  const editorValue = value.document.content.length ? value.document : { ...value.document, content: [{ type: "paragraph" }] };
  return (
    <RichTextEditor
      id={`editions.${lang}.body`}
      label={`Article body ${lang.toUpperCase()}`}
      lang={lang}
      value={editorValue}
      invalid={invalid}
      disabled={disabled}
      assetOptions={assetOptions}
      onChange={(document) => onChange({ formatVersion: value.formatVersion, document: document as BlogDocument["document"] })}
      serialize={(editor) => editor.getJSON()}
      extensions={extensions}
      richLinks
      codeBlocks
    />
  );
}
