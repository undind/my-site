export function isValidBlogArchivePage(page: number, totalPages: number): boolean {
  return page >= 1 && page <= Math.max(totalPages, 1);
}
