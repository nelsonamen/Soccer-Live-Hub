import { copyFile, mkdir, readFile } from 'node:fs/promises';

const root = new URL('../custom_components/soccer_live_hub/', import.meta.url);
const version = async url => JSON.parse(await readFile(url, 'utf8')).version;
if (await version(new URL('manifest.json', root)) !== await version(new URL('../package.json', import.meta.url))) {
  throw new Error('Integration and card versions must match');
}
await mkdir(new URL('www/', root), {recursive: true});
await copyFile(new URL('../dist/soccer-live-hub.bundle.js', import.meta.url), new URL('www/soccer-live-hub.bundle.js', root));
