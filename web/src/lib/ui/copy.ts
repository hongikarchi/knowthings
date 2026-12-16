/* copy.ts: copying a text to the clipboard, for every part that has a copy button (copy-link and the share sheet in
   topics/share.ts, file-path in topics/content.ts and its React component). No DOM at import. */

/** Copies a text: the clipboard API where the page may use it, else the old copy command (a page opened from disk).
    Its hidden field goes into the open dialog around `from`, or the last open dialog, since all outside a modal
    dialog is inert. Resolves to true only when something was copied. */
export async function copyText(text: string, from?: Element | null): Promise<boolean> {
  const legacy = () => {
    const last = document.activeElement as HTMLElement | null;
    const area = document.createElement('textarea');
    area.value = text;
    area.readOnly = true;
    area.className = 'ui-vh';
    area.style.position = 'fixed';
    area.style.top = '0';
    const dialogs = document.querySelectorAll?.('dialog[open]');
    (from?.closest('dialog[open]') ?? dialogs?.[dialogs.length - 1] ?? document.body).append(area);
    area.focus({ preventScroll: true });
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.parentNode?.removeChild(area);
    last?.focus({ preventScroll: true });
    return ok;
  };
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* not allowed here: the old command below */
  }
  return legacy();
}
