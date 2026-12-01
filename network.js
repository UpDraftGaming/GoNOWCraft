class NetworkManager {
  constructor(playerConfig, callbacks) {
    this.config = playerConfig;
    this.callbacks = callbacks;
    this.peer = null;
    this.connections = [];
    this.isHost = playerConfig.mode === 'HOST';
  }

  init() {
    if (this.config.mode === 'SOLO') {
      this.callbacks.onReady(true);
      return;
    }

    if (typeof Peer === 'undefined') {
      alert('Multiplayer library (PeerJS) could not load. Falling back to SOLO mode.');
      this.callbacks.onReady(true);
      return;
    }

    this.peer = new Peer();

    this.peer.on('open', (id) => {
      if (this.isHost) {
        document.getElementById('party-info').style.display = 'block';
        document.getElementById('party-code-display').innerText = id;
        this.callbacks.onReady(true);
      } else {
        const conn = this.peer.connect(this.config.hostId);
        this.connections.push(conn);
        this.setupConnection(conn);

        conn.on('open', () => {
          this.callbacks.onReady(false);
          conn.send({
            type: 'join',
            username: this.config.username,
            color: this.config.skinColor
          });
        });
      }
    });

    this.peer.on('connection', (conn) => {
      this.connections.push(conn);
      this.setupConnection(conn);
    });

    this.peer.on('error', (err) => {
      console.error('PeerJS error:', err);
      alert('Multiplayer Connection Error: ' + err.type);
    });
  }

  setupConnection(conn) {
    conn.on('data', (data) => {
      if (data.type === 'join' && this.isHost) {
        const blocks = this.callbacks.getSerializedWorld();
        conn.send({ type: 'world_sync', blocks });

        this.callbacks.onPlayerJoined(conn.peer, data.username, data.color);
        this.broadcast({
          type: 'player_joined',
          id: conn.peer,
          username: data.username,
          color: data.color
        }, conn.peer);

        const existing = this.callbacks.getExistingPlayers();
        existing.forEach((p) => {
          if (p.id !== conn.peer) {
            conn.send({ type: 'player_joined', id: p.id, username: p.username, color: p.color });
          }
        });
        conn.send({
          type: 'player_joined',
          id: this.peer.id,
          username: this.config.username,
          color: this.config.skinColor
        });
      }

      if (data.type === 'world_sync') {
        this.callbacks.onWorldSync(data.blocks);
      }

      if (data.type === 'player_joined') {
        this.callbacks.onPlayerJoined(data.id, data.username, data.color);
      }

      if (data.type === 'move') {
        this.callbacks.onPlayerMoved(data.id, data.pos, data.yaw, data.username, data.color);
        if (this.isHost) this.broadcast(data, conn.peer);
      }

      if (data.type === 'block_update') {
        this.callbacks.onBlockUpdate(data);
        if (this.isHost) this.broadcast(data, conn.peer);
      }
    });

    conn.on('close', () => {
      this.callbacks.onPlayerLeft(conn.peer);
      this.connections = this.connections.filter((c) => c !== conn);
    });
  }

  broadcast(payload, excludePeerId = null) {
    if (!this.peer) return;
    this.connections.forEach((conn) => {
      if (conn.open && conn.peer !== excludePeerId) {
        conn.send(payload);
      }
    });
  }
}
