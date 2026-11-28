import { svelte } from '@sveltejs/vite-plugin-svelte';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** Whether `dir` is on a network share (a UNC path, or a drive mapped to one, which resolves to
 * its UNC path): file watching fails there (`UNKNOWN: watch`), so the dev server polls. */
function onNetworkShare(dir: string): boolean {
  try {
    return /^(\\\\|\/\/)/.test(realpathSync.native(dir));
  } catch {
    return false;
  }
}
// (`WS_POLL=1` polls anywhere, e.g. a share mounted on Linux or macOS.)
const poll = process.env.WS_POLL === '1' || onNetworkShare(fileURLToPath(new URL('.', import.meta.url)));

/** `gen.json` at the root of the build (`{"gen": <generator version>}`): the room server (roomd) reads it to know which
 * generator a plain build is for (a published site says so in versions.json). */
const genJson = () => ({
  name: 'gen-json',
  generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }) {
    const gen = /GEN_VERSION\s*=\s*(\d+)/.exec(readFileSync(new URL('./src/world/world.ts', import.meta.url), 'utf8'))?.[1];
    if (gen) this.emitFile({ type: 'asset', fileName: 'gen.json', source: `${JSON.stringify({ gen: Number(gen) })}\n` });
  },
});

export default defineConfig({
  // Where the site is served from: `/` locally, `/<repo>/` on GitHub Pages (scripts/publish.mjs).
  base: process.env.WS_BASE ?? '/',
  plugins: [svelte(), genJson()],
  worker: { format: 'es' },
  // Two pages: the map (the DM's at a table) and the players' window.
  build: { target: 'es2022', rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), player: fileURLToPath(new URL('./player.html', import.meta.url)) } } },
  // (The app, and the acceptance world `?bench=city` loads from the generator's test fixtures.)
  server: {
    port: 5173,
    fs: { allow: [fileURLToPath(new URL('.', import.meta.url)), fileURLToPath(new URL('../crates/worldgen/tests/fixtures', import.meta.url))] },
    ...(poll ? { watch: { usePolling: true, interval: 300 } } : {}),
  },
});
