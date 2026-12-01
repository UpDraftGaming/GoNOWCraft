const savedData = sessionStorage.getItem('gonowcraft_config');
const config = savedData
  ? JSON.parse(savedData)
  : { username: 'Crafter', skinColor: '#3b82f6', mode: 'SOLO', hostId: '' };

let scene, camera, renderer, network, world;
let isPointerLocked = false;
let isDraggingLook = false;

const player = {
  username: config.username,
  skinColor: config.skinColor,
  pos: new THREE.Vector3(0, 11, 0),
  vel: new THREE.Vector3(0, 0, 0),
  yaw: 0,
  pitch: -0.35, // Angled slightly downward so terrain is immediately in view
  onGround: false,
  selectedBlock: 'grass'
};

document.getElementById('hud-mode').innerText = config.mode;
document.getElementById('party-code-display').addEventListener('click', (e) => {
  navigator.clipboard.writeText(e.target.innerText);
  alert('Party ID copied to clipboard!');
});

function updatePlayerListUI() {
  const listEl = document.getElementById('player-list');
  const names = [`🟢 ${player.username} (You)`];
  if (world) {
    world.remotePlayers.forEach((p) => names.push(`🟢 ${p.username}`));
  }
  listEl.innerHTML = 'Players:<br>' + names.join('<br>');
}

function initEngine() {
  if (typeof THREE === 'undefined') {
    alert('Three.js failed to load. Check your internet connection and refresh.');
    return;
  }

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 20, 65);

  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
  renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.inset = '0';
  renderer.domElement.style.zIndex = '1';
  document.body.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.75);
  dirLight.position.set(30, 50, 20);
  scene.add(dirLight);

  network = new NetworkManager(config, {
    onReady: (shouldGenerateTerrain) => {
      if (shouldGenerateTerrain) {
        world.buildProceduralWorld();
      }
    },
    getSerializedWorld: () => world.getSerializedWorld(),
    getExistingPlayers: () => {
      const list = [];
      world.remotePlayers.forEach((val, id) => list.push({ id, username: val.username, color: val.color }));
      return list;
    },
    onWorldSync: (blocks) => world.loadSerializedWorld(blocks),
    onPlayerJoined: (id, username, color) => {
      world.spawnRemotePlayer(id, username, color);
      updatePlayerListUI();
    },
    onPlayerMoved: (id, pos, yaw, username, color) => {
      world.updateRemotePlayer(id, pos, yaw, username, color);
    },
    onBlockUpdate: (data) => {
      if (data.action === 'add') world.addBlock(data.x, data.y, data.z, data.blockType, false);
      if (data.action === 'remove') world.removeBlock(data.x, data.y, data.z, false);
    },
    onPlayerLeft: (id) => {
      world.removeRemotePlayer(id);
      updatePlayerListUI();
    }
  });

  world = new VoxelWorld(scene, network);
  network.init();

  updatePlayerListUI();
  setupControls();
  animate();
}

const keys = {};
function setupControls() {
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
      const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
      const slots = document.querySelectorAll('.slot');
      slots.forEach((s) => s.classList.remove('selected'));
      slots.item(idx).classList.add('selected');
      player.selectedBlock = slots.item(idx).dataset.block;
    }
  });
  window.addEventListener('keyup', (e) => (keys[e.code] = false));

  document.addEventListener('pointerlockchange', () => {
    isPointerLocked = Boolean(document.pointerLockElement);
  });

  document.addEventListener('mousemove', (e) => {
    if (!isPointerLocked && !isDraggingLook) return;
    player.yaw -= e.movementX * 0.0025;
    player.pitch -= e.movementY * 0.0025;
    player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch));
  });

  window.addEventListener('mouseup', () => {
    isDraggingLook = false;
  });

  window.addEventListener('mousedown', (e) => {
    if (e.target.closest('.panel')) return;

    if (!isPointerLocked) {
      isDraggingLook = true;
      const target = renderer.domElement;
      if (target && target.requestPointerLock) {
        try {
          const p = target.requestPointerLock();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (err) {}
      }
    }

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    raycaster.far = 6;

    const hits = raycaster.intersectObjects(world.getBlockMeshes());
    const hit = hits.at(0);
    if (hit) {
      const { x, y, z } = hit.object.userData;
      if (e.button === 0) {
        world.removeBlock(x, y, z, true);
      } else if (e.button === 2) {
        const nx = x + Math.round(hit.face.normal.x);
        const ny = y + Math.round(hit.face.normal.y);
        const nz = z + Math.round(hit.face.normal.z);
        world.addBlock(nx, ny, nz, player.selectedBlock, true);
      }
    }
  });

  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function checkCollision(px, py, pz) {
  const minX = Math.floor(px - 0.3);
  const maxX = Math.floor(px + 0.3);
  const minY = Math.floor(py - 1.5);
  const maxY = Math.floor(py + 0.2);
  const minZ = Math.floor(pz - 0.3);
  const maxZ = Math.floor(pz + 0.3);

  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (world.hasBlock(x, y, z)) return true;
      }
    }
  }
  return false;
}

