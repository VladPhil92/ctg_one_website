import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = path => readFileSync(path);
const gitBlob = bytes => createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
const root = 'public/images/vertice/';
assert.equal(gitBlob(read(root + 'vertice-wordmark.webp')), '024cd9a8aaa34cf1bb813ccb0005383528e78cd9');
assert.equal(gitBlob(read(root + 'vertice-symbol.webp')), 'e4d1814f59201c88e788b54df6f92a07746d6481');
const showcase = read('src/components/sections/HomeProductShowcases.tsx').toString();
assert.match(showcase, /vertice-wordmark\.webp/);
assert.match(showcase, /cartagena-civic-panorama-dark\.svg/);
assert.equal(gitBlob(read(root + 'cartagena-civic-panorama.svg')), '9c03de3c5a1d2bd3dc4704a6cd836957ac4d5bbb');
assert.doesNotMatch(read(root + 'cartagena-civic-panorama-dark.svg').toString(), /#F7FBFF|#E7F2FD|#FFFFFF/);
const intro = read('src/components/sections/TechnologyDevelopmentIntro.tsx').toString();
assert.match(intro, /vertice-symbol\.webp/);
const manifest = JSON.parse(read(root + 'asset-manifest.json'));
assert.equal(manifest.revision, '8c552f9adf55251fed71796b2de74f7feb1dcc59');
console.log('VÉRTICE home brand assets verified');
