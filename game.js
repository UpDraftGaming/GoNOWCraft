window.addEventListener('DOMContentLoaded', () => {
  const savedData = sessionStorage.getItem('gonowcraft_config');
  const config = savedData
    ? JSON.parse(savedData)
    : { username: 'Crafter', skinColor: '#3b82f6', mode: 'SOLO', hostId: '' };

  if (typeof THREE === 'undefined') {
    document.body.innerHTML = '<h2 style="color:white;padding:20px;">Erreur: Three.js n\'a pas pu charger. Vérifie ta connexion internet.</h2>';
    return;
  }

  const canvas = document.getElementById('game-canvas');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 15, 60);

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false });
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(25, 50, 25);
  scene.add(dirLight);

  const player = {
    username: config.username,
    skinColor: config.skinColor,
    pos: new THREE.Vector3(0, 10, 5),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    pitch: -0.3,
    onGround: false,
    selectedBlock: 'grass'
  };

  let isPointerLocked = false;
  let isDragging = false;

  document.getElementById('hud-mode').innerText = config.mode;
  document.getElementById('party-code-display').addEventListener('click', (e) => {
    navigator.clipboard.writeText(e.target.innerText);
    alert('Party ID copié !');
  });

  function updatePlayerListUI() {
    const listEl = document.getElementById('player-list');
    const names = [`🟢 ${player.username} (Toi)`];
    if (world) {
      world.remotePlayers.forEach((p) => names.push(`🟢 ${p.username}`));
    }
    listEl.innerHTML = 'Joueurs :<br>' + names.join('<br>');
  }

  let world;
  const network = new NetworkManager(config, {
    onReady: (shouldGenerateTerrain) => {
      if (shouldGenerateTerrain) world.buildProceduralWorld();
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

  // --- CONTRÔLES ---
  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
      const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
      const slots = document.querySelectorAll('.slot');
      slots.forEach((s) => s.classList.remove('selected'));
      if (slots[idx]) {
        slots[idx].classList.add('selected');
        player.selectedBlock = slots[idx].dataset.block;
      }
    }
  });
  window.addEventListener('keyup', (e) => (keys[e.code] = false));

  document.addEventListener('pointerlockchange', () => {
    isPointerLocked = document.pointerLockElement === canvas;
  });

  document.addEventListener('mousemove', (e) => {
    if (!isPointerLocked && !isDragging) return;
    player.yaw -= e.movementX * 0.003;
    player.pitch -= e.movementY * 0.003;
    player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch));
  });

  window.addEventListener('mouseup', () => (isDragging = false));

  canvas.addEventListener('mousedown', (e) => {
    isDragging = true;
    if (!isPointerLocked && canvas.requestPointerLock) {
      try { canvas.requestPointerLock(); } catch (err) {}
    }

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    raycaster.far = 7;

    const hits = raycaster.intersectObjects(world.getBlockMeshes());
    if (hits.length > 0) {
      const hit = hits[0];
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

  // --- PHYSIQUE ---
  function checkCollision(px, py, pz) {
    for (let x = Math.floor(px - 0.3); x <= Math.floor(px + 0.3); x++) {
      for (let y = Math.floor(py - 1.5); y <= Math.floor(py + 0.2); y++) {
        for (let z = Math.floor(pz - 0.3); z <= Math.floor(pz + 0.3); z++) {
          if (world.hasBlock(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  let worldTime = 0;
  let lastSyncTime = 0;
  let prevTime = performance.now();

  function animate() {
    requestAnimationFrame(animate);
    const now = performance.now();
    const dt = Math.min((now - prevTime) / 1000, 0.1);
    prevTime = now;

    // Rotation caméra aux flèches en plus de la souris
    if (keys['ArrowLeft']) player.yaw += 2.2 * dt;
    if (keys['ArrowRight']) player.yaw -= 2.2 * dt;
    if (keys['ArrowUp']) player.pitch = Math.min(1.4, player.pitch + 1.8 * dt);
    if (keys['ArrowDown']) player.pitch = Math.max(-1.4, player.pitch - 1.8 * dt);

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

    if (!checkCollision(player.pos.x + player.vel.x * dt, player.pos.y, player.pos.z)) {
      player.pos.x += player.vel.x * dt;
    }
    if (!checkCollision(player.pos.x, player.pos.y, player.pos.z + player.vel.z * dt)) {
      player.pos.z += player.vel.z * dt;
    }
    if (!checkCollision(player.pos.x, player.pos.y + player.vel.y * dt, player.pos.z)) {
      player.pos.y += player.vel.y * dt;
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

    worldTime += dt * 0.04;
    const dayFactor = (Math.sin(worldTime) + 1) / 2;
    const skyColor = new THREE.Color().setHSL(0.58, 0.6, 0.15 + dayFactor * 0.5);
    scene.background = skyColor;
    scene.fog.color = skyColor;
    document.getElementById('hud-time').innerText = dayFactor > 0.35 ? '☀️ Jour' : '🌙 Nuit';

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

  animate();
});
