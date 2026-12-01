let selectedSkin = '#3b82f6';

const skinBtns = document.querySelectorAll('.skin-btn');
skinBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    skinBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedSkin = btn.dataset.color;
  });
});

function launchGame(mode, hostId = '') {
  const rawName = document.getElementById('username-input').value.trim();
  const username = rawName || 'Crafter_' + Math.floor(Math.random() * 1000);

  const config = {
    username,
    skinColor: selectedSkin,
    mode, // 'SOLO' | 'HOST' | 'CLIENT'
    hostId
  };

  sessionStorage.setItem('gonowcraft_config', JSON.stringify(config));
  window.location.href = 'play.html';
}

document.getElementById('btn-play-solo').addEventListener('click', () => {
  launchGame('SOLO');
});

document.getElementById('btn-host-party').addEventListener('click', () => {
  launchGame('HOST');
});

document.getElementById('btn-join-party').addEventListener('click', () => {
  const hostId = document.getElementById('join-id-input').value.trim();
  if (!hostId) {
    document.getElementById('status-msg').innerText = 'Please paste a valid Host Party ID first.';
    return;
  }
  launchGame('CLIENT', hostId);
});
