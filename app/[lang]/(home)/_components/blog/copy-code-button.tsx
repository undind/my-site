"use client";

import { useState } from "react";

import { CheckIcon, CopyIcon } from "@radix-ui/react-icons";
import { IconButton } from "@radix-ui/themes";

export function CopyCodeButton({ code, label, copiedLabel }: { code: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <IconButton type="button" size="1" variant="soft" color="gray" aria-label={copied ? copiedLabel : label} title={copied ? copiedLabel : label} onClick={copy} className="absolute top-2 right-2">
      {copied ? <CheckIcon /> : <CopyIcon />}
    </IconButton>
  );
}
