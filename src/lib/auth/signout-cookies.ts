export function isProjectAuthCookie(name: string, projectRef: string): boolean {
  const base = `sb-${projectRef}-auth-token`;
  if (name === base || name === base + '-code-verifier') return true;
  const suffix = name.startsWith(base + '.') ? name.slice(base.length + 1)
    : name.startsWith(base + '-code-verifier.') ? name.slice(base.length + '-code-verifier.'.length)
    : '';
  return /^\d+$/.test(suffix);
}
