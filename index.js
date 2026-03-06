import * as THREE from "https://esm.sh/three@0.183.2";
import { OrbitControls } from "https://esm.sh/three@0.183.2/examples/jsm/controls/OrbitControls";
import { Line2 } from "https://esm.sh/three@0.183.2/examples/jsm/lines/Line2";
import { LineMaterial } from "https://esm.sh/three@0.183.2/examples/jsm/lines/LineMaterial";
import { LineGeometry } from "https://esm.sh/three@0.183.2/examples/jsm/lines/LineGeometry";

function render({ model, el }) {
  const width = el.clientWidth;
  const height = 600;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x222222);
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 2000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(width, height);
  el.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.zoomToCursor = true;

  // Get mesh data from the model
  const vertices = new Float32Array(model.get("vertices"));
  const faces = new Uint32Array(model.get("faces"));
  const triToCell = model.get("tri_to_cell");
  const numTriangles = faces.length / 3;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex(new THREE.BufferAttribute(faces, 1));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    color: 0x2194ce,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  // Wireframe overlay
  const wireframe = new THREE.WireframeGeometry(geometry);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x000000, opacity: 0.15, transparent: true });
  scene.add(new THREE.LineSegments(wireframe, lineMat));

  // Lighting — attached to camera so it follows the view
  scene.add(new THREE.AmbientLight(0xffffff, 0.4));
  const headLight = new THREE.DirectionalLight(0xffffff, 0.8);
  camera.add(headLight);
  scene.add(camera);

  // Fit camera to mesh bounding box
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const center = new THREE.Vector3();
  box.getCenter(center);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z);
  const initialTarget = center.clone();
  const initialPosition = new THREE.Vector3(center.x + maxDim * 0.8, center.y + maxDim * 0.6, center.z + maxDim * 1.2);
  controls.target.copy(initialTarget);
  camera.position.copy(initialPosition);
  controls.update();

  // Reset camera button
  const resetBtn = document.createElement("button");
  resetBtn.textContent = "Reset Camera";
  Object.assign(resetBtn.style, {
    position: "absolute", top: "10px", right: "10px",
    padding: "6px 12px", cursor: "pointer",
    background: "#444", color: "#fff", border: "none", borderRadius: "4px",
    fontSize: "13px",
  });
  resetBtn.addEventListener("click", () => {
    controls.target.copy(initialTarget);
    camera.position.copy(initialPosition);
    controls.update();
  });
  el.style.position = "relative";
  el.appendChild(resetBtn);

  // Highlight outline for selected cell
  let outlineGroup = null;
  const outlineMaterial = new LineMaterial({
    color: 0xff4444,
    linewidth: 4, // px
    resolution: new THREE.Vector2(width, height),
  });

  function highlightCell(cellId) {
    // Remove old outline
    if (outlineGroup) {
      scene.remove(outlineGroup);
      outlineGroup = null;
    }
    if (cellId < 0) return;

    outlineGroup = new THREE.Group();

    // Collect all edges for triangles belonging to this cell
    const indexAttr = geometry.getIndex();
    for (let t = 0; t < numTriangles; t++) {
      if (triToCell[t] !== cellId) continue;
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);
      const p0 = [vertices[i0 * 3], vertices[i0 * 3 + 1], vertices[i0 * 3 + 2]];
      const p1 = [vertices[i1 * 3], vertices[i1 * 3 + 1], vertices[i1 * 3 + 2]];
      const p2 = [vertices[i2 * 3], vertices[i2 * 3 + 1], vertices[i2 * 3 + 2]];

      // Draw each edge as a fat line
      for (const [a, b] of [[p0, p1], [p1, p2], [p2, p0]]) {
        const lineGeo = new LineGeometry();
        lineGeo.setPositions([...a, ...b]);
        outlineGroup.add(new Line2(lineGeo, outlineMaterial));
      }
    }

    scene.add(outlineGroup);
  }

  // Cell picking via raycasting
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let mouseDownPos = null;

  renderer.domElement.addEventListener("pointerdown", (e) => {
    mouseDownPos = { x: e.clientX, y: e.clientY };
  });

  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!mouseDownPos) return;
    const dx = e.clientX - mouseDownPos.x;
    const dy = e.clientY - mouseDownPos.y;
    if (dx * dx + dy * dy > 9) return;

    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObject(mesh);

    if (hits.length > 0) {
      const triIndex = hits[0].faceIndex;
      const cellId = triToCell[triIndex];
      highlightCell(cellId);
      model.set("cell_index", cellId);
      model.save_changes();
    } else {
      highlightCell(-1);
      model.set("cell_index", -1);
      model.save_changes();
    }
  });

  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();
}

// the timeout is needed to render in vscode see discussion here https://github.com/manzt/anywidget/issues/904#issuecomment-3518162092
export default { render: (ctx) => setTimeout(() => render(ctx), 0) };
