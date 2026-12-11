// Query files (criteria/search/*.pubmed.txt): lines starting with "#" are comments; the rest is the query.

/** Strip comment lines and join the remaining lines into one query string. */
export function parseQueryFile(content: string): string {
  return content
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("#"))
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}
