// Draws the cage as a 3D concept model. One scene unit is one foot.
// Post spacing, gate height and mesh size are for looks only; they aren't
// claims about how Cal Wire builds a panel.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { wallFrame, postExample } from "./frame.js";
import { travelNote } from "./placement.js";
import { resting, leafPose } from "./motion.js";
import { WALLS, gateList, drawable, formatFeet, gateReach, wallLength } from "./config.js";

const PAGE = "#eff3f7";
const INK = "#102437";
const MUTED = "#5a6979";
const AMBER = "#ffb347";
const STEEL = { galvanized: "#8396a8", powder: "#1b1f24" };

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

export function createModel(canvas, { reducedMotion = false, onGateMove, onGatePress, onView, onSelect } = {}) {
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
  const handles = new Map();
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
    // Dimension lines follow the near edges of the floor as the visitor
    // orbits. Keep height on the projected left silhouette, never through
    // the middle of an opening on the far wall.
    const nearX = look.x > 1e-5 ? -1 : 1;
    const nearZ = look.z > 1e-5 ? -1 : 1;
    const left = new THREE.Vector3(look.z,0,-look.x).normalize();
    const {halfWidth,front,gap,labelSize} = cage.userData.measure;
    const area = new THREE.Box3();
    for (const point of bounds) area.expandByPoint(point.clone().applyMatrix4(camera.matrixWorldInverse));
    if (!overhead) area.expandByPoint(cage.userData.foot.clone().applyMatrix4(camera.matrixWorldInverse));
    cage.userData.floor.visible = !overhead;
    for (const part of cage.children) {
      const axis = part.userData.axis;
      if (!axis) continue;
      part.visible = visible[axis];
      if (axis === "width") {
        if (part.isSprite) part.position.z = nearZ * Math.abs(part.position.z);
        else part.scale.z = nearZ;
      } else if (axis === "depth") {
        if (part.isSprite) part.position.x = nearX * Math.abs(part.position.x);
        else part.scale.x = nearX;
      } else if (axis === "height") {
        part.position.set(-nearZ*halfWidth,part.position.y,nearX*front);
        part.position.addScaledVector(left,gap*.75 + (part.isSprite ? labelSize*.7 : 0));
        if (!part.isSprite) part.rotation.y = Math.atan2(-left.z,left.x);
      }
      if (part.visible && part.isSprite) area.expandByPoint(part.position.clone().applyMatrix4(camera.matrixWorldInverse));
    }
    // Allow the entire outward sweep to stay in frame, even at a corner.
    for (const handle of handles.values()) {
      if (handle.gate.gate.includes("sliding") || handle.fraction <= resting(handle.gate)) continue;
      for (const part of handle.leaves) {
        const leafWidth = handle.gate.gateWidth / handle.leaves.length;
        for (const y of [0, handle.gateTop]) {
          const endpoint = part.localToWorld(new THREE.Vector3(leafWidth,y,0));
          area.expandByPoint(endpoint.applyMatrix4(camera.matrixWorldInverse));
        }
      }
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
    const placed = [];
    for (const sprite of cage.children) {
      if (!sprite.isSprite || !sprite.visible) continue;
      sprite.scale.set(size * sprite.userData.aspect, size, 1);
      // Keep the length label below the sill in straight elevations.
      sprite.center.y = flat && ["width","depth"].includes(sprite.userData.axis) ? 1.28 : .5;
      const point = sprite.position.clone().project(camera);
      const label = { x: point.x * w / 2, y: point.y * h / 2, width: sprite.userData.aspect * (compact ? 18 : 28) };
      const line = compact ? 18 : 28;
      for (const previous of placed) {
        if (Math.abs(label.x - previous.x) < (label.width + previous.width) / 2 && Math.abs(label.y - previous.y) < line) {
          const lift = previous.y + line - label.y;
          sprite.center.y -= lift / line;
          label.y += lift;
        }
      }
      placed.push(label);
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

  // Orbit the real camera along the shortest arc. Interrupting with a
  // pointer or another request leaves it exactly where the viewer saw it.
  function lookAtDirection(target) {
    stopMotion();
    select(false);
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const to = new THREE.Spherical().setFromVector3(target);
    const delta = to.theta - from.theta;
    const yaw = Math.atan2(Math.sin(delta), Math.cos(delta));
    const pitch = to.phi - from.phi;
    const start = performance.now();
    const duration = reducedMotion ? 0 : Math.min(360, Math.hypot(yaw,pitch) * 165);
    stopMotion = () => {
      cancelAnimationFrame(animation);
      stopMotion = () => {};
    };
    function tick(now) {
      const elapsed = Math.max(0,now-start);
      const progress = duration < 40 ? 1 : Math.min(1,elapsed/duration);
      const t = progress * progress * (3 - 2 * progress);
      direction.setFromSphericalCoords(1,from.phi + pitch*t,from.theta + yaw*t);
      frame();
      if (progress < 1) animation = requestAnimationFrame(tick);
      else { stopMotion = () => {}; render(); }
    }
    tick(start);
  }

  function build(config, entering) {
    const frameOnly = stage === 0;
    const group = new THREE.Group();
    handles.clear();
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
    const example = postExample(height);
    // Neutral styling for sizes without a verified example.
    const postWidth = example ? example[0] / 12 : thick;
    // Keep the taller silhouette above the 15 ft example without
    // assigning an unconfirmed post size to those designs.
    const postDepth = example ? example[1] / 12 : height > 15 ? Math.max(thick, 4/12) : thick;

    const box = (w, h, d, material) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      part.castShadow = true;
      return part;
    };
    const place = (object, x, y, z, parent) => { object.position.set(x, y, z); parent.add(object); return object; };
    // Batch fixed steel and foot plates per wall. Gate leaves stay separate
    // for animation. One draw call per material even on a 60 ft wall.
    function batch(parts, material, parent) {
      if (!parts.length) return;
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, parts.length);
      const transform = new THREE.Matrix4();
      parts.forEach(([x,y,w,h,d],i) => mesh.setMatrixAt(i,transform.makeScale(w,h,d).setPosition(x,y,0)));
      mesh.castShadow = true;
      parent.add(mesh);
    }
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
    const leaf = (w, h, sliding) => {
      const part = new THREE.Group();
      place(box(thick, h, thick, amber), 0, h / 2, 0, part);
      place(box(thick, h, thick, amber), w, h / 2, 0, part);
      place(box(w, thick, thick, amber), w / 2, h, 0, part);
      place(box(w, thick, thick, amber), w / 2, 0.2, 0, part);
      sheet(0, w, 0.2, h, part);
      // Give the movable edge a visible handle, even seen through the mesh.
      place(box(0.11, 0.9, 0.34, hardware), w - 0.28, 3.3, 0, part);
      if (!sliding) for (const y of [1, h - 1]) place(box(0.28, 0.36, 0.28, hardware), 0, y, 0, part);
      if (stage === 2) entering.push(part);
      return part;
    };

    for (const name of WALLS[config.walls]) {
      const wall = new THREE.Group();
      const length = wallLength(config, name);
      const half = length / 2;
      const gate = gateList(config).find(item => item.gateWall === name);
      const gateWidth = gate ? gate.gateWidth : 0;
      const middle = gate ? gate.gateOffset : 0;
      const { gateTop, left:g0, right:g1, spans, rails, posts, middle:railY } = wallFrame(length, height, gate);
      const frame = [[0,height,length,thick,thick]];
      for (const x of posts) frame.push([x,height/2,postWidth,height,postDepth]);
      batch(posts.map(x => [x,.04,.42,.075,.42]),hardware,wall);
      for (const [a,b] of spans) {
        sheet(a,b,.2,height,wall);
        if (frameOnly) place(box(b-a,thick,thick,amber),(a+b)/2,.2,0,wall);
        else frame.push([(a+b)/2,.2,b-a,thick,thick]);
      }
      for (const [a,b] of rails) frame.push([(a+b)/2,railY,b-a,thick*.7,thick*.8]);
      batch(frame,steel,wall);
      if (gate) {
        if (height > gateTop + 0.4) {
          place(box(gateWidth, thick, thick, steel), middle, gateTop + 0.1, 0, wall);
          sheet(g0, g1, gateTop + 0.1, height, wall);
        }

        const sliding = gate.gate.includes("sliding");
        const double = gate.gate.startsWith("double");
        const out = sliding ? (postDepth + thick) / 2 + thick * .6 : 0;
        const leaves = Array.from({length:double ? 2 : 1}, () =>
          place(leaf(gateWidth / (double ? 2 : 1), gateTop, sliding), 0, 0, out, wall));
        const pose = fraction => {
          for (const [i,part] of leaves.entries()) {
            const {x,yaw} = leafPose(gate,i,fraction);
            part.position.x = x;
            part.rotation.y = yaw;
          }
        };
        pose(resting(gate));
        // The pointer takes hold of this sheet over the opening. It can't be
        // seen until the gate is selected, when it lights up.
        const grip = new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
        // An arrow on each side shows which ways the gate can still slide.
        const reachNow = gateReach({ ...config, ...gate });
        const mark = 0.9 + Math.max(width, depth, height) * 0.04;
        const arrows = [-1, 1].map(way => {
          const arrow = new THREE.Mesh(arrowShape, new THREE.MeshBasicMaterial({ color: AMBER, side: THREE.DoubleSide }));
          arrow.scale.set(way * mark, mark, 1);
          arrow.userData.canMove = way * middle < reachNow - 0.01;
          return place(arrow, middle + way * (gateWidth / 2 + mark * 0.75), gateTop / 2, thick * 2.4, wall);
        });
        handles.set(name, { gate, gateTop, pose, fraction:resting(gate), leaves, mesh: place(new THREE.Mesh(new THREE.PlaneGeometry(gateWidth, gateTop), grip), middle, gateTop / 2, 0, wall), wall, arrows });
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
    group.userData.measure = {halfWidth:width/2,front,gap,labelSize};
    dimension("height", point(0, 0, 0), point(0, height, 0), point(tick, 0, 0), `Height ${formatFeet(height)}`, point(0, height * .03, 0));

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
    for (const [name, handle] of handles) {
      handle.mesh.material.opacity = selected === name ? 0.28 : 0;
      for (const arrow of handle.arrows) arrow.visible = selected === name && arrow.userData.canMove;
    }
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
      if (object.isInstancedMesh) object.dispose();
      if (object.geometry !== arrowShape) object.geometry?.dispose();
      const material = object.material;
      if (!material) return;
      // Pattern clones share one image; label images are their own.
      if (material.map && (object.isSprite || material.isMeshBasicMaterial)) material.map.dispose();
      material.dispose();
    });
    scene.remove(group);
  }

  // Motion is visual only. It is independent of the camera, and never
  // changes the configuration, the saved design or the quote snapshot.
  let leafAnimation;
  function operate({action,walls}) {
    cancelAnimationFrame(leafAnimation);
    select(false);
    const targets = walls.map(w => handles.get(w)).filter(Boolean);
    const from = targets.map(handle => handle.fraction);
    const to = action === "open" ? 1 : 0;
    const start = performance.now();
    const duration = reducedMotion ? 0 : 760;
    function tick(now) {
      const t = duration ? Math.min(1,Math.max(0,(now-start)/duration)) : 1;
      const progress = t*t*(3-2*t);
      for (const [i,handle] of targets.entries()) {
        handle.fraction = from[i] + (to-from[i])*progress;
        handle.pose(handle.fraction);
      }
      render();
      if (t < 1) leafAnimation = requestAnimationFrame(tick);
    }
    tick(start);
  }

  let readOnly = false;
  function update(config, step = 3, options = {}) {
    cancelAnimationFrame(leafAnimation);
    readOnly = !!options.readOnly;
    stopMotion();
    const changedStage = step !== stage;
    const resizeNeeded = !current || ["width", "depth", "height", "walls"].some(key => current[key] !== config[key]);
    const previous = current ? gateList(current) : [];
    const faceGate = !options.retainAngle && !drag && current && gateList(config).find((gate, i) => previous[i]?.gateWall !== gate.gateWall);
    if (readOnly || changedStage || config.gate === "none" || faceGate || !gateList(config).some(g => g.gateWall === selected)) select(false);
    stage = step;
    current = drawable(config);
    if (cage) {
      // Keep the angle the visitor chose.
      direction = camera.position.clone().sub(controls.target).normalize();
      clear(cage);
    }
    // Keep open/closed demonstrations through a resize, unless the gate
    // was replaced or a new track conflict prevents opening it.
    const poses = new Map();
    if (!changedStage && !drag && options.retainAngle && !readOnly) {
      for (const [wall,handle] of handles) poses.set(wall,{type:handle.gate.gate,fraction:handle.fraction});
    }
    const entering = [];
    cage = build(current, entering);
    for (const [wall,handle] of handles) {
      const pose = poses.get(wall);
      if (pose?.type !== handle.gate.gate || (pose.fraction !== 0 && pose.fraction !== 1)) continue;
      if (pose.fraction && travelNote({...current,...handle.gate})) continue;
      handle.fraction = pose.fraction;
      handle.pose(handle.fraction);
    }
    scene.add(cage);
    // Sliding the gate rebuilds the cage under the pointer, so the view holds still.
    if (faceGate) {
      direction.copy(home).applyAxisAngle(new THREE.Vector3(0, 1, 0), TURN[faceGate.gateWall]);
      onView?.(faceGate.gateWall === "front" ? "3d" : "");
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
    if (readOnly || !handles.size || !onGateMove) return false;
    aim(event);
    const meshes = [];
    for (const [name, { wall, mesh }] of handles) {
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(wall.matrixWorld);
      if (Math.abs(raycaster.ray.direction.dot(normal)) < .12) continue;
      mesh.userData.gateWall = name;
      meshes.push(mesh);
    }
    return raycaster.intersectObjects(meshes, false)[0]?.object.userData.gateWall ?? false;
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
    onGatePress?.(selected);
    const { wall, gate } = handles.get(selected);
    wall.updateWorldMatrix(true, false);
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(wall.matrixWorld);
    const start = { wallPlane: new THREE.Plane().setFromNormalAndCoplanarPoint(facing, wall.getWorldPosition(new THREE.Vector3())), toWall: wall.matrixWorld.clone().invert() };
    const held = along(event, start);
    if (held === null) return;
    drag = { ...start, name: selected, held: held - gate.gateOffset, pointer: event.pointerId };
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
    const gate = handles.get(drag.name)?.gate;
    if (!gate) return;
    const reach = gateReach({ ...current, ...gate });
    const offset = Math.min(reach, Math.max(-reach, Math.round((at - drag.held) * 2) / 2)) + 0;
    if (offset !== gate.gateOffset) onGateMove(offset, drag.name);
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
    if (current && stage === 3) update(current, stage, {readOnly,retainAngle:true});
  });

  return {
    update,
    operate,
    context() {
      const look = camera.getWorldDirection(new THREE.Vector3());
      const visibleWalls = WALLS[current.walls].filter(w => look.x * Math.sin(TURN[w]) + look.z * Math.cos(TURN[w]) < -.1);
      // The worker stays at the front-left corner. It touches the left
      // end of the front wall and the right end of the left wall.
      const side = visibleWalls.includes("left") && !visibleWalls.includes("front");
      return { visibleWalls, openWalls:[...handles].filter(([,h])=>h.fraction > .99).map(([w])=>w), byPerson: side ? { gateWall: "left", position: "right" } : { gateWall: "front", position: "left" } };
    },
    face(wall) {
      onView?.(wall === "front" ? "3d" : "");
      lookAtDirection(home.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), TURN[wall]));
    },
    fit(view = "3d") {
      onView?.(view);
      if (view === "top") lookAtDirection(new THREE.Vector3(0, 1, .00001));
      else if (Object.hasOwn(TURN,view)) lookAtDirection(new THREE.Vector3(Math.sin(TURN[view]),0,Math.cos(TURN[view])));
      else lookAtDirection(home);
    },
    snapshot() {
      return new Promise(resolve => {
        try {
          // The picture Cal Wire gets shows the gate without its highlight.
          const was = selected;
          select(false);
          const fractions = new Map([...handles.values()].map(h => [h,h.fraction]));
          try {
            for (const h of fractions.keys()) { h.fraction = resting(h.gate); h.pose(h.fraction); }
            render();
            canvas.toBlob(blob => resolve(blob), "image/png");
          } finally {
            for (const [h,fraction] of fractions) { h.fraction = fraction; h.pose(fraction); }
            select(was);
            render();
          }
        } catch {
          resolve(null);
        }
      });
    },
    dispose() {
      cancelAnimationFrame(leafAnimation);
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
