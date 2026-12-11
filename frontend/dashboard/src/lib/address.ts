/**
 * An address split after "//", "--" and each dot, so it can wrap at its
 * parts (app, workspace, domain) instead of in the middle of a word.
 */
export function addressParts(url: string): string[] {
  return url.split(/(?<=\/\/|--|\.)/);
}
