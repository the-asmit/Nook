/** Anchors on the reference pages, shared with the search index. */

/** A variable's anchor; the binary is part of it, since some variables belong to several. */
export function variableId(binary: string, name: string): string {
  return `${binary}-${name}`.toLowerCase().replace(/_/g, "-");
}

/** A command's anchor: its path, words joined by hyphens. */
export function commandId(path: string): string {
  return path.trim().toLowerCase().replace(/\s+/g, "-");
}
