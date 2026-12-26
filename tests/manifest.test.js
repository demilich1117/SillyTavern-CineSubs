import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
test('entry points, local imports, settings template and scene are present', async () => {
    const files = await readdir(root);
    const manifest = JSON.parse(await read('manifest.json'));
    const pkg = JSON.parse(await read('package.json'));
    assert.equal(pkg.version, manifest.version);
    const needed = [manifest.js, manifest.css, 'settings.html', 'scene.svg'];
    for (const file of files.filter(f => f.endsWith('.js'))) {
        for (const match of (await read(file)).matchAll(/from ['"]\.\/([^'"]+)['"]/g)) needed.push(match[1]);
    }
    for (const file of needed) assert.ok(files.includes(file), 'missing ' + file);
    const entry = await read(manifest.js);
    for (const hook of Object.values(manifest.hooks)) assert.ok(entry.includes('export function ' + hook + '('));
    assert.match(await read(manifest.css), /scene\.svg/);
});
