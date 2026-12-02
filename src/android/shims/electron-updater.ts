/** Android updates come as a new APK from GitHub Releases, so the Windows updater does nothing here. */
export const autoUpdater = {
  autoDownload: false,
  on() { return autoUpdater; },
  checkForUpdates: () => Promise.resolve(null),
  downloadUpdate: () => Promise.reject(new Error('On Android, install the new APK from GitHub Releases.')),
  quitAndInstall() {},
};
