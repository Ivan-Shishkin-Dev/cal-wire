// Draws the cage as a 3D concept model. One scene unit is one foot.
// Post spacing, gate height and mesh size are for looks only; they aren't
// claims about how Cal Wire builds a panel.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { WALLS, drawable, formatFeet, gateReach, wallLength } from "./config.js";

const PAGE = "#eff3f7";
const INK = "#102437";
const MUTED = "#5a6979";
const AMBER = "#ffb347";
const STEEL = { galvanized: "#8396a8", powder: "#1b1f24" };
const POST_SPACING = 4;
const GATE_HEIGHT = 7;
const MESH_CELL = 1 / 3;
const FONT = '500 44px "Archivo Variable", Archivo, system-ui, sans-serif';

// Each wall is built flat along its own x axis, then turned to face outward.
const TURN = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };

// Rounded corners where the browser can draw them, square ones where it can't.
function box(pen, x, y, width, height, radius) {
  if (pen.roundRect) pen.roundRect(x, y, width, height, radius);
  else pen.rect(x, y, width, height);
}

function meshTexture(diamond, heavy, color, anisotropy) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const pen = canvas.getContext("2d");
  pen.strokeStyle = color;
  pen.lineWidth = heavy ? 11 : 5;
  pen.beginPath();
  if (diamond) {
    // Drawn past the edges so the lines meet cleanly when the tile repeats.
    for (const offset of [-size, 0, size]) {
      pen.moveTo(offset, 0); pen.lineTo(offset + size, size);
      pen.moveTo(offset + size, 0); pen.lineTo(offset, size);
    }
  } else {
    pen.moveTo(size / 2, 0); pen.lineTo(size / 2, size);
    pen.moveTo(0, size / 2); pen.lineTo(size, size / 2);
  }
  pen.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

function labelSprite(text, { muted = false } = {}) {
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d");
  pen.font = FONT;
  const width = Math.ceil(pen.measureText(text).width) + 40;
  canvas.width = width;
  canvas.height = 72;
  pen.font = FONT;
  if (!muted) {
    pen.fillStyle = "#ffffff";
    pen.strokeStyle = "rgba(16, 36, 55, 0.25)";
    pen.lineWidth = 2;
    pen.beginPath();
    box(pen, 1, 1, width - 2, 70, 12);
    pen.fill();
    pen.stroke();
  }
  pen.fillStyle = muted ? MUTED : INK;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText(text, width / 2, 38);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.renderOrder = 10;
  sprite.userData.aspect = width / 72;
  return sprite;
}

// A flat arrow one unit long, pointing along +x and centered on its middle.
const arrowOutline = new THREE.Shape([[-0.5, -0.13], [0.05, -0.13], [0.05, -0.34], [0.5, 0], [0.05, 0.34], [0.05, 0.13], [-0.5, 0.13]].map(([x, y]) => new THREE.Vector2(x, y)));
const arrowShape = new THREE.ShapeGeometry(arrowOutline);

