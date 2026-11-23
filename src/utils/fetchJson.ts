/** How long any online print source gets to answer before we give up. */
export const FETCH_TIMEOUT_MS = 8000;

/**
 * Fetches JSON from an online print source, giving up after FETCH_TIMEOUT_MS.
 *
 * Without a limit, a request that hangs (patchy Wi-Fi, a slow server) can keep the
 * kiosk "busy" for minutes, and every button is ignored until it ends.
 * `label` names the source in the message shown on screen, e.g. "Kupu o te Rā".
 */
export async function fetchJson(url: string, label: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`${label} isn't available right now (error ${res.status}). Try another button.`);
    return await res.json(); // still inside the time limit: a body that stalls is cut off too
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`${label} took too long to answer. Try another button, or try again in a minute.`);
    }
    if (err instanceof TypeError) {
      // fetch() itself failed: no internet, or the site couldn't be reached
      throw new Error(`Couldn't reach ${label}. Check the internet connection, or try another button.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
