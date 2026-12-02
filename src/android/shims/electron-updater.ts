/**
 * Updates on Android: check GitHub Releases for a newer version that has an APK, show the usual
 * update bar, and "Install now" opens the APK download in the phone's browser. Android then asks
 * to install it over the old app (settings and backups are kept).
 */
declare const __APP_VERSION__: string;
type Fn = (...a: any[]) => void;

const LATEST = 'https://api.github.com/repos/kyleness55-crypto/omniquad-hub-/releases/latest';
const listeners = new Map<string, Set<Fn>>();
const emit = (ev: string, ...a: unknown[]) => listeners.get(ev)?.forEach((f) => f(...a));
let apkUrl: string | undefined;

/** True when version a is newer than b (1.2.10 > 1.2.9). */
export function newer(a: string, b: string): boolean {
  const pa = a.replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

export const autoUpdater = {
  autoDownload: false,
  on(ev: string, fn: Fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev)!.add(fn); return autoUpdater; },
  async checkForUpdates() {
    const r = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const rel = (await r.json()) as { tag_name: string; body?: string; assets: Array<{ name: string; browser_download_url: string }> };
    const apk = rel.assets.find((a) => a.name.toLowerCase().endsWith('.apk'));
    const version = rel.tag_name.replace(/^v/, '');
    if (!apk || !newer(version, __APP_VERSION__)) return null;
    apkUrl = apk.browser_download_url;
    emit('update-available', { version, releaseNotes: rel.body });
    return { version };
  },
  async downloadUpdate() {
    if (!apkUrl) throw new Error('No update found.');
    // Leaving the app's own pages hands the link to the phone's browser, which downloads the APK.
    window.location.href = apkUrl;
    const text = document.getElementById('update-text');
    if (text) text.textContent = 'Downloading in your browser. When it finishes, open the APK and tap Install (or Update).';
    const bar = document.getElementById('update-progress');
    if (bar) bar.hidden = true;
  },
  quitAndInstall() {},
};
