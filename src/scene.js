import { drawPolaroid, seeded } from './art.js';

const TAU = Math.PI * 2;
const mix = (from, to, by) => from + (to - from) * by;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const palette = ['#f9dca2', '#eccbf1', '#f1aa80', '#fff2d3', '#c894ed', '#e67cb0', '#b98770'];
const particleMax = 14600;

function spiral(y, angle, radius = 1) {
  const slope = 2.64 * Math.pow(1 - y, .91);
  return [Math.cos(angle) * slope * radius, y * 6.12 - 3.13, Math.sin(angle) * slope * radius];
}

function generateParticles() {
  const rng = seeded(43250);
  return Array.from({ length: particleMax }, (_, index) => {
    const variant = rng();
    let y = Math.pow(rng(), 1.31);
    let angle = rng() * TAU;
    let radius = (.22 + .82 * Math.pow(rng(), .29)) * (.82 + .18 * (1 - (y * 9) % 1));
    let size = .052 + Math.pow(rng(), 4) * .12;
    let color = Math.floor(rng() * palette.length);
    let tree = spiral(y, angle, radius);
    if (index % 6 === 0) {
      angle = y * TAU * 4.7 + .22 * (rng() - .5);
      tree = spiral(y, angle, 1.05 + rng() * .1);
      color = index % 3 === 0 ? 0 : 3;
      size *= 1.22;
    }
    if (variant < .11 && index % 6 !== 0) {
      y = rng() * .27;
      angle = rng() * TAU;
      radius = .5 + rng() * 3.5;
      tree = [Math.cos(angle) * radius, -3.28 + y, Math.sin(angle) * radius];
    }
    const galaxyRadius = 2 + Math.pow(rng(), .68) * 5.5;
    const orbital = angle + galaxyRadius * .62;
    const galaxy = [Math.cos(orbital) * galaxyRadius, (rng() - .5) * 7.7, Math.sin(orbital) * galaxyRadius * .73];
    return { tree, galaxy, size, color, phase: rng() * TAU };
  });
}

function generateDecorations() {
  const rng = seeded(2299);
  const ornaments = Array.from({ length: 86 }, (_, index) => {
    const y = .04 + rng() * .79;
    const angle = index * 2.399963;
    const tree = spiral(y, angle, .91 + rng() * .18);
    const galaxy = [Math.cos(angle) * (3 + rng() * 4.3), (rng() - .5) * 6.5, Math.sin(angle) * (3 + rng() * 3)];
    const kind = index % 9 === 0 ? 'star' : index % 11 === 0 ? 'bow' : 'orb';
    return { tree, galaxy, kind, size: .065 + rng() * .13, color: index % palette.length, tilt: rng() * TAU };
  });
  for (let index = 0; index < 14; index++) {
    const angle = index * 2.399963;
    const radius = 1.55 + rng() * 1.5;
    const tree = [Math.cos(angle) * radius, -3.17 + rng() * .06, Math.sin(angle) * radius];
    const galaxy = [Math.cos(angle) * (4 + rng() * 2), (rng() - .5) * 6, Math.sin(angle) * 4];
    ornaments.push({ tree, galaxy, kind: 'gift', size: .14 + rng() * .16, color: index % palette.length, tilt: angle });
  }
  return [{ tree: [0, 3.32, 0], galaxy: [0, 3.65, 0], kind: 'topper', size: .42, tilt: 0, color: 3 }, ...ornaments];
}

function cardPosition(index, count) {
  const y = .08 + (index + .45) / count * .69;
  const angle = index * 2.399963 + Math.PI * .44;
  const tree = spiral(y, angle, 1.06);
  // Distribute photos over a shell so rotating reveals a new row of memories.
  const fraction = 2 * (index + .5) / count - 1;
  const radius = 4.85 * Math.sqrt(1 - fraction * fraction);
  const galaxy = [Math.cos(angle) * radius, fraction * 3.7, Math.sin(angle) * radius * .68];
  return { tree, galaxy, size: count > 45 ? .43 : count > 20 ? .55 : .83, tilt: .27 * Math.sin(index * 3.12) };
}

