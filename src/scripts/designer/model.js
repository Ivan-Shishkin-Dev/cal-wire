// Draws the cage as a 3D concept model. One scene unit is one foot.
// Post spacing, gate height and mesh size are for looks only; they aren't
// claims about how Cal Wire builds a panel.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { WALLS, drawable, formatFeet, gateReach, wallLength } from "./config.js";

const PAGE = "#f4f6f8";
const INK = "#102437";
const MUTED = "#5a6979";
const AMBER = "#ffb347";
const STEEL = { galvanized: "#aab4bf", powder: "#1b1f24" };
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

// A person, for scale: a plain figure built from rounded shapes. The parts
// are laid out for 6 ft, in feet from the floor, then sized to the height asked.
export function figure(height = 6) {
  const person = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: "#9aa6b2", roughness: 0.9, metalness: 0 });
  // A rounded limb running from height y0 up to y1.
  const limb = (radius, y0, y1, x = 0) => {
    const part = new THREE.Mesh(new THREE.CapsuleGeometry(radius, y1 - y0 - radius * 2, 6, 16), body);
    part.position.set(x, (y0 + y1) / 2, 0);
    person.add(part);
    return part;
  };
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 16), body);
  head.position.y = 6 - 0.38;
  person.add(head);
  limb(0.15, 4.8, 5.4); // neck
  limb(0.4, 2.9, 5.1).scale.set(1.45, 1, 0.8); // chest and hips
  for (const side of [-1, 1]) {
    limb(0.21, 0, 3.2, side * 0.27); // leg
    limb(0.14, 2.6, 5, side * 0.74).rotation.z = side * 0.05; // arm
  }
  person.scale.setScalar(height / 6);
  return person;
}

