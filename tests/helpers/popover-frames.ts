import type { Page } from "@playwright/test";

export type PopoverFrame = {
  open: boolean;
  /** aria-checked state of every labelled checkbox in the open dialog, keyed by its visible label. */
  checked: Record<string, string | null>;
};

type SamplerStore = {
  __popoverFrames: PopoverFrame[];
  __popoverRaf: number;
};

/**
 * Records every animation frame while an action closes a filter popover, capturing whether the
 * dialog is still mounted and each checkbox's checked state. Tests use it to prove the closing
 * list never renders resynced choices before it disappears (which looked like a flash).
 */
export async function recordPopoverDuring(page: Page, action: () => Promise<void>): Promise<PopoverFrame[]> {
  await page.evaluate(() => {
    const store = window as unknown as SamplerStore;
    store.__popoverFrames = [];
    const tick = () => {
      const dialog = document.querySelector('[role="dialog"]');
      const checked: Record<string, string | null> = {};
      if (dialog) {
        for (const item of dialog.querySelectorAll('[role="checkbox"]')) {
          const label = item.closest("label")?.textContent?.trim() ?? "";
          if (label) checked[label] = item.getAttribute("aria-checked");
        }
      }
      store.__popoverFrames.push({ open: !!dialog, checked });
      store.__popoverRaf = requestAnimationFrame(tick);
    };
    store.__popoverRaf = requestAnimationFrame(tick);
  });
  await action();
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const store = window as unknown as SamplerStore;
    cancelAnimationFrame(store.__popoverRaf);
    return store.__popoverFrames;
  });
}

/** Frames in which the dialog was still mounted with a checkbox in the wrong state. */
export function closingFramesShowingResync(frames: PopoverFrame[], label: string) {
  return frames.filter((frame) => frame.open && frame.checked[label] !== "true");
}
