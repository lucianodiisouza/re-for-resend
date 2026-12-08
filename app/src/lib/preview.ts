// HTML typed in a form, handed to the preview screen. Kept in memory rather than passed as a route
// param: an email's HTML can be far longer than a URL should carry.
let current: { html: string; subject: string } | null = null;

export const setPreview = (html: string, subject: string) => {
  current = { html, subject };
};
export const getPreview = () => current;
