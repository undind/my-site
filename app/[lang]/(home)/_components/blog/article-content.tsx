import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";

import { CopyCodeButton } from "@/app/[lang]/(home)/_components/blog/copy-code-button";
import { type BlogDocument, type BlogMark, type BlogNode, getBlogHeadings } from "@/lib/blog-content";
import { getBlogAsset } from "@/lib/blog-media";

function textContent(node: BlogNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return (node.content ?? []).map(textContent).join("");
}

function marked(text: ReactNode, marks: BlogMark[] = []): ReactNode {
  return marks.reduce<ReactNode>((content, mark) => {
    if (mark.type === "bold") return <strong>{content}</strong>;
    if (mark.type === "italic") return <em>{content}</em>;
    if (mark.type === "code") return <code>{content}</code>;
    if (mark.type === "link" && mark.attrs?.href) {
      const href = mark.attrs.href;
      const external = !href.startsWith("/");
      return external ? (
        <a href={href} title={mark.attrs.title} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noopener noreferrer" : undefined}>
          {content}
        </a>
      ) : (
        <Link href={href} title={mark.attrs.title}>
          {content}
        </Link>
      );
    }
    return content;
  }, text);
}

export function BlogArticleContent({ body, copyLabel, copiedLabel }: { body: BlogDocument; copyLabel: string; copiedLabel: string }) {
  const headings = getBlogHeadings(body);
  let headingIndex = 0;

  const renderNodes = (nodes: BlogNode[] = []): ReactNode =>
    nodes.map((node, index) => {
      const children = renderNodes(node.content);
      const key = `${node.type}-${index}`;
      switch (node.type) {
        case "text":
          return <span key={key}>{marked(node.text, node.marks)}</span>;
        case "hardBreak":
          return <br key={key} />;
        case "paragraph":
          return <p key={key}>{children}</p>;
        case "heading": {
          const heading = textContent(node).trim() ? headings[headingIndex++] : undefined;
          const level = Number(node.attrs?.level);
          return level === 3 ? (
            <h3 id={heading?.id} key={key}>
              {children}
            </h3>
          ) : (
            <h2 id={heading?.id} key={key}>
              {children}
            </h2>
          );
        }
        case "bulletList":
          return <ul key={key}>{children}</ul>;
        case "orderedList":
          return (
            <ol key={key} start={Number(node.attrs?.start ?? 1)}>
              {children}
            </ol>
          );
        case "listItem":
          return <li key={key}>{children}</li>;
        case "blockquote":
          return <blockquote key={key}>{children}</blockquote>;
        case "horizontalRule":
          return <hr key={key} />;
        case "codeBlock": {
          const code = textContent(node);
          const language = typeof node.attrs?.language === "string" ? node.attrs.language : "";
          return (
            <div className="codeBlock" key={key}>
              <CopyCodeButton code={code} label={copyLabel} copiedLabel={copiedLabel} />
              <pre tabIndex={0} aria-label={language || undefined}>
                <code className={language ? `language-${language}` : undefined}>{code}</code>
              </pre>
            </div>
          );
        }
        case "image": {
          const keyValue = typeof node.attrs?.assetKey === "string" ? node.attrs.assetKey : "";
          const asset = getBlogAsset(keyValue);
          if (!asset) return null;
          return <Image key={key} src={asset.image} alt={String(node.attrs?.alt ?? "")} sizes="(max-width: 768px) 100vw, 68ch" className="articleImage" />;
        }
        default:
          return null;
      }
    });

  return <>{renderNodes(body.document.content)}</>;
}
