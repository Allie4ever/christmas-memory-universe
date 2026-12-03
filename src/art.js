export function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const colorways = [
  ['#271c3e', '#9b5576', '#f8ad8a', '#24192e'],
  ['#151937', '#594c80', '#e5a7ca', '#1c2036'],
  ['#282139', '#946574', '#f4b98c', '#3f283f'],
  ['#412747', '#ae626d', '#f6c490', '#462941'],
  ['#151932', '#554878', '#dea05f', '#161529'],
  ['#24263f', '#755884', '#f1c8b7', '#3a3249'],
  ['#211b3c', '#8c5778', '#eebbbf', '#2b1c34'],
  ['#29213b', '#9e5d87', '#f4c29a', '#482b47']
];

const paintings = new Map();
export function sampleArt(index) {
  if (paintings.has(index)) return paintings.get(index);
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  const rng = seeded(index + 1238);
  const [top, mid, glow, ground] = colorways[index];
  const sky = ctx.createLinearGradient(0, 0, 0, 640);
  sky.addColorStop(0, top);
  sky.addColorStop(.57, mid);
  sky.addColorStop(.85, glow);
  sky.addColorStop(1, ground);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 800, 640);
  const sunX = 195 + rng() * 420;
  const sunY = 185 + rng() * 105;
  const sun = ctx.createRadialGradient(sunX, sunY, 1, sunX, sunY, 140);
  sun.addColorStop(0, '#ffe6c7c9');
  sun.addColorStop(.22, '#ffd6b48c');
  sun.addColorStop(1, '#f9c7bb00');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 800, 560);
  ctx.fillStyle = '#ffe4c4';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 14 + rng() * 17, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 120; i++) {
    ctx.globalAlpha = rng() * .75;
    const size = .6 + rng() * 1.4;
    ctx.fillRect(rng() * 800, rng() * 390, size, size);
  }
  const layers = ['#725c78', '#52405d', '#3c2e4a', ground, '#2a2035'];
  layers.forEach((color, layer) => {
    ctx.globalAlpha = .76 + layer * .06;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 640);
    for (let point = 0; point <= 50; point++) {
      const x = point * 16;
      const y = 395 + layer * 42 + Math.sin(point * .2 + layer * 2 + index) * (64 - layer * 6)
        + Math.sin(point * .51 + layer) * 20 + rng() * (20 - layer * 2);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(800, 640);
    ctx.fill();
  });
  ctx.globalAlpha = .18;
  ctx.fillStyle = '#ffd9ba';
  for (let i = 0; i < 12000; i++) ctx.fillRect(rng() * 800, rng() * 640, .8, .8);
  ctx.globalAlpha = 1;
  const uri = canvas.toDataURL('image/jpeg', .92);
  paintings.set(index, uri);
  return uri;
}

export function paintOpening(canvas, isVisible) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rng = seeded(543);
  const stars = Array.from({ length: 170 }, () => [rng(), rng(), rng(), rng() * 6.283]);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastPaint = -Infinity;
  function frame(time) {
    requestAnimationFrame(frame);
    if (!isVisible() || time - lastPaint < 40) return;
    lastPaint = time;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);
    for (const [x, y, size, phase] of stars) {
      const drift = reduce ? 0 : time * .0025;
      const alpha = .25 + .22 * Math.sin((reduce ? 0 : time * .00075) + phase);
      ctx.fillStyle = 'rgba(255,212,166,' + alpha + ')';
      ctx.beginPath();
      ctx.arc(x * width, (y * height + size * drift) % height, .35 + size * 1.1, 0, Math.PI * 2);
      ctx.fill();
      if (size > .95) {
        const at = (y * height + size * drift) % height;
        ctx.fillRect(x * width - 4, at, 8, .6);
        ctx.fillRect(x * width, at - 4, .6, 8);
      }
    }
  }
  requestAnimationFrame(frame);
}

export function drawPolaroid(canvas, image, photo, frame) {
  canvas.width = 256;
  canvas.height = 302;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = { cream: '#f3dfbd', rose: '#edbfc8', gold: '#dfbd87' }[frame] || '#f3dfbd';
  ctx.fillRect(0, 0, 256, 302);
  ctx.fillStyle = '#3b2638';
  ctx.fillRect(11, 11, 234, 234);
  if (image?.naturalWidth) {
    const side = Math.min(image.naturalWidth, image.naturalHeight) / photo.cropZoom;
    const x = (image.naturalWidth - side) * photo.cropX / 100;
    const y = (image.naturalHeight - side) * photo.cropY / 100;
    ctx.drawImage(image, x, y, side, side, 11, 11, 234, 234);
  }
  ctx.fillStyle = '#65404b';
  ctx.font = 'italic 17px Georgia';
  ctx.textAlign = 'center';
  ctx.fillText(photo.title || '✧', 128, 278, 226);
}