function pointAt(item, blend, time, drift) {
  const phase = item.phase ?? item.tilt;
  return [
    mix(item.tree[0], item.galaxy[0], blend) + Math.sin(time * .52 + phase) * drift,
    mix(item.tree[1], item.galaxy[1], blend) + Math.cos(time * .68 + phase) * drift,
    mix(item.tree[2], item.galaxy[2], blend)
  ];
}

function starShape(ctx, radius, points = 5) {
  ctx.beginPath();
  for (let index = 0; index < points * 2; index++) {
    const angle = index * Math.PI / points - Math.PI / 2;
    const r = index % 2 ? radius * .44 : radius;
    ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
  }
  ctx.closePath();
}

function glowSprite(color, cross = false) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, '#fffaf0');
  glow.addColorStop(.12, color + 'ee');
  glow.addColorStop(.29, color + '77');
  glow.addColorStop(.57, color + '28');
  glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  if (cross) {
    ctx.translate(32, 32);
    starShape(ctx, 27, 4);
    ctx.globalAlpha = .72;
    ctx.fillStyle = color;
    ctx.fill();
  }
  return canvas;
}

function sceneDimensions(width, height, spread) {
  const mobile = width <= 720;
  return {
    centerX: width * (mobile ? .5 : mix(.691, .69, spread)),
    centerY: height * (mobile ? .399 : .513),
    magnification: Math.min(height * (mobile ? .527 : .82) / 7.45, width * (mobile ? .15 : .084))
  };
}