export function createModel(canvas, { reducedMotion = false, onGateMove } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAGE);
  scene.add(new THREE.HemisphereLight("#ffffff", "#8a96a3", 2.2));
  const sun = new THREE.DirectionalLight("#ffffff", 1.6);
  sun.position.set(6, 12, 8);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(32, 4 / 3, 0.5, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.rotateSpeed = reducedMotion ? 0.6 : 1;
  let direction = new THREE.Vector3(0.75, 0.5, 1).normalize();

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
  let radius = 10;
  let center = new THREE.Vector3();
  const render = () => renderer.render(scene, camera);

  function frame() {
    const fov = THREE.MathUtils.degToRad(camera.fov);
    // The scene is wider than it is tall, so a canvas narrower than 4:3 backs
    // the camera off to keep the person and the labels in view.
    const tightest = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect * 0.75));
    const distance = radius / Math.sin(tightest / 2);
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(direction, distance);
    controls.minDistance = distance * 0.45;
    controls.maxDistance = distance * 2.2;
    camera.updateProjectionMatrix();
    controls.update();
  }

  function build(config) {
    const group = new THREE.Group();
    handle = null;
    const color = STEEL[config.finish];
    const heavy = config.system === "type-333";
    const thick = heavy ? 0.26 : 0.16;
    const steel = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.3 });
    const amber = new THREE.MeshStandardMaterial({ color: AMBER, roughness: 0.6, metalness: 0.1 });
    const pattern = patternFor(config, color);
    const run = config.walls === 1;
    const width = config.width;
    const depth = run ? 0 : config.depth;
    const height = config.height;

    const box = (w, h, d, material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    const place = (object, x, y, z, parent) => { object.position.set(x, y, z); parent.add(object); return object; };
    // A see-through sheet of mesh from x0 to x1 and y0 to y1.
    const sheet = (x0, x1, y0, y1, parent) => {
      const w = x1 - x0;
      const h = y1 - y0;
      if (w <= 0.05 || h <= 0.05) return;
      const map = pattern.clone();
      map.repeat.set(w / MESH_CELL, h / MESH_CELL);
      const material = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false });
      place(new THREE.Mesh(new THREE.PlaneGeometry(w, h), material), (x0 + x1) / 2, (y0 + y1) / 2, 0, parent);
    };
    const leaf = (w, h) => {
      const part = new THREE.Group();
      place(box(thick, h, thick, amber), 0, h / 2, 0, part);
      place(box(thick, h, thick, amber), w, h / 2, 0, part);
      place(box(w, thick, thick, amber), w / 2, h, 0, part);
      place(box(w, thick, thick, amber), w / 2, 0.2, 0, part);
      sheet(0, w, 0.2, h, part);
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
      }
      place(box(length, thick, thick, steel), 0, height, 0, wall);

      if (!gate) {
        place(box(length, thick, thick, steel), 0, 0.2, 0, wall);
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
          const from = double ? g0 - gateWidth / 2 : g0;
          const to = double ? g1 + gateWidth / 2 : g1 + gateWidth;
          place(box(to - from, thick * 0.8, thick * 0.8, amber), (from + to) / 2, gateTop + thick, out, wall);
        }
      }

      const z = name === "front" || name === "back" ? depth / 2 : width / 2;
      wall.rotation.y = TURN[name];
      wall.position.set(Math.sin(TURN[name]) * z, 0, Math.cos(TURN[name]) * z);
      group.add(wall);
    }

    if (config.ceiling && !run) {
      const top = new THREE.Group();
      sheet(-width / 2, width / 2, -depth / 2, depth / 2, top);
      top.rotation.x = -Math.PI / 2;
      top.position.y = height;
      group.add(top);
    }

    // Floor grid in 1 ft squares
    const span = Math.ceil(Math.max(width, depth) / 2) * 2 + 6;
    const grid = new THREE.GridHelper(span, span, "#b9c3ce", "#d9dfe6");
    group.add(grid);

    // Dimension lines and labels
    const reach = Math.max(width, depth, height);
    const gap = 1 + reach * 0.06;
    const labelSize = 0.8 + reach * 0.05;
    const lineMaterial = new THREE.LineBasicMaterial({ color: INK });
    // A line from one point to another with a short tick across each end.
    const dimension = (from, to, across, text, lift) => {
      const points = [
        from, to,
        from.clone().add(across), from.clone().sub(across),
        to.clone().add(across), to.clone().sub(across),
      ];
      group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), lineMaterial));
      const label = labelSprite(text);
      label.scale.set(labelSize * label.userData.aspect, labelSize, 1);
      label.position.copy(from).add(to).multiplyScalar(0.5).add(lift);
      group.add(label);
    };
    const front = depth / 2;
    const point = (x, y, z) => new THREE.Vector3(x, y, z);
    const tick = 0.2 + reach * 0.012;
    dimension(point(-width / 2, 0.02, front + gap), point(width / 2, 0.02, front + gap), point(0, 0, tick), formatFeet(width), point(0, 0, labelSize * 0.9));
    if (!run) dimension(point(width / 2 + gap, 0.02, -depth / 2), point(width / 2 + gap, 0.02, front), point(tick, 0, 0), formatFeet(depth), point(labelSize * 1.3, 0, 0));
    const side = -width / 2 - gap * 0.6;
    dimension(point(side, 0, front), point(side, height, front), point(tick, 0, 0), formatFeet(height), point(-labelSize * 1.4, 0, 0));

    const frontLabel = labelSprite("Front", { muted: true });
    frontLabel.scale.set(labelSize * 0.8 * frontLabel.userData.aspect, labelSize * 0.8, 1);
    frontLabel.position.set(0, 0.02, front + gap + labelSize * 3);
    group.add(frontLabel);

    const personX = side - labelSize * 3.4;
    place(figure(config.person), personX, 0, front + 0.5, group);
    const personLabel = labelSprite(formatFeet(config.person));
    personLabel.scale.set(labelSize * personLabel.userData.aspect, labelSize, 1);
    place(personLabel, personX, config.person + labelSize * 0.8, front + 0.5, group);

    center = new THREE.Vector3(0, height * 0.32, 0);
    radius = 0.72 * Math.hypot(width / 2 + gap + labelSize * 3, height / 2 + 0.5, depth / 2 + gap + labelSize * 2);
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

  function update(config) {
    current = drawable(config);
    if (cage) {
      // Keep the angle the visitor chose.
      direction = camera.position.clone().sub(controls.target).normalize();
      clear(cage);
    }
    cage = build(current);
    scene.add(cage);
    // Sliding the gate rebuilds the cage under the pointer, so the view holds still.
    if (!drag) frame();
    render();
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
    if (event.button > 0) return;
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
      if (event.pointerType !== "mouse") return;
      select(onGate(event));
      canvas.style.cursor = selected ? "grab" : "";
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
    canvas.style.cursor = selected && event.pointerType === "mouse" ? "grab" : "";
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
    camera.aspect = clientWidth / clientHeight;
    if (cage) {
      direction = camera.position.clone().sub(controls.target).normalize();
      frame();
    }
    render();
  }

  controls.addEventListener("change", render);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement);
  resize();
  // Labels are drawn with the page's font, so redraw once it has loaded.
  document.fonts?.ready.then(() => { if (current) update(current); });

  return {
    update,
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