// A six-foot scale figure in work clothes. All coordinates are in feet.
export function figure(height = 6) {
  const person = new THREE.Group();
  const cloth = color => new THREE.MeshStandardMaterial({ color, roughness: 0.86 });
  const jacket = cloth("#536e85");
  const trousers = cloth("#354759");
  const boots = cloth("#222e3a");
  const head = cloth("#b7c1c9");
  const helmet = cloth(AMBER);
  const oval = (material, x, y, z, rx, ry, rz) => {
    const part = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), material);
    part.scale.set(rx, ry, rz);
    part.position.set(x, y, z);
    person.add(part);
    return part;
  };
  const limb = (material, radius, a, b) => {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const axis = end.clone().sub(start);
    const part = new THREE.Mesh(new THREE.CapsuleGeometry(radius, axis.length(), 4, 12), material);
    part.position.lerpVectors(start, end, 0.5);
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    person.add(part);
  };
  oval(trousers, 0, 3.04, 0, .55, .39, .34);
  oval(jacket, 0, 3.98, 0, .65, 1.03, .38);
  oval(jacket, 0, 3.42, 0, .56, .41, .35);
  oval(boots, 0, 3.15, 0, .54, .095, .34);
  oval(head, 0, 5.03, 0, .19, .3, .19);
  oval(head, 0, 5.47, .03, .31, .42, .35);
  oval(helmet, 0, 5.69, 0, .36, .31, .4);
  oval(helmet, 0, 5.65, .08, .4, .05, .49);
  for (const s of [-1, 1]) {
    const ankle = [s * .36, .28, s * .12];
    const knee = [s * .31, 1.6, .07 + s * .08];
    limb(trousers, .22, [s * .26, 3.04, 0], knee);
    limb(trousers, .18, knee, ankle);
    oval(boots, ankle[0], .165, ankle[2] + .12, .21, .165, .38);
    const elbow = [s * .8, 3.84, -.07];
    limb(jacket, .18, [s * .55, 4.62, 0], elbow);
    limb(jacket, .145, elbow, [s * .79, 3.08, .12]);
    oval(head, s * .79, 2.9, .14, .115, .22, .14);
  }
  person.scale.setScalar(height / 6);
  return person;
}