function canvasRenderer(stage, particles, ornaments) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.setAttribute('aria-hidden', 'true');
  stage.replaceChildren(canvas);
  const sprites = palette.map(color => glowSprite(color));
  const starlight = glowSprite('#ffcf82', true);
  let themeSprites = [];
  let colorKey = '';
  let projections = [];
  const dust = Array.from({ length: 300 }, (_, index) => {
    const rng = seeded(index * 67 + 4);
    return [rng(), rng(), rng(), rng() * TAU];
  });
  function draw(state, cards, settings) {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio, 1.65);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const { centerX, centerY, magnification } = sceneDimensions(width, height, state.blend);
    const cameraDistance = 19 / state.zoom;
    const cosine = Math.cos(state.turn), sine = Math.sin(state.turn);
    const tiltCos = Math.cos(state.tilt), tiltSin = Math.sin(state.tilt);
    const project = ([x, y, z]) => {
      const rotatedX = x * cosine + z * sine;
      const rotatedZ = z * cosine - x * sine;
      const pitchY = y * tiltCos - rotatedZ * tiltSin;
      const pitchZ = rotatedZ * tiltCos + y * tiltSin;
      const scale = magnification * 19 / Math.max(cameraDistance - pitchZ, 4);
      return [centerX + rotatedX * scale, centerY - pitchY * scale, scale, pitchZ];
    };
    for (const [x, y, size, phase] of dust) {
      const at = (y * height + (settings.snow ? state.time * (8 + size * 10) : 0)) % height;
      const drift = settings.snow ? Math.sin(state.time * .6 + phase) * 17 : 0;
      const alpha = .14 + .14 * Math.sin(state.time * 1.2 + phase);
      ctx.fillStyle = 'rgba(251,220,196,' + alpha + ')';
      ctx.fillRect(x * width + drift, at, .5 + size * 1.5, .6 + size * 1.5);
    }
    const key = settings.treeColor + settings.particleColor;
    if (key !== colorKey) {
      colorKey = key;
      themeSprites = [glowSprite(settings.treeColor), glowSprite(settings.particleColor)];
    }
    const [groundX, groundY] = project([0, -3.23, 0]);
    ctx.save();
    ctx.translate(groundX, groundY);
    ctx.scale(1, .27);
    ctx.globalAlpha = (.27 + .1 * (1 - state.blend)) * (1 - state.blend);
    ctx.drawImage(starlight, -magnification * 4.2, -magnification * 4.2, magnification * 8.4, magnification * 8.4);
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    const limit = Math.min(particles.length, Math.floor((width <= 720 ? 3800 : 6500) * settings.density * state.quality));
    for (let index = 0; index < limit; index++) {
      const particle = particles[index];
      const [x, y, scale, depth] = project(pointAt(particle, state.blend, state.time, .035));
      const size = Math.max(2, particle.size * scale * (index % 13 === 0 ? 2.7 : 1.1));
      if (x < -24 || x > width + 24 || y < -24 || y > height + 24) continue;
      ctx.globalAlpha = clamp((.31 + .24 * Math.sin(state.time * (1.2 + index % 4) + particle.phase) + .045 * depth), .10, .93);
      const sprite = index % 29 === 0 ? starlight : themeSprites[particle.color] || sprites[particle.color];
      ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
    }
    ctx.globalCompositeOperation = 'source-over';
    projections = [];
    const objects = [
      ...ornaments.map(item => ({ item })),
      ...cards.map(card => ({ card, item: card.location }))
    ].map(object => ({ ...object, position: project(pointAt(object.item, state.blend, state.time, .05 + .11 * state.blend)) }));
    objects.sort((a, b) => a.position[3] - b.position[3]);
    for (const { item, card, position: [x, y, scale, depth] } of objects) {
      const size = item.size * scale;
      if (x < -size || x > width + size || y < -size || y > height + size) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(item.tilt * (card ? 1 : .4));
      ctx.globalAlpha = .8 + clamp(depth * .035, -.24, .2);
      if (card) {
        const w = size * (1 + .32 * state.blend);
        const h = w * 302 / 256;
        ctx.shadowColor = '#150816';
        ctx.shadowBlur = 8;
        ctx.drawImage(card.canvas, -w / 2, -h / 2, w, h);
        projections.push({ index: card.index, x, y, w, h, angle: item.tilt });
      } else if (item.kind === 'orb') {
        const color = palette[item.color];
        const fill = ctx.createRadialGradient(-size * .35, -size * .48, size * .03, 0, 0, size);
        fill.addColorStop(0, '#fff2d7');
        fill.addColorStop(.24, color);
        fill.addColorStop(.72, color + '70');
        fill.addColorStop(1, '#503343');
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, TAU);
        ctx.fill();
      } else if (item.kind === 'gift') {
        ctx.fillStyle = palette[item.color] + 'a0';
        ctx.fillRect(-size, -size, size * 2, size * 1.65);
        ctx.fillStyle = '#f5d9a1';
        ctx.fillRect(-size * .13, -size, size * .26, size * 1.65);
        ctx.fillRect(-size, -size * .62, size * 2, size * .21);
      } else if (item.kind === 'bow') {
        ctx.fillStyle = '#f1bd9b';
        ctx.beginPath();
        ctx.ellipse(-size * .65, 0, size * .79, size * .32, .34, 0, TAU);
        ctx.ellipse(size * .65, 0, size * .79, size * .32, -.34, 0, TAU);
        ctx.fill();
      } else {
        const large = item.kind === 'topper';
        if (large) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(starlight, -size * 3.1, -size * 3.1, size * 6.2, size * 6.2);
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.fillStyle = large ? '#ffdf9f' : palette[item.color];
        starShape(ctx, size);
        ctx.fill();
        if (large) {
          ctx.fillStyle = '#fff5db';
          starShape(ctx, size * .78);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  return {
    draw,
    get projections() { return projections; },
    dispose() { canvas.remove(); }
  };
}

function threeRenderer(T, stage, particles, ornaments) {
  const scene = new T.Scene();
  const world = new T.Group();
  scene.add(world);
  const camera = new T.PerspectiveCamera(40, 1, .1, 85);
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  scene.add(new T.HemisphereLight(0xffe6ca, 0x6f4686, 2.6));
  const light = new T.PointLight(0xffbd9c, 88, 28);
  light.position.set(-3, 4, 5);
  scene.add(light);

  const particleGeometry = new T.BufferGeometry();
  particleGeometry.setAttribute('position', new T.Float32BufferAttribute(particles.flatMap(p => p.tree), 3));
  particleGeometry.setAttribute('aGalaxy', new T.Float32BufferAttribute(particles.flatMap(p => p.galaxy), 3));
  particleGeometry.setAttribute('aSize', new T.Float32BufferAttribute(particles.map(p => p.size), 1));
  particleGeometry.setAttribute('aPhase', new T.Float32BufferAttribute(particles.map(p => p.phase), 1));
  particleGeometry.setAttribute('aType', new T.Float32BufferAttribute(particles.map(p => p.color), 1));
  particleGeometry.setAttribute('aColor', new T.Float32BufferAttribute(particles.flatMap(p => new T.Color(palette[p.color]).toArray()), 3));
  const material = new T.ShaderMaterial({
    uniforms: { blend: { value: 0 }, time: { value: 0 }, scale: { value: 1 },
      amber: { value: new T.Color('#f7bb77') }, rose: { value: new T.Color('#dca2f5') } },
    vertexShader: `
      attribute vec3 aGalaxy; attribute float aSize; attribute float aPhase; attribute float aType; attribute vec3 aColor;
      uniform float blend; uniform float time; uniform float scale; uniform vec3 amber; uniform vec3 rose;
      varying vec3 color; varying float spark; varying float bright;
      void main() {
        vec3 pos = mix(position, aGalaxy, blend);
        pos.x += sin(time * .55 + aPhase) * .037;
        pos.y += cos(time * .65 + aPhase) * .037;
        vec4 mv = modelViewMatrix * vec4(pos, 1.);
        gl_Position = projectionMatrix * mv;
        spark = step(5.7, aPhase);
        gl_PointSize = clamp(aSize * scale * mix(1.1, 2.45, spark) / max(1., -mv.z), 1.2, 68.);
        color = aType < .5 ? amber : aType < 1.5 ? rose : aColor;
        bright = .47 + .41 * sin(time * (1.3 + mod(aType, 3.)) + aPhase);
      }`,
    fragmentShader: `
      varying vec3 color; varying float spark; varying float bright;
      void main() {
        vec2 uv = abs(gl_PointCoord - .5);
        float radius = length(uv);
        float soft = exp(-radius * radius * 15.) * (1. - smoothstep(.32, .5, radius));
        float core = 1. - smoothstep(.05, .16, radius);
        float rays = spark * (1. - smoothstep(.014, .061, min(uv.x, uv.y))) * (1. - smoothstep(.1, .48, max(uv.x, uv.y)));
        gl_FragColor = vec4(mix(color, vec3(1.,.92,.78), core * .72), min(1., (soft*.67 + core*.32 + rays*.6) * bright));
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending
  });
  const points = new T.Points(particleGeometry, material);
  points.frustumCulled = false;
  points.renderOrder = 1;
  world.add(points);

  const rng = seeded(5122);
  const snowCoords = Float32Array.from({ length: 720 * 3 }, (_, index) => (rng() - .5) * (index % 3 === 0 ? 35 : 21));
  const snowGeometry = new T.BufferGeometry();
  snowGeometry.setAttribute('position', new T.BufferAttribute(snowCoords, 3));
  const snowTexture = new T.CanvasTexture(glowSprite('#e7aacf'));
  scene.add(new T.Points(snowGeometry, new T.PointsMaterial({
    color: 0xffe2ec, size: .081, map: snowTexture, transparent: true, opacity: .56, depthWrite: false, blending: T.AdditiveBlending
  })));
  const bulbGeometry = new T.SphereGeometry(1, 12, 8);
  const boxGeometry = new T.BoxGeometry(1, 1, 1);
  const starPath = new T.Shape();
  for (let i = 0; i <= 10; i++) {
    const angle = Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 ? .43 : 1;
    if (i === 0) starPath.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else starPath.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  const starGeometry = new T.ExtrudeGeometry(starPath, { depth: .1, bevelEnabled: true, bevelThickness: .095, bevelSize: .075, bevelSegments: 2, steps: 1 });
  const glowTexture = new T.CanvasTexture(glowSprite('#ffbc72', true));
  const colorMaterials = palette.map(color => new T.MeshStandardMaterial({ color, metalness: .43, roughness: .29, emissive: color, emissiveIntensity: .1 }));
  const ribbon = new T.MeshStandardMaterial({ color: 0xf2c68d, metalness: .52, roughness: .31, emissive: 0xb96442, emissiveIntensity: .2 });
  const ornamentObjects = ornaments.map(item => {
    const group = new T.Group();
    const color = colorMaterials[item.color];
    if (item.kind === 'orb') {
      group.add(new T.Mesh(bulbGeometry, color));
      const cap = new T.Mesh(boxGeometry, ribbon);
      cap.position.y = 1;
      cap.scale.set(.34, .3, .34);
      group.add(cap);
    } else if (item.kind === 'gift') {
      const box = new T.Mesh(boxGeometry, color);
      box.scale.set(1.8, 1.5, 1.53);
      group.add(box);
      const stripes = [new T.Mesh(boxGeometry, ribbon), new T.Mesh(boxGeometry, ribbon)];
      stripes[0].scale.set(.21, 1.53, 1.57);
      stripes[1].scale.set(1.83, 1.54, .23);
      group.add(...stripes);
    } else if (item.kind === 'bow') {
      for (const sign of [-1, 1]) {
        const loop = new T.Mesh(bulbGeometry, color);
        loop.position.x = sign * .87;
        loop.scale.set(.95, .36, .22);
        loop.rotation.z = sign * .39;
        group.add(loop);
      }
    } else {
      group.add(new T.Mesh(starGeometry, item.kind === 'topper' ? new T.MeshBasicMaterial({ color: '#ffe6ae' }) : ribbon));
      if (item.kind === 'topper') {
        const glow = new T.Sprite(new T.SpriteMaterial({
          map: glowTexture, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .91
        }));
        glow.scale.set(5.3, 5.3, 1);
        glow.position.z = .28;
        group.add(glow);
      }
    }
    group.scale.setScalar(item.size);
    world.add(group);
    return { item, group };
  });

  const photoGeometry = new T.PlaneGeometry(1, 302 / 256);
  let meshes = new Map();
  const projected = new T.Vector3();
  let projections = [];
  let lastWidth = 0, lastHeight = 0;
  let pixelRatio = 0;
  let sources = null;

  function updatePhotos(cards) {
    if (sources === cards) return;
    const next = new Map();
    for (const card of cards) {
      const existing = meshes.get(card);
      if (existing) next.set(card, existing);
      else {
        const texture = new T.CanvasTexture(card.canvas);
        texture.colorSpace = T.SRGBColorSpace;
        const material = new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide });
        const mesh = new T.Mesh(photoGeometry, material);
        world.add(mesh);
        next.set(card, mesh);
      }
    }
    for (const [card, mesh] of meshes) {
      if (next.has(card)) continue;
      mesh.material.map.dispose();
      mesh.material.dispose();
      mesh.removeFromParent();
    }
    meshes = next;
    sources = cards;
  }

  function draw(state, cards, settings) {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio, width <= 720 ? 1.5 : 1.85) * Math.sqrt(state.quality);
    if (width !== lastWidth || height !== lastHeight || Math.abs(pixelRatio - dpr) > .01) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      [lastWidth, lastHeight, pixelRatio] = [width, height, dpr];
    }
    const { centerX, centerY, magnification } = sceneDimensions(width, height, state.blend);
    camera.aspect = width / height;
    camera.fov = Math.atan(height / (38 * magnification)) * 360 / Math.PI;
    camera.setViewOffset(width, height, width / 2 - centerX, height / 2 - centerY, width, height);
    camera.position.set(0, 0, 19 / state.zoom);
    camera.updateProjectionMatrix();
    world.rotation.set(state.tilt, state.turn, 0, 'XYZ');
    material.uniforms.blend.value = state.blend;
    material.uniforms.time.value = state.time;
    material.uniforms.scale.value = magnification * 19 * dpr;
    material.uniforms.amber.value.set(settings.treeColor);
    material.uniforms.rose.value.set(settings.particleColor);
    particleGeometry.setDrawRange(0, Math.min(particles.length, Math.floor((width <= 720 ? 6300 : 11500) * settings.density * state.quality)));
    for (let i = 1; i < snowCoords.length; i += 3) {
      snowCoords[i] = snowCoords[i] < -11 ? 11 : snowCoords[i] - (settings.snow ? state.dt * (.14 + i % 4 * .05) : 0);
    }
    snowGeometry.attributes.position.needsUpdate = true;
    for (const { item, group } of ornamentObjects) {
      group.position.fromArray(pointAt(item, state.blend, state.time, .033 + .095 * state.blend));
      group.rotation.set(.16 * Math.sin(state.time + item.tilt), item.tilt + state.time * (item.kind === 'topper' ? .25 : .07), item.tilt * .2);
    }
    updatePhotos(cards);
    projections = [];
    for (const [card, mesh] of meshes) {
      const item = card.location;
      mesh.position.fromArray(pointAt(item, state.blend, state.time, .042 + .13 * state.blend));
      mesh.rotation.set(.17 * Math.cos(item.tilt * 13), -state.turn + .38 * Math.sin(card.index + state.blend), item.tilt);
      mesh.scale.setScalar(item.size * (1 + .32 * state.blend));
      if (mesh.userData.revision !== card.revision) {
        mesh.material.map.needsUpdate = true;
        mesh.userData.revision = card.revision;
      }
    }
    renderer.render(scene, camera);
    for (const [card, mesh] of meshes) {
      mesh.getWorldPosition(projected);
      const z = projected.z;
      projected.project(camera);
      const w = magnification * 19 / (camera.position.z - z) * mesh.scale.x;
      projections.push({ index: card.index, x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2, w, h: w * 302 / 256, angle: card.location.tilt, z });
    }
    projections.sort((a, b) => a.z - b.z);
  }
  stage.replaceChildren(renderer.domElement);
  return {
    draw,
    get projections() { return projections; },
    onLoss(callback) { renderer.domElement.addEventListener('webglcontextlost', callback, { once: true }); },
    dispose() {
      scene.traverse(node => {
        node.geometry?.dispose();
        if (node.material) {
          node.material.map?.dispose();
          node.material.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}

async function loadThree() {
  if (document.documentElement.hasAttribute('data-inline-engine')) return import('cmu-engine');
  const local = document.querySelector('meta[name="cmu-three"]')?.content;
  if (local) return import(new URL(local, document.baseURI));
  return import('https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.js');
}

export function mountScene(stage, settings, onPhoto) {
  const particles = generateParticles();
  const ornaments = generateDecorations();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = { blend: 0, turn: -.08, tilt: -.032, zoom: 1, time: 0, quality: 1, dt: 0 };
  let target = 0, turn = -.08, tilt = -.032, zoom = 1;
  let photos = [];
  let cards = [];
  let engine = canvasRenderer(stage, particles, ornaments);
  let showing = false, paused = false;
  let last = 0, fpsFrames = 0, fpsTime = 0;
  let pointers = new Map(), moved = false, lastDistance = 0;

  if ((document.documentElement.hasAttribute('data-inline-engine') || !document.documentElement.hasAttribute('data-standalone')) && !new URLSearchParams(location.search).has('offline')) {
    loadThree().then(T => {
      const fallback = engine;
      engine = threeRenderer(T, stage, particles, ornaments);
      fallback.dispose();
      stage.dataset.renderer = 'three';
      engine.onLoss(() => {
        engine.dispose();
        engine = canvasRenderer(stage, particles, ornaments);
        stage.dataset.renderer = 'canvas';
      });
    }).catch(() => { stage.dataset.renderer = 'canvas'; });
  } else {
    stage.dataset.renderer = 'canvas';
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min((now - (last || now)) / 1000, .06);
    last = now;
    if (!showing || document.hidden) return;
    const current = settings();
    state.dt = reduced || paused ? 0 : elapsed * current.speed;
    state.time += state.dt;
    if (!pointers.size && !paused && !reduced) turn += state.dt * (target ? .043 : .086);
    const easing = reduced ? 1 : 1 - Math.exp(-elapsed * 4.1 * current.speed);
    state.blend = mix(state.blend, target, easing);
    state.turn = mix(state.turn, turn, easing * .95);
    state.tilt = mix(state.tilt, tilt, easing);
    state.zoom = mix(state.zoom, zoom, easing);
    engine.draw(state, cards, current);
    fpsTime += elapsed;
    fpsFrames++;
    if (fpsTime > 3) {
      if (fpsFrames / fpsTime < 29) state.quality = Math.max(.56, state.quality - .14);
      else if (fpsFrames / fpsTime > 52) state.quality = Math.min(1, state.quality + .04);
      fpsTime = fpsFrames = 0;
    }
  }
  requestAnimationFrame(frame);

  function pick(x, y) {
    for (const p of [...engine.projections].reverse()) {
      const dx = x - p.x, dy = y - p.y;
      const cosine = Math.cos(p.angle), sine = Math.sin(p.angle);
      if (Math.abs(dx * cosine + dy * sine) < p.w / 2 + 4 && Math.abs(-dx * sine + dy * cosine) < p.h / 2 + 4) return p.index;
    }
    return -1;
  }

  stage.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointers.size === 0) moved = false;
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    stage.setPointerCapture(event.pointerId);
    if (pointers.size > 1) {
      moved = true;
      lastDistance = distanceBetweenPointers();
    }
  });

  function distanceBetweenPointers() {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  stage.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const dx = event.clientX - previous[0], dy = event.clientY - previous[1];
    if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    if (pointers.size > 1) {
      const distance = distanceBetweenPointers();
      zoom = clamp(zoom * distance / Math.max(1, lastDistance), .66, 1.8);
      lastDistance = distance;
    } else {
      turn += dx * .0068;
      tilt = clamp(tilt + dy * .0028, -.65, .65);
    }
  });
  stage.addEventListener('pointerup', event => {
    if (!pointers.delete(event.pointerId) || moved) return;
    const rect = stage.getBoundingClientRect();
    const index = pick(event.clientX - rect.left, event.clientY - rect.top);
    if (index >= 0) onPhoto(index);
  });
  stage.addEventListener('pointercancel', event => pointers.delete(event.pointerId));
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    zoom = clamp(zoom * Math.exp(-event.deltaY * .0011), .66, 1.8);
  }, { passive: false });

  return {
    show(value) { showing = value; },
    pause(value) { paused = value; },
    transform(value) {
      target = value ? 1 : 0;
      if (!value) { zoom = 1; tilt = -.032; }
    },
    turn(amount) { turn += amount; },
    zoom(amount) { zoom = clamp(zoom + amount, .66, 1.8); },
    projections(index) {
      const p = engine.projections.find(projection => projection.index === index);
      if (!p) return null;
      const rect = stage.getBoundingClientRect();
      return { ...p, x: p.x + rect.left, y: p.y + rect.top };
    },
    nearestPhoto() {
      let best = -1, distance = Infinity;
      const { centerX, centerY } = sceneDimensions(stage.clientWidth, stage.clientHeight, state.blend);
      for (const p of engine.projections) {
        const d = Math.hypot(p.x - centerX, p.y - centerY);
        if (d < distance) { best = p.index; distance = d; }
      }
      return best < 0 && photos.length ? 0 : best;
    },
    setPhotos(next, urlFor, frameStyle) {
      photos = next;
      const current = new Map(cards.map(card => [card.key, card]));
      cards = photos.map((photo, index) => {
        const src = urlFor(photo, true);
        const key = JSON.stringify([photo.id, src, photo.cropX, photo.cropY, photo.cropZoom, photo.title, frameStyle]);
        const location = cardPosition(index, photos.length);
        const existing = current.get(key);
        if (existing) return Object.assign(existing, { location, index });
        const card = { key, index, location, revision: 0, canvas: document.createElement('canvas') };
        drawPolaroid(card.canvas, null, photo, frameStyle);
        const image = new Image();
        image.onload = () => {
          drawPolaroid(card.canvas, image, photo, frameStyle);
          card.revision++;
        };
        image.src = src;
        return card;
      });
    }
  };
}
