// Names in a Windows address. An address the settings accept must also open originals.
export const validPart = (part: string) => !!part && !/[\x00-\x1f\\/:*?"<>|]|[. ]$/.test(part);
export const validServer = (name: string) => validPart(name) && /^[\p{L}\p{N}_.-]+$/u.test(name);
