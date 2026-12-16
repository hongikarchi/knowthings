export const addresses = (value: string) => value.split(';').map((s) => s.trim());

export function validFolders(value: string, packed = false) {
  return addresses(value).every((path) => {
    const normalized = path.replaceAll('/', '\\');
    const unc = normalized.startsWith('\\\\');
    if (!unc && !/^[a-z]:\\/i.test(normalized)) return false;
    if (packed && (/^c:/i.test(path) || normalized.endsWith('\\'))) return false;
    const parts = normalized
      .slice(unc ? 2 : 3)
      .replace(/\\$/, '')
      .split('\\');
    if (unc && (parts.length < (packed ? 3 : 2) || !/^[\p{L}\p{N}_.-]+$/u.test(parts[0])))
      return false;
    if (packed && parts.some((part) => /^(users|documents and settings)$/i.test(part)))
      return false;
    return parts.every((part) => !!part && !/[\x00-\x1f/:*?"<>|]|[. ]$/.test(part));
  });
}