function updatePhysics(dt) {
  // Optional Arrow-Key camera turning
  const turnSpeed = 2.0;
  if (keys['ArrowLeft']) player.yaw += turnSpeed * dt;
  if (keys['ArrowRight']) player.yaw -= turnSpeed * dt;
  if (keys['ArrowUp']) player.pitch = Math.min(Math.PI / 2 - 0.05, player.pitch + turnSpeed * dt);
  if (keys['ArrowDown']) player.pitch = Math.max(-Math.PI / 2 + 0.05, player.pitch - turnSpeed * dt);

  const speed = 6.5;
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  const moveDir = new THREE.Vector3();
  if (keys['KeyW']) moveDir.add(forward);
  if (keys['KeyS']) moveDir.sub(forward);
  if (keys['KeyD']) moveDir.add(right);
  if (keys['KeyA']) moveDir.sub(right);
  if (moveDir.lengthSq() > 0) moveDir.normalize();

  player.vel.x = moveDir.x * speed;
  player.vel.z = moveDir.z * speed;

  if (keys['Space'] && player.onGround) {
    player.vel.y = 8.5;
    player.onGround = false;
  }
  player.vel.y -= 22 * dt;

  const nextX = player.pos.x + player.vel.x * dt;
  if (!checkCollision(nextX, player.pos.y, player.pos.z)) player.pos.x = nextX;

  const nextZ = player.pos.z + player.vel.z * dt;
  if (!checkCollision(player.pos.x, player.pos.y, nextZ)) player.pos.z = nextZ;

  const nextY = player.pos.y + player.vel.y * dt;
  if (!checkCollision(player.pos.x, nextY, player.pos.z)) {
    player.pos.y = nextY;
    player.onGround = false;
  } else {
    if (player.vel.y < 0) player.onGround = true;
    player.vel.y = 0;
  }

  if (player.pos.y < -15) {
    player.pos.set(0, 12, 0);
    player.vel.set(0, 0, 0);
  }

  camera.position.copy(player.pos);
  camera.quaternion.setFromEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));

  document.getElementById('hud-coords').innerText =
    `${Math.round(player.pos.x)}, ${Math.round(player.pos.y)}, ${Math.round(player.pos.z)}`;
}

let worldTime = 0;
let lastSyncTime = 0;
let prevTime = performance.now();

function animate() {
  requestAnimationFrame(animate);

  const now = performance.now();
  const dt = Math.min((now - prevTime) / 1000, 0.1);
  prevTime = now;

  updatePhysics(dt);

  worldTime += dt * 0.05;
  const dayFactor = (Math.sin(worldTime) + 1) / 2;
  const skyColor = new THREE.Color().setHSL(0.58, 0.6, 0.15 + dayFactor * 0.5);
  scene.background = skyColor;
  scene.fog.color = skyColor;
  document.getElementById('hud-time').innerText = dayFactor > 0.35 ? '☀️ Day' : '🌙 Night';

  if (network.peer && now - lastSyncTime > 50) {
    lastSyncTime = now;
    network.broadcast({
      type: 'move',
      id: network.peer.id,
      username: player.username,
      color: player.skinColor,
      pos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
      yaw: player.yaw
    });
  }

  renderer.render(scene, camera);
}

initEngine();
