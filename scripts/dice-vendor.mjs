// Builds the Dice extension's vendored libraries (app/public/extensions/dice/vendor/): a minimal three.js
// with only what the tray draws with, and cannon-es, each a minified classic script (a sandboxed frame of
// the app's own pages has an opaque origin, where module scripts would need CORS). Run once after
// changing the list below:
//   npm --prefix app i --no-save three@0.187.0 cannon-es@0.20.0 && node scripts/dice-vendor.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(root, 'app');
const out = join(app, 'public/extensions/dice/vendor');
const require = createRequire(join(app, 'package.json'));
const { build } = await import(require.resolve('rolldown'));

const THREE = [
  'WebGLRenderer', 'Scene', 'PerspectiveCamera', 'Mesh', 'Group', 'BufferGeometry', 'Float32BufferAttribute',
  'PlaneGeometry', 'BoxGeometry', 'MeshStandardMaterial', 'ShadowMaterial', 'CanvasTexture', 'HemisphereLight',
  'DirectionalLight', 'AmbientLight', 'Color', 'Vector3', 'Quaternion', 'SRGBColorSpace', 'PCFSoftShadowMap',
  'ACESFilmicToneMapping', 'RepeatWrapping', 'LinearMipmapLinearFilter',
];
const tmp = join(root, 'target/dice-vendor');
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
mkdirSync(out, { recursive: true });

const libs = [
  { name: 'THREE', file: 'three.min.js', pkg: 'three', src: `export { ${THREE.join(', ')} } from '${join(app, 'node_modules/three/build/three.module.js')}';` },
  { name: 'CANNON', file: 'cannon.min.js', pkg: 'cannon-es', src: `export * from '${join(app, 'node_modules/cannon-es/dist/cannon-es.js')}';` },
];
for (const l of libs) {
  const entry = join(tmp, `${l.name}.mjs`);
  writeFileSync(entry, l.src);
  const dir = join(app, 'node_modules', l.pkg);
  const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const lic = readFileSync(join(dir, 'LICENSE'), 'utf8').split('\n').find((s) => /Copyright/.test(s)) || '';
  const res = await build({
    input: entry,
    cwd: app,
    write: false,
    logLevel: 'warn',
    treeshake: true,
    output: { format: 'iife', name: l.name, minify: true },
  });
  const code = res.output[0].code;
  const banner = `/* ${l.pkg} ${pj.version}, ${pj.license} License. ${lic.trim()} See THIRD_PARTY_NOTICES.md. */\n`;
  writeFileSync(join(out, l.file), banner + code);
  console.log(l.file, Math.round((banner.length + code.length) / 1024), 'KB');
}
