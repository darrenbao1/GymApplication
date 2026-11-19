import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const directory = resolve("public/icons");
const svg = await readFile(resolve(directory, "gt-icon.svg"), "utf8");
const solid = svg.replace(
  /<circle cx="64" cy="64" r="64" fill="([^"]+)"\/>/,
  '<rect width="128" height="128" fill="$1"/>',
);
for (const [name, size, source] of [
  ["gt-icon-192.png", 192, svg],
  ["gt-icon-512.png", 512, svg],
  ["gt-maskable-512.png", 512, solid],
  ["gt-apple-touch-icon.png", 180, solid],
]) {
  await sharp(Buffer.from(source))
    .resize(size, size)
    .png()
    .toFile(resolve(directory, name));
}
// Keep the older installed manifest URLs functional during the rename.
for (const [oldName, newName] of [
  ["icon.svg", "gt-icon.svg"],
  ["icon-192.png", "gt-icon-192.png"],
  ["icon-512.png", "gt-icon-512.png"],
  ["maskable-512.png", "gt-maskable-512.png"],
  ["apple-touch-icon.png", "gt-apple-touch-icon.png"],
]) {
  await writeFile(
    resolve(directory, oldName),
    await readFile(resolve(directory, newName)),
  );
}
// New URLs let installed browsers detect the blue artwork instead of reusing old icons.
for (const [name, source] of [
  ["gt-blue.svg", "gt-icon.svg"],
  ["gt-blue-192.png", "gt-icon-192.png"],
  ["gt-blue-512.png", "gt-icon-512.png"],
  ["gt-blue-maskable-512.png", "gt-maskable-512.png"],
  ["gt-blue-apple-touch-icon.png", "gt-apple-touch-icon.png"],
]) {
  await writeFile(
    resolve(directory, name),
    await readFile(resolve(directory, source)),
  );
}
