/** Where to go after signing in: same-site paths only (browsers treat `//host` and `/\host` as another site). */
export const safeNext = (n: FormDataEntryValue | null | undefined): string => {
  const s = String(n ?? '');
  return /^\/(?![/\\])[^\s\\]*$/.test(s) ? s : '/runs';
};
