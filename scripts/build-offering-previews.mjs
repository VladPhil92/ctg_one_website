import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const source = path.resolve('public/images/offerings');
const output = path.resolve('public/images/gallery-preview-v1');
await mkdir(output, { recursive: true });
const files = (await readdir(source)).filter(file => /\.(png|webp|jpe?g)$/i.test(file));
const names = new Set();
for (const file of files) {
  const stem = path.parse(file).name;
  if (names.has(stem)) throw new Error(`Duplicate gallery image name: ${stem}`);
  names.add(stem);
  for (const width of [640, 960]) {
    await sharp(path.join(source, file)).rotate().resize({ width })
      .webp({ quality: 78 }).toFile(path.join(output, `${stem}-${width}.webp`));
  }
}
if (!files.length) throw new Error('No offering images found');
console.log(`Prepared responsive previews for ${files.length} offering images.`);
