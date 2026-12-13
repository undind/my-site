const developmentOrigin = "http://localhost:3000";

export function getSiteOrigin(): string {
  const value = process.env.SITE_URL;

  if (!value) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SITE_URL must be configured with the public HTTP(S) origin in production.");
    }
    return developmentOrigin;
  }

  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error("SITE_URL must be an HTTP(S) origin without credentials, query parameters, or fragments.");
    }
    return url.origin;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("SITE_URL")) throw error;
    throw new Error("SITE_URL must be a valid absolute HTTP(S) URL.");
  }
}

export function getAbsoluteUrl(path: string): string {
  return new URL(path, `${getSiteOrigin()}/`).toString();
}
