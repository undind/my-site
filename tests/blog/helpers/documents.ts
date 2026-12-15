import { type BlogDocument, cloneEmptyBlogDocument } from "@/lib/blog-content";
import { type BlogEditionInput, emptyBlogEdition } from "@/lib/validations/admin/blog";

export type Node = BlogDocument["document"]["content"][number];

export const doc = (...content: Node[]): BlogDocument => ({
  formatVersion: 1,
  document: { type: "doc", content },
});

export const paragraph = (text: string): Node => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

export const heading = (level: 2 | 3, ...parts: (string | Node)[]): Node => ({
  type: "heading",
  attrs: { level },
  content: parts.map((part) => (typeof part === "string" ? { type: "text", text: part } : part)),
});

export const completeBody = (text = "Enough useful article text to make this edition ready for readers."): BlogDocument => doc(paragraph(text));

export const completeEdition = (title = "A maintainable frontend"): BlogEditionInput => ({
  ...emptyBlogEdition(),
  title,
  summary: "A sufficiently detailed summary of the article.",
  body: completeBody(),
  topics: ["react"],
});

export const emptyDraftBody = (): BlogDocument => cloneEmptyBlogDocument();
