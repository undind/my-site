import { generateSlug } from "@/lib/utils/slug";

export const BLOG_FORMAT_VERSION = 1;
export const BLOG_BODY_LIMIT = 200_000;
export const BLOG_NODE_LIMIT = 2_000;
export const BLOG_DEPTH_LIMIT = 20;

export const blogTopics = ["frontend", "react", "vue", "typescript", "nextjs", "performance", "testing", "architecture"] as const;
export type BlogTopic = (typeof blogTopics)[number];

export type BlogMark = {
  type: "bold" | "italic" | "code" | "link";
  attrs?: { href?: string; title?: string };
};

export type BlogNode = {
  type: string;
  text?: string;
  content?: BlogNode[];
  marks?: BlogMark[];
  attrs?: Record<string, unknown>;
};

export type BlogDocument = {
  formatVersion: number;
  document: {
    type: "doc";
    content: BlogNode[];
  };
};

export type BlogHeading = {
  id: string;
  text: string;
  level: 2 | 3;
};

export const emptyBlogDocument: BlogDocument = {
  formatVersion: BLOG_FORMAT_VERSION,
  document: { type: "doc", content: [] },
};

export function isBlogTopic(value: string): value is BlogTopic {
  return (blogTopics as readonly string[]).includes(value);
}

export function isSafeBlogHref(value: string): boolean {
  if (typeof value !== "string") return false;
  const href = value.trim();
  if (!href || href.length > 2_048 || /[\u0000-\u001f\u007f]/.test(href)) return false;
  if (href.startsWith("/")) return !href.startsWith("//") && !href.startsWith("/\\");

  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function isBlogAssetKey(value: string): boolean {
  return /^bundled\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

type ValidationOptions = {
  isAssetRegistered?: (key: string) => boolean;
};

const blockNodes = new Set(["paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "codeBlock", "horizontalRule", "image"]);
const inlineNodes = new Set(["text", "hardBreak"]);
const containerNodes: Record<string, Set<string>> = {
  doc: new Set(["paragraph", "heading", "bulletList", "orderedList", "blockquote", "codeBlock", "horizontalRule", "image"]),
  blockquote: new Set(["paragraph", "heading", "bulletList", "orderedList", "blockquote", "codeBlock"]),
  listItem: new Set(["paragraph", "bulletList", "orderedList", "blockquote", "codeBlock"]),
  bulletList: new Set(["listItem"]),
  orderedList: new Set(["listItem"]),
  paragraph: inlineNodes,
  heading: inlineNodes,
  codeBlock: new Set(["text"]),
};

export function validateBlogDocument(value: unknown, options: ValidationOptions = {}): string[] {
  const errors: string[] = [];
  let serialized: string;

  try {
    serialized = JSON.stringify(value);
  } catch {
    return ["The article body must be serializable JSON."];
  }

  if (!serialized) return ["The article body is required."];
  if (serialized.length > BLOG_BODY_LIMIT) return [`The article body exceeds ${BLOG_BODY_LIMIT.toLocaleString("en")} characters.`];
  if (!value || typeof value !== "object") return ["The article body must be a versioned document."];

  const candidate = value as Partial<BlogDocument>;
  if (candidate.formatVersion !== BLOG_FORMAT_VERSION) errors.push(`Unsupported article format. Expected version ${BLOG_FORMAT_VERSION}.`);
  if (!candidate.document || candidate.document.type !== "doc" || !Array.isArray(candidate.document.content)) {
    errors.push("The article body must contain a Tiptap doc node.");
    return errors;
  }

  let count = 0;
  const visit = (node: BlogNode, depth: number, parent: string) => {
    count += 1;
    if (count > BLOG_NODE_LIMIT) return;
    if (depth > BLOG_DEPTH_LIMIT) {
      errors.push(`The article exceeds the maximum nesting depth of ${BLOG_DEPTH_LIMIT}.`);
      return;
    }
    if (!node || typeof node !== "object" || typeof node.type !== "string") {
      errors.push("Every article node must have a valid type.");
      return;
    }

    if (node.type !== "doc" && !blockNodes.has(node.type) && !inlineNodes.has(node.type)) {
      errors.push(`Unsupported article node: ${node.type}.`);
      return;
    }
    const allowedChildren = containerNodes[parent];
    if (parent !== "root" && !allowedChildren?.has(node.type)) {
      errors.push(`A ${node.type} node is not allowed inside ${parent}.`);
      return;
    }

    if (node.type === "text") {
      if (typeof node.text !== "string") errors.push("Text nodes must contain a string.");
      if (!Array.isArray(node.marks)) {
        if (node.marks !== undefined) errors.push("Text marks must be an array.");
      } else {
        for (const mark of node.marks) {
          if (!mark || typeof mark !== "object" || !["bold", "italic", "code", "link"].includes(mark.type)) {
            errors.push(`Unsupported text mark: ${String(mark && typeof mark === "object" ? mark.type : "unknown")}.`);
          } else if (mark.type === "link" && (typeof mark.attrs?.href !== "string" || !isSafeBlogHref(mark.attrs.href))) {
            errors.push(`Unsafe or invalid article link: ${typeof mark.attrs?.href === "string" && mark.attrs.href ? mark.attrs.href : "missing URL"}.`);
          }
        }
      }
    } else if (node.text !== undefined) {
      errors.push(`${node.type} nodes cannot contain direct text.`);
    }

    if (node.type === "heading" && ![2, 3].includes(Number(node.attrs?.level))) {
      errors.push("Only H2 and H3 headings are supported.");
    }
    if (node.type === "orderedList") {
      const start = node.attrs?.start === undefined ? 1 : node.attrs?.start;
      if (!Number.isInteger(start) || Number(start) < 1 || Number(start) > 9999) errors.push("Ordered-list starts must be integers from 1 to 9999.");
    }
    if (node.type === "codeBlock") {
      const language = node.attrs?.language ?? "";
      if (typeof language !== "string" || !/^[a-z0-9_+#-]{0,40}$/i.test(language)) errors.push("Code-block languages must be short alphanumeric identifiers.");
    }
    if (node.type === "image") {
      const key = node.attrs?.assetKey;
      const alt = node.attrs?.alt;
      if (typeof key !== "string" || !isBlogAssetKey(key)) errors.push("Article images must reference a valid bundled asset key.");
      else if (options.isAssetRegistered && !options.isAssetRegistered(key)) errors.push(`Unregistered article image: ${key}.`);
      if (typeof alt !== "string" || !alt.trim() || alt.length > 300) errors.push("Meaningful article images need localized alt text of up to 300 characters.");
    }
    if (["horizontalRule", "hardBreak", "image"].includes(node.type) && node.content?.length) {
      errors.push(`${node.type} nodes cannot have children.`);
    }

    const children = node.content ?? [];
    if (!Array.isArray(children)) {
      errors.push(`${node.type} content must be an array.`);
      return;
    }
    children.forEach((child) => visit(child, depth + 1, node.type));
  };

  visit(candidate.document as BlogNode, 0, "root");
  if (count > BLOG_NODE_LIMIT) errors.push(`The article exceeds the maximum of ${BLOG_NODE_LIMIT.toLocaleString("en")} nodes.`);
  return [...new Set(errors)];
}

export function getBlogPlainText(value: BlogDocument): string {
  const parts: string[] = [];
  const visit = (node: BlogNode) => {
    if (node.type === "text" && node.text) parts.push(node.text);
    if (node.type === "hardBreak") parts.push(" ");
    node.content?.forEach(visit);
    if (blockNodes.has(node.type)) parts.push(" ");
  };
  visit(value.document);
  return parts.join("").replace(/\s+/g, " ").trim();
}

export function getBlogWordCount(value: BlogDocument): number {
  return getBlogPlainText(value).match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

export function getBlogReadingTime(value: BlogDocument): number {
  return Math.max(1, Math.ceil(getBlogWordCount(value) / 200));
}

export function hasBlogContent(value: BlogDocument): boolean {
  return getBlogPlainText(value).length >= 20;
}

function nextHeadingId(text: string, used: Set<string>, suffixes: Map<string, number>): string {
  const base = generateSlug(text).slice(0, 80) || "section";
  if (!used.has(base)) {
    used.add(base);
    suffixes.set(base, 1);
    return base;
  }

  let suffix = (suffixes.get(base) ?? 1) + 1;
  while (used.has(`${base}-${suffix}`)) suffix += 1;
  const id = `${base}-${suffix}`;
  used.add(id);
  suffixes.set(base, suffix);
  return id;
}

export function getBlogHeadings(value: BlogDocument): BlogHeading[] {
  const headings: BlogHeading[] = [];
  const used = new Set<string>(["article-contents"]);
  const suffixes = new Map<string, number>();
  const visit = (node: BlogNode) => {
    if (node.type === "heading") {
      const text = getBlogPlainText({ formatVersion: value.formatVersion, document: { type: "doc", content: [node] } });
      if (text) headings.push({ id: nextHeadingId(text, used, suffixes), text, level: Number(node.attrs?.level) as 2 | 3 });
    }
    node.content?.forEach(visit);
  };
  visit(value.document);
  return headings;
}

export function cloneEmptyBlogDocument(): BlogDocument {
  return JSON.parse(JSON.stringify(emptyBlogDocument)) as BlogDocument;
}
