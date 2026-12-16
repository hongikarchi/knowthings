/* role-host.ts: where a script reads the roles from. A page has one set of them, on its root; a page that shows a
   project's values in some places only (the catalogue over an open project) marks an element that has those with
   data-role-host, and the samples' numbers come from there. */

/** The element whose computed style has the roles a sample is drawn with. */
export const roleHost = (): Element =>
  document.querySelector('[data-role-host]') ?? document.documentElement;

/** Calls back whenever the roles may have changed: the theme, a value set on the root, or data-roles, which the page
    that marks a host sets anew when it gave the host others. */
export const watchRoles = (changed: () => void): void =>
  new MutationObserver(changed).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'class', 'data-theme', 'data-roles'],
  });
