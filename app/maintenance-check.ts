export const APP_STATUS_URL = "/api/health";

/** True only for the app's own answer; IIS maintenance and error pages are HTML. */
export async function isAppResponse(response: Response): Promise<boolean> {
  if (!response.ok || !(response.headers.get("content-type") ?? "").includes("application/json")) return false;
  try { return (await response.json())?.ok === true; } catch { return false; }
}

let checking = false;

/**
 * The dashboard switches pages in the browser without asking the server, so turning on IIS
 * maintenance would go unnoticed until a manual refresh. Call this on navigation: if the app no
 * longer answers itself, reload so IIS can show maintenance.html.
 */
export async function reloadIfUnderMaintenance(): Promise<void> {
  if (checking) return;
  checking = true;
  try {
    let response: Response;
    try {
      response = await fetch(APP_STATUS_URL, { cache: "no-store", headers: { Accept: "application/json" } });
    } catch {
      return; // offline or network glitch: reloading would only show the browser's error page
    }
    if (!(await isAppResponse(response))) window.location.reload();
  } finally {
    checking = false;
  }
}
