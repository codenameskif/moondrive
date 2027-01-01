// Run in a separate Chromium page. Average each 8x8 tile to discount font rasterization,
// clocks, sensor digits and album metadata. Compare both images at the same scale.
async ([approved, actual, width, height, map]) => {
  async function pixels(src) {
    const image = new Image();
    image.src = src;
    await image.decode();
    if (image.width !== width || image.height !== height) throw Error('Unexpected image dimensions');
    const canvas = document.createElement('canvas');
    canvas.width = width / 8;
    canvas.height = height / 8;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  }
  const [a, b] = await Promise.all([pixels(approved), pixels(actual)]);
  let total = 0, samples = 0;
  for (let i = 0; i < a.length; i += 4) {
    const x = (i / 4 * 8) % width, y = Math.floor(i / 4 * 8 / width) * 8;
    if (map && x >= map[0] && x < map[0]+map[2] && y >= map[1] && y < map[1]+map[3]) continue;
    total += Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2]);
    samples++;
  }
  if (!samples) throw Error('No comparable pixels');
  return {mae: +(total / (samples * 3)).toFixed(3), samples};
}
