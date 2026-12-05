export type Route = { view: "gallery" } | { view: "experiment"; slug: string };

export function parseRoute(hash: string): Route {
  const slug = decodeURIComponent(hash.replace(/^#\/?/, "")).replace(
    /\/+$/,
    "",
  );
  return slug ? { view: "experiment", slug } : { view: "gallery" };
}

export function experimentHref(slug: string): string {
  return `#/${encodeURIComponent(slug)}`;
}
