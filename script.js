async function startPortfolio() {
  const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');

  const WORK = [
    'matchcraft.mp4',
    'skyphalt.mp4',
    'guns-factory.mp4',
    'sand-tycoon.mp4',
    'paper-tactics.mov',
    'hole-them-all.mp4',
    'battle-warriors.mp4',
    'maze-hero.mp4',
    'bucket-hero.mp4',
  ];
  const firstGridCount = 6;
  const $ = id => document.getElementById(id);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const inverseEase = x => .5 - Math.sin(Math.asin(1 - 2 * x) / 3);
  const out = t => 1 - (1 - t) ** 3;
  const span = (p, a, b) => clamp((p - a) / (b - a));

  /* ---------- renderer ---------- */
  const canvas = $('gl');
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene();
  const FOV = 35, camera = new THREE.PerspectiveCamera(FOV, 1, .1, 100);

  /* ---------- ribbon path ---------- */
  let path, PATH_L = 1;
  const SAMPLES = 1200, pathP = [], pathT = [];
  const PH0 = -1.5, PH1 = Math.PI * 2 + 1.35;
  function buildPath() {
    const pts = [];
    for (let i = 0; i <= 160; i++) {
      const t = i / 160, ph = mix(PH0, PH1, t), cs = Math.cos(ph), u = 2 * t - 1;
      // a shallow arc close to the camera, then long runs far behind it
      const depth = cs > 0 ? 7.6 + 16.4 * cs ** .9 : 7.6 + 2.2 * cs;
      const edge = .84 + .5 * span(.14 - t, 0, .14) + .8 * span(t, .84, 1);
      pts.push(new THREE.Vector3(edge * Math.sin(ph) * depth * .561, .5 * Math.sign(u) * Math.abs(u) ** 1.4 * depth * .63, -depth));
    }
    path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    path.arcLengthDivisions = 1500;
    PATH_L = path.getLength(); pathP.length = pathT.length = 0;
    for (let i = 0; i <= SAMPLES; i++) { const u = i / SAMPLES; pathP.push(path.getPointAt(u)); pathT.push(path.getTangentAt(u)); }
  }
  const at = (s, op, ot) => {
    const f = clamp(s / PATH_L) * SAMPLES, i = Math.min(SAMPLES - 1, Math.floor(f)), k = f - i;
    op.lerpVectors(pathP[i], pathP[i + 1], k); ot.lerpVectors(pathT[i], pathT[i + 1], k).normalize();
  };

  /* ---------- cards ---------- */
  const CARD_W = 2.1, CARD_H = 1.32, GAP = .03, STEP = CARD_W + GAP, NX = 28, NY = 3;
  const gridAspect = CARD_W / CARD_H;
  function cardTitle(filename) {
    return filename.replace(/\.(mp4|mov)$/, '').split('-')
      .map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  }
  function makeCornerLabel(title) {
    const surface = document.createElement('canvas');
    surface.width = 1024;
    surface.height = 320;
    const ctx = surface.getContext('2d');
    const texture = new THREE.CanvasTexture(surface);
    const font = '600 46px ' + getComputedStyle(document.body).fontFamily;
    function draw() {
      ctx.clearRect(0, 0, surface.width, surface.height);
      ctx.font = font;
      const textX = 32, textY = surface.height - 42;
      const shadow = ctx.createLinearGradient(0, 0, 0, surface.height);
      shadow.addColorStop(0, 'rgba(0,0,0,0)');
      shadow.addColorStop(1, 'rgba(0,0,0,.9)');
      ctx.fillStyle = shadow;
      ctx.fillRect(0, 0, surface.width, surface.height);
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = getComputedStyle(document.body).color;
      ctx.fillText(title, textX, textY);
      texture.needsUpdate = true;
    }
    draw();
    document.fonts.load(font).then(draw);
    return texture;
  }
  const vs = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  const fs = `uniform sampler2D map;uniform vec2 cover;uniform sampler2D labelMap;uniform sampler2D videoMap;uniform vec2 videoCover;uniform float videoOpacity,highlight,ready,gridStyle,pixelRatio;varying vec2 vUv;
  void main(){
    vec2 uv=vUv;if(!gl_FrontFacing)uv.x=1.-uv.x;
    vec2 face = uv;
    vec3 c=mix(vec3(.075),texture2D(map,(uv-.5)*cover+.5).rgb,ready);
    vec2 labelUV = vec2(face.x, face.y / ((320. / 1024.) * ${gridAspect}));
    if(gridStyle > .5 && labelUV.y < 1.){
      vec4 label = texture2D(labelMap, labelUV);
      c = mix(c, label.rgb, label.a);
    }
    if(videoOpacity > 0.) c = mix(c, texture2D(videoMap,(uv-.5)*videoCover+.5).rgb, videoOpacity);
    float alpha = 1.;
    if(gridStyle > .5){
      vec2 size = vec2(${gridAspect}, 1.);
      float radius = .045;
      vec2 q = (abs(face - .5) - .5) * size + radius;
      float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - radius;
      float px = max(fwidth(d), .00001);
      alpha = 1. - smoothstep(-px, 0., d);
      if(alpha <= .001) discard;
      float borderWidth = pixelRatio * mix(1., 2., highlight);
      float border = smoothstep(-px * (borderWidth + 1.), -px * borderWidth, d);
      c = mix(c, vec3(244., 241., 234.) / 255., .55 * border);
    }
    gl_FragColor = vec4(c, alpha);
  }`;
  const cards = WORK.map((src, i) => {
    const title = cardTitle(src);
    const v = document.createElement('video');
    Object.assign(v, {muted:true, loop:true, playsInline:true, preload:'none', src:"./videos-short/" + src});
    v.setAttribute('playsinline', '');
    const tex = new THREE.VideoTexture(v);
    tex.colorSpace = THREE.NoColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const geo = new THREE.PlaneGeometry(1, 1, NX, NY);
    const mat = new THREE.ShaderMaterial({vertexShader:vs, fragmentShader:fs, transparent:true, side:THREE.DoubleSide,
      uniforms:{labelMap:{value:makeCornerLabel(title)}, gridStyle:{value:0}, pixelRatio:{value:1}, videoMap:{value:null}, videoCover:{value:new THREE.Vector2(1, 1)}, videoOpacity:{value:0}, highlight:{value:0}, map:{value:null}, cover:{value:new THREE.Vector2(1, 1)}, ready:{value:0}}});
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);
    const filename = src.replace(/\.(mp4|mov)$/, '.png');
    const poster = new THREE.TextureLoader().load('./images/' + filename);
    poster.colorSpace = THREE.NoColorSpace;
    const c = {i, title, src, v, tex, poster, geo, mat, mesh, wantsVideo:false, hoverAmount:0};

    // The last clips are still on the ribbon when their grid posters start moving.
    if (i >= firstGridCount) {
      const gridMat = mat.clone();
      const uniforms = gridMat.uniforms;
      uniforms.map.value = uniforms.videoMap.value = poster;
      uniforms.gridStyle.value = 1;
      const gridMesh = new THREE.Mesh(geo.clone(), gridMat);
      gridMesh.frustumCulled = false;
      scene.add(gridMesh);
      c.arrival = {i, mesh:gridMesh, geo:gridMesh.geometry};
    }
    return c;
  });

  /* ---------- layout ---------- */
  const GZ = 8;
  let W = 1, H = 1, asp = 1, cols = 3, rows = 2, tanH = .3153;
  function resize() {
    W = innerWidth; H = innerHeight; asp = W / H;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, H, false);
    camera.aspect = asp; camera.fov = asp < 16 / 9 ? Math.atan(.561 / asp) * 360 / Math.PI : FOV; camera.updateProjectionMatrix();
    tanH = Math.tan(camera.fov * Math.PI / 360);
    cols = asp < .9 ? 2 : 3; rows = Math.ceil(firstGridCount / cols);
  }
  addEventListener('resize', resize); resize(); buildPath();
  function grid(i) {
    const vh = 2 * GZ * tanH, vw = vh * asp, gw = Math.min(vw * (cols === 3 ? .74 : .88), vh * .83 / (rows * (1 - .017 * (cols - 1)) / (cols * gridAspect) + .017 * 1.6 * (rows - 1))), gap = gw * .017;
    const cw = (gw - gap * (cols - 1)) / cols, ch = cw / gridAspect, gh = ch * rows + gap * 1.6 * (rows - 1);
    const c = i % cols, r = Math.floor(i / cols);
    return {x:-gw / 2 + cw / 2 + c * (cw + gap), y:gh / 2 - ch / 2 - r * (ch + gap * 1.6) + gridOffset, w:cw, h:ch, vw, vh, c, r};
  }

  let gridOffset = 0, rowStride = 0;
  const track = $('track');
  const RIB_A = .14, RIB_B = .63;
  const landingDuration = .13;
  function landingStart(index) {
    return mix(RIB_A, RIB_B, (PATH_L - CARD_W + index * STEP) / (PATH_L + cards.length * STEP));
  }
  const openingProgress = .16;
  const scrollCue = $('scroll-cue');
  const finalProgress = Math.max(landingStart(firstGridCount - 1) + landingDuration, landingStart(cards.length - 1));
  function sizeTrack() {
    // Keep the original card size and scroll through the extra rows after landing.
    const extraRows = Math.ceil(cards.length / cols) - rows;
    rowStride = grid(0).y - grid(cols).y;
    const extraHeight = extraRows * rowStride / grid(0).vh;
    track.style.setProperty('--track-height', 100 + 200 * (finalProgress - openingProgress) + 100 * extraHeight);
  }
  sizeTrack();
  addEventListener('resize', sizeTrack);
  let target = openingProgress, p = openingProgress;
  const scrollDuration = 2000;
  let autoScroll = null;
  scrollCue.addEventListener('click', () => {
    // Resume the original speed curve from the currently rendered position.
    const fraction = span(p, openingProgress, finalProgress);
    autoScroll = { startTime: performance.now() - inverseEase(fraction) * scrollDuration };
  });
  function cancelAutoScroll() {
    autoScroll = null;
  }
  addEventListener('wheel', cancelAutoScroll, {passive:true});
  addEventListener('pointerdown', cancelAutoScroll, {capture:true, passive:true});
  addEventListener('touchmove', cancelAutoScroll, {passive:true});
  addEventListener('keydown', event => {
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) {
      cancelAutoScroll();
    }
  });
  function readScroll() {
    target = openingProgress + clamp(scrollY, 0, track.offsetHeight - H) / (2 * H);
  }
  addEventListener('scroll', readScroll, {passive:true});
  addEventListener('resize', readScroll);
  readScroll();
  p = target;

  /* ---------- pose ---------- */
  const op = new THREE.Vector3(), ot = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), vp = new THREE.Vector3();
  function poseRibbon(c, head, scale) {
    const pos = c.geo.attributes.position, centre = head - c.i * STEP;
    for (let iy = 0; iy <= NY; iy++) for (let ix = 0; ix <= NX; ix++) {
      const k = iy * (NX + 1) + ix, lu = ix / NX - .5, lv = .5 - iy / NY;
      at(centre + lu * CARD_W * scale, op, ot);
      // keep the sheet upright, leaning a little into the turn
          up.copy(Y).addScaledVector(ot, -Y.dot(ot)).normalize();
      vp.copy(op).addScaledVector(up, lv * CARD_H * scale);
      pos.setXYZ(k, vp.x, vp.y, vp.z);
    }
    pos.needsUpdate = true;
  }
  function landingProgress(i, pp) {
    // All extra cards follow the first card of the second row.
    const start = landingStart(i < firstGridCount ? i : cols);
    return out(span(pp, start, start + landingDuration));
  }

  function poseGrid(c, q, scale) {
    const g = grid(c.i), pos = c.geo.attributes.position;
    const lower = c.i >= firstGridCount;
    const dx = (g.c - (cols - 1) / 2) * 1.2;
    const dy = g.r < rows / 2 ? 1 : -1;
    const ox = lower ? 0 : dx * g.vw * .62 * (1 - q);
    const oy = lower ? -rowStride * (1 - q) : dy * g.vh * (g.c === 1 ? .95 : .34) * (1 - q);
    const tilt = (1 - q) * .22 * (g.c - 1 || .5) * dy;
    const cs = Math.cos(tilt), sn = Math.sin(tilt);
    // Measure the facing edge before hover scaling so the row stays fixed.
    c.rowEdge = lower ? -Infinity : Infinity;
    for (let iy = 0; iy <= NY; iy++) for (let ix = 0; ix <= NX; ix++) {
      const k = iy * (NX + 1) + ix, baseX = (ix / NX - .5) * g.w;
      const x = baseX * scale, y = ((1 - iy / NY) * scale - .5) * g.h;
      const z = -GZ - (1 - q) * .6 * Math.sin(ix / NX * Math.PI);
      if (iy === (lower ? 0 : NY)) {
        const edge = (g.y + oy + baseX * sn + (.5 - iy / NY) * g.h * cs) * GZ / -z;
        c.rowEdge = lower ? Math.max(c.rowEdge, edge) : Math.min(c.rowEdge, edge);
      }
      const px = g.x + ox + x * cs - y * sn, py = g.y + oy + x * sn + y * cs;
      pos.setXYZ(k, px, py, z);
    }
    pos.needsUpdate = true;
  }


  // Compare edges in the grid plane so tilt and perspective count toward the gap.
  function separateRows() {
    let bottom = Infinity, top = -Infinity;
    const lowerMeshes = [];
    for (const c of cards) {
      if (c.i < cols) continue;
      const card = c.inGrid ? c : c.arrival;
      if (!card?.mesh.visible) continue;
      if (c.i >= firstGridCount) {
        lowerMeshes.push(card.mesh);
        top = Math.max(top, card.rowEdge);
      } else bottom = Math.min(bottom, card.rowEdge);
    }
    const gap = rowStride - grid(0).h;
    const overlap = top + gap - bottom;
    if (overlap <= 0) return;
    for (const mesh of lowerMeshes) {
      const pos = mesh.geometry.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        pos.setY(k, pos.getY(k) + overlap * pos.getZ(k) / GZ);
      }
      pos.needsUpdate = true;
    }
  }

  function setVideos(fn) { cards.forEach(c => fn(c)); }
  function fitCover(cover, aspect, frameAspect) {
    const ratio = aspect / frameAspect;
    cover.set(Math.min(1, 1 / ratio), Math.min(1, ratio));
  }
  function render(hoverStep, fadeStep) {
    const pp = Math.min(p, finalProgress);
    gridOffset = Math.max(0, p - finalProgress) * 2 * grid(0).vh;
    // headline runs right across the page in opposite directions
    const rise = 1 - out(span(pp, 0, .12));
    const run = mix(-50, 76, span(pp, 0, .58));
    $('l1').style.transform = `translate3d(${run}vw,${rise * 34}vh,0)`;
    $('l2').style.transform = `translate3d(${-run}vw,${rise * 34}vh,0)`;
    const capA = 1 - span(pp, .52, .57);
    $('cap').style.opacity = capA; $('cap').style.transform = `translate(-50%,calc(-50% + ${rise * 34}vh))`;
    const intro = 1 - span(pp, 0, .05);
    $('glow').style.opacity = intro;
    // ribbon, then the grid
    const pr = span(pp, RIB_A, RIB_B), head = mix(0, PATH_L + cards.length * STEP, pr);
    scrollCue.style.visibility = pp < finalProgress ? 'visible' : 'hidden';
    for (const c of cards) {
      const s = head - c.i * STEP, end = PATH_L - CARD_W;
      const onRibbon = s > CARD_W && s < end;
      c.inGrid = s >= end;
      const preview = c.inGrid && c === hoveredCard;
      const wantsVideo = onRibbon || preview;
      if (wantsVideo && !c.wantsVideo) c.v.play().catch(() => {});
      c.wantsVideo = wantsVideo;
      const uniforms = c.mat.uniforms;
      const frameAspect = gridAspect;
      uniforms.map.value = c.poster;
      uniforms.ready.value = c.poster.image ? 1 : 0;
      if (c.poster.image) fitCover(uniforms.cover.value, c.poster.image.width / c.poster.image.height, frameAspect);
      const opacity = uniforms.videoOpacity;
      const targetOpacity = Number(wantsVideo && !c.v.paused && c.v.readyState >= 2);
      if (onRibbon) opacity.value = targetOpacity;
      else if (!c.inGrid || (!preview && c.wasOnRibbon)) opacity.value = 0;
      else opacity.value = clamp(opacity.value + clamp(targetOpacity - opacity.value, -fadeStep, fadeStep));
      c.wasOnRibbon = onRibbon;
      uniforms.videoMap.value = opacity.value > 0 ? c.tex : c.poster;
      if (opacity.value > 0 && c.v.videoHeight) {
        fitCover(uniforms.videoCover.value, c.v.videoWidth / c.v.videoHeight, frameAspect);
      } else if (!wantsVideo && !c.v.paused) {
        c.v.pause();
      }
      c.hoverAmount = c.inGrid ? mix(c.hoverAmount, preview ? 1 : 0, hoverStep) : 0;
      uniforms.highlight.value = c.hoverAmount;
      uniforms.gridStyle.value = Number(c.inGrid);
      uniforms.pixelRatio.value = renderer.getPixelRatio();
      const scale = 1 + .05 * c.hoverAmount;
      const q = landingProgress(c.i, pp);
      if (c.arrival) {
        const mesh = c.arrival.mesh;
        mesh.visible = !c.inGrid && q > .001;
        if (mesh.visible) {
          const u = mesh.material.uniforms;
          u.ready.value = uniforms.ready.value;
          u.cover.value.copy(uniforms.cover.value);
          u.pixelRatio.value = uniforms.pixelRatio.value;
          poseGrid(c.arrival, q, 1);
        }
      }
      if (s < end) {
        c.mesh.visible = onRibbon;
        if (c.mesh.visible) poseRibbon(c, head, scale);
      } else if (c.inGrid) {
        c.mesh.visible = q > .001;
        if (c.mesh.visible) poseGrid(c, q, scale);
      } else { c.mesh.visible = false; }
    }
    separateRows();
    renderer.render(scene, camera);
  }

  const dialog = $('viewer');
  const player = $('full-video');
  const ray = new THREE.Raycaster();
  function cardAt(event) {
    const bounds = canvas.getBoundingClientRect();
    ray.setFromCamera({
      x: 2 * (event.clientX - bounds.left) / bounds.width - 1,
      y: 1 - 2 * (event.clientY - bounds.top) / bounds.height
    }, camera);
    const meshes = cards.filter(c => c.mesh.visible).map(c => c.mesh);
    // Each frame deforms the same geometry into a new world-space pose.
    for (const mesh of meshes) mesh.geometry.computeBoundingSphere();
    const [hit] = ray.intersectObjects(meshes, false);
    return hit && cards.find(c => c.mesh === hit.object && c.inGrid);
  }
  let hoveredCard = null;
  let hoverPoint = null;
  let hoverProgress, hoverWidth, hoverHeight;
  function updateCursor() {
    hoveredCard = cardAt(hoverPoint);
    canvas.style.cursor = hoveredCard ? 'pointer' : '';
    hoverProgress = p;
    hoverWidth = W;
    hoverHeight = H;
  }
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    hoverPoint = {clientX:event.clientX, clientY:event.clientY};
    updateCursor();
  });
  canvas.addEventListener('pointerleave', () => {
    hoveredCard = null;
    hoverPoint = null;
    canvas.style.cursor = '';
  });
  canvas.addEventListener('click', event => {
    const card = cardAt(event);
    if (!card) return;
    $('viewer-title').textContent = card.title;
    player.src = './videos-compressed/' + card.src;
    card.v.pause();
    card.wantsVideo = false;
    dialog.showModal();
    player.play().catch(() => {});
  });
  $('viewer-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    player.pause();
    player.removeAttribute('src');
    player.load();
  });
  /* ---------- loop ---------- */
  let previousFrame = performance.now();
  function loop(now) {
    const elapsedMs = Math.max(0, now - previousFrame);
    previousFrame = now;
    if (dialog.open) {
      for (const c of cards) {
        if (!c.v.paused) c.v.pause();
        c.wantsVideo = false;
      }
      requestAnimationFrame(loop);
      return;
    }
    if (autoScroll) {
      const elapsed = clamp((now - autoScroll.startTime) / scrollDuration);
      const bottom = Math.ceil(2 * H * (finalProgress - openingProgress));
      window.scrollTo({top:bottom * ease(elapsed), behavior:'instant'});
      readScroll();
      p = target;
      if (elapsed === 1) autoScroll = null;
    } else {
      p += (target - p) * .09;
    }
    if (Math.abs(target - p) < .00005) p = target;
    // Double the original hover easing time, independent of display refresh rate.
    render(1 - Math.pow(.85, elapsedMs * .03), Math.min(elapsedMs, 50) / 300);
    if (hoverPoint && (hoverProgress !== p || hoverWidth !== W || hoverHeight !== H)) updateCursor();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

startPortfolio();
