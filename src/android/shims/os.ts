export const release = () => (typeof navigator !== 'undefined' ? navigator.userAgent : 'android');
export const platform = () => 'android';
export const homedir = () => '/';
export const tmpdir = () => '/tmp';
export const userInfo = () => ({ username: 'user' });
export const EOL = '\n';
export default { release, platform, homedir, tmpdir, userInfo, EOL };
