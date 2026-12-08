// Links from outside the app (another app, a web page, a link inside an email) pass through here; the
// app's own router.push does not. Create screens (`/new/...`) open empty from outside: their query params
// pre-fill forms (a webhook endpoint, a recipient), and a link someone else wrote must not choose those.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const url = new URL(path, 're://');
    // re://new/webhook parses as host "new"; an absolute path keeps it in the pathname.
    const route = url.protocol === 're:' && url.host ? `/${url.host}${url.pathname}` : url.pathname;
    if (/^\/new(\/|$)/.test(route) && url.search) return route;
    return path;
  } catch {
    return path;
  }
}
