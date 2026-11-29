import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('dist/renderer', { recursive: true });
for (const f of ['index.html', 'styles.css']) cpSync(`src/renderer/${f}`, `dist/renderer/${f}`);
mkdirSync('dist/renderer/vendor', { recursive: true });
cpSync('node_modules/three/build/three.min.js', 'dist/renderer/vendor/three.min.js');
cpSync('node_modules/three/LICENSE', 'dist/renderer/vendor/three-LICENSE.txt');