export function createModel(canvas, { reducedMotion = false, onGateMove, onView, onSelect } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAGE);
  scene.add(new THREE.HemisphereLight("#ffffff", "#8a96a3", 2.2));
  const sun = new THREE.DirectionalLight("#ffffff", 1.6);
  sun.position.set(-5, 12, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0003;
  const rim = new THREE.DirectionalLight("#d8e9ff", 1.2);
  rim.position.set(6, 4, -6);
  scene.add(rim);
  scene.add(sun);

  // Parallel projection keeps opposite walls the same scale in elevation and plan.
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 500);
  camera.position.set(0, 0, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI / 2;
  controls.minZoom = 0.5;
  controls.maxZoom = 4;
  controls.rotateSpeed = reducedMotion ? 0.6 : 1;
  const home = new THREE.Vector3(0.69, 0.54, 1).normalize();
  let direction = home.clone();
  let stage = -1;
  let animation;
  let stopMotion = () => {};
  // The user always takes control immediately, including during an entrance.
  function reveal(parts, from) {
    if (reducedMotion || !parts.length) return;
    const start = performance.now();
    const pose = progress => {
      const t = 1 - (1 - progress) ** 3;
      for (const part of parts) part.scale.y = from + t * (1 - from);
      render();
    };
    stopMotion = () => {
      cancelAnimationFrame(animation);
      pose(1);
      stopMotion = () => {};
    };
    function tick(time) {
      const progress = Math.max(0, (time - start) / 640);
      if (progress >= 1) return stopMotion();
      pose(progress);
      animation = requestAnimationFrame(tick);
    }
    pose(0);
    animation = requestAnimationFrame(tick);
  }

  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const textures = new Map();
  const patternFor = (config, color) => {
    const diamond = config.system === "type-333" || (config.system === "type-101" && config.weave === "diamond");
    const heavy = config.system === "type-333";
    const key = `${diamond}-${heavy}-${color}`;
    if (!textures.has(key)) textures.set(key, meshTexture(diamond, heavy, color, anisotropy));
    return textures.get(key);
  };

  let cage = null;
  let current = null;
  // The gate's opening, so it can be picked up and slid along its wall.
  let handle = null;
  let drag = null;
  // True while the pointer is on the gate, or after a tap on it.
  let selected = false;
  let bounds;
  let center = new THREE.Vector3();
  // Fit the actual projected corners, including the scale figure, rather
  // than a sphere. Keep a constant screen size for dimension text.
  function project() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    camera.updateMatrixWorld();
    const look = camera.getWorldDirection(new THREE.Vector3());
    const overhead = Math.abs(look.y) > 0.94;
    const flat = Math.abs(look.y) < .12;
    const endOn = Math.abs(look.x) > .95;
    const visible = {
      depth: !flat || endOn,
      width: !flat || !endOn,
      height: !overhead,
      person: !overhead,
    };
    const area = new THREE.Box3();
    for (const point of bounds) area.expandByPoint(point.clone().applyMatrix4(camera.matrixWorldInverse));
    if (!overhead) area.expandByPoint(cage.userData.foot.clone().applyMatrix4(camera.matrixWorldInverse));
    cage.userData.floor.visible = !overhead;
    for (const part of cage.children) {
      const axis = part.userData.axis;
      if (!axis) continue;
      part.visible = visible[axis];
      if (part.visible && part.isSprite) area.expandByPoint(part.position.clone().applyMatrix4(camera.matrixWorldInverse));
    }
    const compact = h < 480 || w < 520;
    const top = compact ? 58 : 94;
    const bottom = compact ? 32 : 64;
    const span = area.getSize(new THREE.Vector3());
    const mid = area.getCenter(new THREE.Vector3());
    const units = Math.max(span.x / Math.max(w - (compact ? 66 : 136), w * .65),
      span.y / Math.max(h - top - bottom - (compact ? 24 : 48), h * .48));
    const cx = mid.x / camera.zoom;
    const cy = (mid.y + (top - bottom) * units / 2) / camera.zoom;
    camera.left = cx - w * units / 2;
    camera.right = cx + w * units / 2;
    camera.top = cy + h * units / 2;
    camera.bottom = cy - h * units / 2;
    camera.updateProjectionMatrix();
    const size = (compact ? 18 : 28) * units / camera.zoom;
    for (const sprite of cage.children) {
      if (!sprite.isSprite) continue;
      sprite.scale.set(size * sprite.userData.aspect, size, 1);
      // Keep the length label below the sill in straight elevations.
      sprite.center.y = flat && sprite.userData.axis === "width" ? 1.28 : .5;
    }
  }
  function render() {
    if (cage) project();
    renderer.render(scene, camera);
  }
  function frame() {
    camera.zoom = 1;
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(direction, 120);
    controls.update();
  }

  function build(config, entering) {
    const frameOnly = stage === 0;
    const group = new THREE.Group();
    handle = null;
    const color = STEEL[config.finish];
    const heavy = config.system === "type-333";
    const thick = heavy ? 0.26 : 0.17;
    const steel = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.22 });
    const hardware = new THREE.MeshStandardMaterial({ color: "#45586a" });
    const amber = new THREE.MeshStandardMaterial({ color: AMBER, roughness: 0.6, metalness: 0.1 });
    const pattern = patternFor(config, color);
    const run = config.walls === 1;
    const width = config.width;
    const depth = run ? 0 : config.depth;
    const height = config.height;

    const box = (w, h, d, material) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      part.castShadow = true;
      return part;
    };
    const place = (object, x, y, z, parent) => { object.position.set(x, y, z); parent.add(object); return object; };
    // A see-through sheet of mesh from x0 to x1 and y0 to y1.
    const sheet = (x0, x1, y0, y1, parent) => {
      const w = x1 - x0;
      const h = y1 - y0;
      if (w <= 0.05 || h <= 0.05) return;
      const map = pattern.clone();
      map.repeat.set(w / MESH_CELL, h / MESH_CELL);
      const material = new THREE.MeshBasicMaterial({ map, opacity: frameOnly ? 0.24 : 1, transparent: true, side: THREE.DoubleSide, depthWrite: false });
      place(new THREE.Mesh(new THREE.PlaneGeometry(w, h), material), (x0 + x1) / 2, (y0 + y1) / 2, 0, parent);
    };
    const leaf = (w, h) => {
      const part = new THREE.Group();
      place(box(thick, h, thick, amber), 0, h / 2, 0, part);
      place(box(thick, h, thick, amber), w, h / 2, 0, part);
      place(box(w, thick, thick, amber), w / 2, h, 0, part);
      place(box(w, thick, thick, amber), w / 2, 0.2, 0, part);
      sheet(0, w, 0.2, h, part);
      // Give the movable edge a visible handle, even seen through the mesh.
      place(box(0.11, 0.9, 0.34, hardware), w - 0.28, 3.3, 0, part);
      if (!config.gate.includes("sliding")) for (const y of [1, h - 1]) place(box(0.28, 0.36, 0.28, hardware), 0, y, 0, part);
      if (stage === 2) entering.push(part);
      return part;
    };

    for (const name of WALLS[config.walls]) {
      const wall = new THREE.Group();
      const length = wallLength(config, name);
      const half = length / 2;
      const gate = config.gate !== "none" && config.gateWall === name ? config : null;
      const gateWidth = gate ? gate.gateWidth : 0;
      const gateTop = Math.min(height, GATE_HEIGHT);
      const middle = gate ? gate.gateOffset : 0;
      const g0 = middle - gateWidth / 2;
      const g1 = middle + gateWidth / 2;

      const bays = Math.max(1, Math.round(length / POST_SPACING));
      for (let i = 0; i <= bays; i++) {
        const x = -half + (i * length) / bays;
        if (gate && x > g0 - 0.3 && x < g1 + 0.3) continue;
        place(box(thick, height, thick, steel), x, height / 2, 0, wall);
        place(box(0.42, 0.075, 0.42, hardware), x, 0.04, 0, wall);
      }
      place(box(length, thick, thick, steel), 0, height, 0, wall);

      if (!gate) {
        place(box(length, thick, thick, frameOnly ? amber : steel), 0, 0.2, 0, wall);
        sheet(-half, half, 0.2, height, wall);
      } else {
        place(box(thick, height, thick, steel), g0, height / 2, 0, wall);
        place(box(thick, height, thick, steel), g1, height / 2, 0, wall);
        place(box(half + g0, thick, thick, steel), (-half + g0) / 2, 0.2, 0, wall);
        place(box(half - g1, thick, thick, steel), (g1 + half) / 2, 0.2, 0, wall);
        sheet(-half, g0, 0.2, height, wall);
        sheet(g1, half, 0.2, height, wall);
        if (height > gateTop + 0.4) {
          place(box(gateWidth, thick, thick, steel), middle, gateTop + 0.1, 0, wall);
          sheet(g0, g1, gateTop + 0.1, height, wall);
        }

        const sliding = gate.gate.includes("sliding");
        const double = gate.gate.startsWith("double");
        const out = sliding ? thick * 1.6 : 0;
        if (double) {
          const first = place(leaf(gateWidth / 2, gateTop), g0, 0, out, wall);
          const second = place(leaf(gateWidth / 2, gateTop), g1, 0, out, wall);
          second.rotation.y = Math.PI;
          if (!sliding) { first.rotation.y = -0.45; second.rotation.y = Math.PI + 0.45; }
        } else {
          const single = place(leaf(gateWidth, gateTop), g0, 0, out, wall);
          if (!sliding) single.rotation.y = -0.45;
        }
        // The pointer takes hold of this sheet over the opening. It can't be
        // seen until the gate is selected, when it lights up.
        const grip = new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
        // An arrow on each side shows which ways the gate can still slide.
        const reachNow = gateReach(config);
        const mark = 0.9 + Math.max(width, depth, height) * 0.04;
        const arrows = [-1, 1].map(way => {
          const arrow = new THREE.Mesh(arrowShape, new THREE.MeshBasicMaterial({ color: AMBER, side: THREE.DoubleSide }));
          arrow.scale.set(way * mark, mark, 1);
          arrow.userData.canMove = way * middle < reachNow - 0.01;
          return place(arrow, middle + way * (gateWidth / 2 + mark * 0.75), gateTop / 2, thick * 2.4, wall);
        });
        handle = { mesh: place(new THREE.Mesh(new THREE.PlaneGeometry(gateWidth, gateTop), grip), middle, gateTop / 2, 0, wall), wall, arrows };
        light();
        if (sliding) {
          // The track runs past the opening by the distance the gate travels.
          const slideLeft = !double && half - g1 < g0 + half;
          const from = double ? g0 - gateWidth / 2 : slideLeft ? g0 - gateWidth : g0;
          const to = double ? g1 + gateWidth / 2 : slideLeft ? g1 : g1 + gateWidth;
          place(box(to - from, thick * 0.8, thick * 0.8, amber), (from + to) / 2, gateTop + thick, out, wall);
        }
      }

      const z = name === "front" || name === "back" ? depth / 2 : width / 2;
      wall.rotation.y = TURN[name];
      wall.position.set(Math.sin(TURN[name]) * z, 0, Math.cos(TURN[name]) * z);
      group.add(wall);
      if (stage === 0) entering.push(wall);
      if (stage === 1) {
        // Scale the sheets from the floor without compressing the frame.
        const mesh = new THREE.Group();
        for (const part of [...wall.children]) if (part.geometry?.type === "PlaneGeometry") mesh.add(part);
        wall.add(mesh);
        entering.push(mesh);
      }
    }

    if (config.ceiling && !run) {
      const top = new THREE.Group();
      sheet(-width / 2, width / 2, -depth / 2, depth / 2, top);
      top.rotation.x = -Math.PI / 2;
      top.position.y = height;
      group.add(top);
    }

    // Pale surfaces mark existing building walls, separate from the mesh.
    if (!run && config.walls < 4) {
      const existing = new THREE.MeshBasicMaterial({ color: "#c3cdd7", transparent: true, opacity: 0.48, depthWrite: false });
      place(box(width, height, .08, existing), 0, height / 2, -depth / 2, group).castShadow = false;
      if (config.walls === 2) place(box(.08, height, depth, existing), width / 2, height / 2, 0, group).castShadow = false;
    }
    // Floor grid in 1 ft squares
    const span = Math.ceil(Math.max(width, depth) / 2) * 2 + 12;
    const grid = new THREE.GridHelper(span, span, "#b9c3ce", "#d9dfe6");
    // Fade the one-foot grid into the work surface beyond the enclosure.
    const positions = grid.geometry.attributes.position;
    const colors = grid.geometry.attributes.color;
    const tint = new THREE.Color();
    for (let i = 0; i < positions.count; i++) {
      const edge = span / 2 - Math.min(Math.abs(positions.getX(i)), Math.abs(positions.getZ(i)));
      tint.fromBufferAttribute(colors, i).lerp(scene.background, THREE.MathUtils.clamp(1 - edge / 5, 0, 1));
      colors.setXYZ(i, tint.r, tint.g, tint.b);
    }
    group.add(grid);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(span * 3, span * 3),
      new THREE.ShadowMaterial({ color: "#30445c", opacity: 0.2, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.012;
    floor.receiveShadow = true;
    group.add(floor);
    const shadowRange = span * 0.95 + height;
    sun.position.set(-0.45, 1, 0.6).multiplyScalar(shadowRange * 2);
    Object.assign(sun.shadow.camera, { left: -shadowRange, right: shadowRange, top: shadowRange, bottom: -shadowRange, far: shadowRange * 5 });
    sun.shadow.camera.updateProjectionMatrix();

    // Dimension lines and labels
    const reach = Math.max(width, depth, height);
    const gap = 1 + reach * 0.06;
    const labelSize = 0.8 + reach * 0.05;
    const lineMaterial = new THREE.LineBasicMaterial({ color: INK });
    // A line from one point to another with a short tick across each end.
    const dimension = (axis, from, to, across, text, lift) => {
      const points = [
        from, to,
        from.clone().add(across), from.clone().sub(across),
        to.clone().add(across), to.clone().sub(across),
      ];
      const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), lineMaterial);
      line.userData.axis = axis;
      group.add(line);
      const label = labelSprite(text);
      label.userData.axis = axis;
      label.position.copy(from).add(to).multiplyScalar(0.5).add(lift);
      group.add(label);
    };
    const front = depth / 2;
    const point = (x, y, z) => new THREE.Vector3(x, y, z);
    const tick = 0.2 + reach * 0.012;
    dimension("width", point(-width / 2, 0.02, front + gap), point(width / 2, 0.02, front + gap), point(0, 0, tick), formatFeet(width), point(0, 0, labelSize * 0.9));
    if (!run) dimension("depth", point(width / 2 + gap, 0.02, -depth / 2), point(width / 2 + gap, 0.02, front), point(tick, 0, 0), formatFeet(depth), point(labelSize * 1.3, 0, 0));
    const side = -width / 2 - gap * 0.6;
    dimension("height", point(side, 0, front), point(side, height, front), point(tick, 0, 0), `Height ${formatFeet(height)}`, point(-labelSize * .5, height * .03, 0));

    const personX = side - labelSize * 3.1;
    const person = place(figure(config.person), personX, 0, front + 0.5, group);
    person.userData.axis = "person";
    person.rotation.y = 0.85;
    person.traverse(part => { if (part.isMesh) part.castShadow = true; });
    const personLabel = labelSprite(`Person ${formatFeet(config.person)}`, { muted: true });
    personLabel.userData.axis = "person";
    place(personLabel, personX, config.person + labelSize * 0.8, front + 0.5, group);

    center = new THREE.Vector3(0, height / 2, 0);
    bounds = [];
    for (const x of [-width / 2, width / 2]) for (const y of [0, height]) {
      for (const z of [-front, front]) bounds.push(point(x, y, z));
    }
    group.userData.foot = point(personX, 0, front + .5);
    group.userData.floor = floor;
    return group;
  }

  // Lights the gate and shows its arrows while it's selected.
  function light() {
    if (!handle) return;
    handle.mesh.material.opacity = selected ? 0.28 : 0;
    for (const arrow of handle.arrows) arrow.visible = selected && arrow.userData.canMove;
  }
  function select(on) {
    if (on === selected) return;
    selected = on;
    onSelect?.(on);
    light();
    render();
  }

  function clear(group) {
    group.traverse(object => {
      // Every gate's arrows share one outline.
      if (object.geometry !== arrowShape) object.geometry?.dispose();
      const material = object.material;
      if (!material) return;
      // Pattern clones share one image; label images are their own.
      if (material.map && (object.isSprite || material.isMeshBasicMaterial)) material.map.dispose();
      material.dispose();
    });
    scene.remove(group);
  }

  function update(config, step = 3) {
    stopMotion();
    const changedStage = step !== stage;
    const resizeNeeded = !current || ["width", "depth", "height", "walls"].some(key => current[key] !== config[key]);
    const faceGate = !drag && config.gate !== "none" && current && config.gateWall !== current.gateWall;
    if (changedStage || config.gate === "none" || current?.gateWall !== config.gateWall) select(false);
    stage = step;
    current = drawable(config);
    if (cage) {
      // Keep the angle the visitor chose.
      direction = camera.position.clone().sub(controls.target).normalize();
      clear(cage);
    }
    const entering = [];
    cage = build(current, entering);
    scene.add(cage);
    // Sliding the gate rebuilds the cage under the pointer, so the view holds still.
    if (faceGate) {
      direction.copy(home).applyAxisAngle(new THREE.Vector3(0, 1, 0), TURN[config.gateWall]);
      onView?.(config.gateWall === "front" ? "3d" : "");
    }
    if (!drag && (resizeNeeded || changedStage || faceGate)) frame();
    render();
    if (changedStage) reveal(entering, 0.03);
  }

  // Sliding the gate: press on it, then move along its wall.
  const raycaster = new THREE.Raycaster();
  const aim = event => {
    const edge = canvas.getBoundingClientRect();
    const spot = new THREE.Vector2(((event.clientX - edge.left) / edge.width) * 2 - 1, 1 - ((event.clientY - edge.top) / edge.height) * 2);
    raycaster.setFromCamera(spot, camera);
  };
  const onGate = event => {
    if (!handle || !onGateMove) return false;
    // Edge-on walls (including the plan view) have no usable drag plane.
    if (Math.abs(camera.getWorldDirection(new THREE.Vector3()).dot(new THREE.Vector3(0,0,1).transformDirection(handle.wall.matrixWorld))) < .12) return false;
    aim(event);
    return raycaster.intersectObject(handle.mesh).length > 0;
  };
  // Where the pointer's line of sight meets the gate's wall, in feet along that wall.
  const along = (event, { wallPlane, toWall }) => {
    aim(event);
    const hit = raycaster.ray.intersectPlane(wallPlane, new THREE.Vector3());
    return hit ? hit.applyMatrix4(toWall).x : null;
  };
  function press(event) {
    stopMotion();
    if (event.button > 0 || drag) return;
    // A tap on the gate selects it, and a tap anywhere else lets it go.
    select(onGate(event));
    if (!selected) return;
    const { wall } = handle;
    wall.updateWorldMatrix(true, false);
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(wall.matrixWorld);
    const start = { wallPlane: new THREE.Plane().setFromNormalAndCoplanarPoint(facing, wall.getWorldPosition(new THREE.Vector3())), toWall: wall.matrixWorld.clone().invert() };
    const held = along(event, start);
    if (held === null) return;
    drag = { ...start, held: held - current.gateOffset, pointer: event.pointerId };
    // Turning is off while the gate is held, so the cage doesn't spin.
    controls.enabled = false;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  }
  function move(event) {
    if (!drag) {
      // A mouse selects the gate by pointing at it. A finger has to tap.
      if (event.pointerType !== "mouse" || event.buttons) return;
      select(onGate(event));
      canvas.style.cursor = selected ? "ew-resize" : "";
      return;
    }
    if (event.pointerId !== drag.pointer) return;
    const at = along(event, drag);
    if (at === null) return;
    // Half-foot steps, kept inside the wall.
    const reach = gateReach(current);
    const offset = Math.min(reach, Math.max(-reach, Math.round((at - drag.held) * 2) / 2)) + 0;
    if (offset !== current.gateOffset) onGateMove(offset);
  }
  function release(event) {
    if (!drag || event.pointerId !== drag.pointer) return;
    drag = null;
    controls.enabled = true;
    canvas.style.cursor = selected && event.pointerType === "mouse" ? "ew-resize" : "";
  }
  // Capture runs before the turning controls see the press.
  canvas.addEventListener("pointerdown", press, { capture: true });
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  const leave = event => { if (!drag && event.pointerType === "mouse") select(false); };
  canvas.addEventListener("pointerleave", leave);

  function resize() {
    const { clientWidth, clientHeight } = canvas.parentElement;
    if (!clientWidth || !clientHeight) return;
    renderer.setSize(clientWidth, clientHeight, false);

    if (cage) {
      direction = camera.position.clone().sub(controls.target).normalize();
      frame();
    }
    render();
  }

  controls.addEventListener("change", render);
  controls.addEventListener("start", () => { stopMotion(); select(false); onView?.(""); });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement);
  resize();
  // Labels are drawn with the page's font, so redraw once it has loaded.
  if (document.fonts?.status === "loading") document.fonts.ready.then(() => {
    if (current && stage === 3) update(current, stage);
  });

  return {
    update,
    fit(view = "3d") {
      stopMotion();
      select(false);
      onView?.(view);
      if (view === "front") direction.set(0, 0, 1);
      else if (view === "top") direction.set(0, 1, .00001).normalize();
      else direction.copy(home);
      frame();
      render();
    },
    snapshot() {
      return new Promise(resolve => {
        try {
          // The picture Cal Wire gets shows the gate without its highlight.
          const was = selected;
          select(false);
          render();
          canvas.toBlob(blob => resolve(blob), "image/png");
          select(was);
        } catch {
          resolve(null);
        }
      });
    },
    dispose() {
      stopMotion();
      observer.disconnect();
      canvas.removeEventListener("pointerdown", press, { capture: true });
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointercancel", release);
      canvas.removeEventListener("pointerleave", leave);
      controls.dispose();
      if (cage) clear(cage);
      textures.forEach(texture => texture.dispose());
      renderer.dispose();
    },
  };
}
