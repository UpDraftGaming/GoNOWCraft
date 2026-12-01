const BLOCK_COLORS = {
  grass: 0x4caf50,
  dirt: 0x795548,
  stone: 0x9e9e9e,
  wood: 0x5d4037,
  leaves: 0x2e7d32,
  planks: 0xd7ccc8
};

class VoxelWorld {
  constructor(scene, network) {
    this.scene = scene;
    this.network = network;
    this.worldBlocks = new Map();
    this.remotePlayers = new Map();

    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.edgeGeo = new THREE.EdgesGeometry(this.boxGeo);
    this.edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 });

    this.materials = {};
    for (const [type, hex] of Object.entries(BLOCK_COLORS)) {
      this.materials[type] = new THREE.MeshLambertMaterial({ color: hex });
    }
  }

  buildProceduralWorld() {
    const radius = 16;
    for (let x = -radius; x <= radius; x++) {
      for (let z = -radius; z <= radius; z++) {
        const height = Math.floor(Math.sin(x * 0.18) * 2 + Math.cos(z * 0.18) * 2) + 4;
        for (let y = 0; y <= height; y++) {
          let type = 'stone';
          if (y === height) type = 'grass';
          else if (y >= height - 2) type = 'dirt';
          this.addBlock(x, y, z, type, false);
        }
        if (Math.random() < 0.025 && Math.abs(x) > 3 && Math.abs(z) > 3) {
          this.spawnTree(x, height + 1, z);
        }
      }
    }
  }

  spawnTree(x, y, z) {
    for (let i = 0; i < 4; i++) this.addBlock(x, y + i, z, 'wood', false);
    for (let lx = -1; lx <= 1; lx++) {
      for (let lz = -1; lz <= 1; lz++) {
        for (let ly = 3; ly <= 4; ly++) {
          if (lx === 0 && lz === 0 && ly === 3) continue;
          this.addBlock(x + lx, y + ly, z + lz, 'leaves', false);
        }
      }
    }
  }

  addBlock(x, y, z, type, sync = true) {
    const key = `${x},${y},${z}`;
    if (this.worldBlocks.has(key)) return;

    const mesh = new THREE.Mesh(this.boxGeo, this.materials[type] || this.materials.grass);
    mesh.position.set(x, y, z);
    mesh.userData = { x, y, z, type };

    // Crisp voxel block outline
    const outline = new THREE.LineSegments(this.edgeGeo, this.edgeMat);
    mesh.add(outline);

    this.scene.add(mesh);
    this.worldBlocks.set(key, { type, mesh });

    if (sync && this.network) {
      this.network.broadcast({ type: 'block_update', action: 'add', x, y, z, blockType: type });
    }
  }

  removeBlock(x, y, z, sync = true) {
    const key = `${x},${y},${z}`;
    const block = this.worldBlocks.get(key);
    if (!block || y === 0) return;

    this.scene.remove(block.mesh);
    this.worldBlocks.delete(key);

    if (sync && this.network) {
      this.network.broadcast({ type: 'block_update', action: 'remove', x, y, z });
    }
  }

  hasBlock(x, y, z) {
    return this.worldBlocks.has(`${x},${y},${z}`);
  }

  getBlockMeshes() {
    return Array.from(this.worldBlocks.values()).map((b) => b.mesh);
  }

  getSerializedWorld() {
    const arr = [];
    this.worldBlocks.forEach((val, key) => arr.push([key, val.type]));
    return arr;
  }

  loadSerializedWorld(blocks) {
    blocks.forEach(([key, type]) => {
      const [x, y, z] = key.split(',').map(Number);
      this.addBlock(x, y, z, type, false);
    });
  }

  createNameTagSprite(username) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(0, 10, 256, 44);
    ctx.font = 'bold 28px Arial';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(username, 128, 42);

    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
    sprite.scale.set(2, 0.5, 1);
    sprite.position.set(0, 1.4, 0);
    return sprite;
  }

  spawnRemotePlayer(id, username, color) {
    if (this.remotePlayers.has(id) || id === this.network?.peer?.id) return;

    const group = new THREE.Group();
    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 1.8, 0.6),
      new THREE.MeshLambertMaterial({ color })
    );
    group.add(bodyMesh);
    group.add(this.createNameTagSprite(username));

    this.scene.add(group);
    this.remotePlayers.set(id, { mesh: group, username, color });
  }

  updateRemotePlayer(id, pos, yaw, username, color) {
    if (!this.remotePlayers.has(id)) {
      this.spawnRemotePlayer(id, username, color);
    }
    const rp = this.remotePlayers.get(id);
    if (rp) {
      rp.mesh.position.set(pos.x, pos.y - 0.9, pos.z);
      rp.mesh.rotation.y = yaw;
    }
  }

  removeRemotePlayer(id) {
    const rp = this.remotePlayers.get(id);
    if (rp) {
      this.scene.remove(rp.mesh);
      this.remotePlayers.delete(id);
    }
  }
}
