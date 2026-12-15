export const ORIGIN = "https://example.com";

export async function withSiteUrl<T>(run: () => Promise<T>): Promise<T> {
  const previous = process.env.SITE_URL;
  process.env.SITE_URL = ORIGIN;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = previous;
  }
}

export async function captureErrors(run: () => Promise<unknown>) {
  const messages: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => messages.push(args);
  try {
    await run();
    return messages;
  } finally {
    console.error = original;
  }
}
