import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const manifest = JSON.parse(await readFile(path.join(root, 'src/lib/investment/public-share-previews.json'), 'utf8'));
const output = path.join(root, 'public/images/share-previews');
await mkdir(output, { recursive: true });

// Keep the complete original in the foreground, including signs and logos.
// The subdued background fills the space around portrait photographs.
for (const [id, source] of Object.entries(manifest)) {
  const input = path.join(root, 'public', source);
  for (const width of [640, 1200]) {
    const height = Math.round(width * 10 / 16);
    const background = await sharp(input).rotate().resize(width, height, { fit: 'cover' })
      .blur(Math.round(width / 28)).modulate({ brightness: 0.48, saturation: 0.8 }).toBuffer();
    const foreground = await sharp(input).rotate().resize(width, height, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
    const left = Math.floor((width - foreground.info.width) / 2);
    const top = Math.floor((height - foreground.info.height) / 2);
    await sharp(background).composite([{ input: foreground.data, left, top }])
      .webp({ quality: 86, effort: 5 }).toFile(path.join(output, `${id}-${width}.webp`));
  }
}
