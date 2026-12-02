// Node globals that the shared code expects; esbuild adds these to every module in the Android bundle.
export { Buffer } from 'buffer';
export { process } from './shims/process';
