const API = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const EXPECTED_PARTICIPANTS = 19;
const WHEEL_COLORS = ['#a83b3b', '#f0dcae', '#1b4936', '#d7b66d'];
const $ = (id) => document.getElementById(id);

let token = null;
let spinning = false;
let wheelNames = [];
let wheelRotation = 0;

// Background Christmas music: autoplay is attempted, with a user-interaction fallback.
const backgroundMusic = $('backgroundMusic');
const musicButton = $('musicButton');

if (backgroundMusic) {
  backgroundMusic.volume = 0.35;
  backgroundMusic.loop = true;
}

function updateMusicButton() {
  if (!musicButton || !backgroundMusic) return;
  const playing = !backgroundMusic.paused;
  musicButton.textContent = playing ? 'Ⅱ  PAUSE CHRISTMAS MUSIC' : '♫  PLAY CHRISTMAS MUSIC';
  musicButton.setAttribute('aria-pressed', String(playing));
}

async function startBackgroundMusic() {
  if (!backgroundMusic) return;
  if (backgroundMusic.paused) {
    try {
      await backgroundMusic.play();
    } catch {
      // Most browsers require a user gesture before audio can start.
    }
  }
  updateMusicButton();
}

startBackgroundMusic();
document.addEventListener('click', (event) => {
  if (!musicButton?.contains(event.target)) startBackgroundMusic();
}, { once: true });
document.addEventListener('keydown', startBackgroundMusic, { once: true });

if (musicButton && backgroundMusic) {
  musicButton.addEventListener('click', async () => {
    if (backgroundMusic.paused) {
      await startBackgroundMusic();
    } else {
      backgroundMusic.pause();
      updateMusicButton();
    }
  });
}

function createWheelGradient(count) {
  const sliceAngle = 360 / count;
  const stops = [];
  for (let index = 0; index < count; index += 1) {
    const start = index * sliceAngle;
    const end = (index + 1) * sliceAngle;
    stops.push(`${WHEEL_COLORS[index % WHEEL_COLORS.length]} ${start}deg ${end}deg`);
  }
  // Center the first color slice on the first name, which starts at 12 o'clock.
  return `conic-gradient(from ${-sliceAngle / 2}deg, ${stops.join(', ')})`;
}

// Render the same name order used by the spin calculations, with equal-sized slices.
function renderWheelNames(names) {
  if (!Array.isArray(names) || names.length !== EXPECTED_PARTICIPANTS) {
    throw new Error(`The wheel must contain exactly ${EXPECTED_PARTICIPANTS} participants. Please contact the organiser.`);
  }

  const normalizedNames = names.map((name) => String(name).trim().toLowerCase());
  if (normalizedNames.some((name) => !name) || new Set(normalizedNames).size !== EXPECTED_PARTICIPANTS) {
    throw new Error('The wheel contains an empty or duplicate participant name. Please contact the organiser.');
  }

  wheelNames = names.slice();
  const wheel = $('wheel');
  const layer = $('wheelNames');
  layer.replaceChildren();
  wheel.style.background = createWheelGradient(wheelNames.length);

  const wheelSize = wheel.getBoundingClientRect().width || 350;
  const labelRadius = wheelSize * 0.43;
  const sliceAngle = 360 / wheelNames.length;

  wheelNames.forEach((name, index) => {
    const label = document.createElement('span');
    label.className = 'wheel-name';
    label.textContent = name;
    label.title = name;
    label.style.transform = `rotate(${sliceAngle * index}deg) translateY(-${labelRadius}px) rotate(90deg)`;
    layer.appendChild(label);
  });

  $('wheelNote').textContent = `${wheelNames.length} names · one magical reveal`;
}

// Login and load the independently shuffled wheel names.
$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('loginMessage').textContent = '';
  const button = $('loginForm').querySelector('button');
  button.disabled = true;

  try {
    const response = await fetch(`${API}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: $('email').value,
        passcode: $('passcode').value
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Login failed.');

    token = data.token;
    const wheelResponse = await fetch(`${API}/api/wheel-names`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const wheelData = await wheelResponse.json();
    if (!wheelResponse.ok) throw new Error(wheelData.error || 'Could not load the wheel.');

    $('loginPanel').classList.add('hidden');
    $('wheelPanel').classList.remove('hidden');
    renderWheelNames(wheelData.names);

    wheelRotation = 0;
    $('wheel').style.transform = 'rotate(0deg)';
    $('welcomeName').textContent = `WELCOME, ${data.name.toUpperCase()}`;
  } catch (error) {
    token = null;
    $('loginMessage').textContent = error.message;
    $('wheelPanel').classList.add('hidden');
    $('loginPanel').classList.remove('hidden');
  } finally {
    button.disabled = false;
  }
});

// Restrict passcodes to six hexadecimal characters.
$('passcode').addEventListener('input', () => {
  $('passcode').value = $('passcode').value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6);
});

// Spin to the logged-in participant's already-saved recipient; the wheel never redraws assignments.
$('spinButton').addEventListener('click', async () => {
  if (spinning || !token) return;

  spinning = true;
  $('spinButton').disabled = true;
  $('spinMessage').textContent = '';
  $('result').classList.add('hidden');

  try {
    const response = await fetch(`${API}/api/reveal`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not reveal your recipient.');

    const recipientIndex = wheelNames.findIndex(
      (name) => String(name).trim().toLowerCase() === String(data.recipient).trim().toLowerCase()
    );
    if (recipientIndex < 0) {
      throw new Error('Your assigned recipient is not present on the wheel. Please contact the organiser.');
    }

    const wheel = $('wheel');
    const sliceAngle = 360 / wheelNames.length;
    const targetAngle = recipientIndex * sliceAngle;
    const currentAngle = ((wheelRotation % 360) + 360) % 360;
    const alignment = (360 - targetAngle - currentAngle + 360) % 360;
    const extraTurns = 5 + Math.floor(Math.random() * 3);
    wheelRotation += extraTurns * 360 + alignment;
    wheel.style.transform = `rotate(${wheelRotation}deg)`;

    await new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(fallback);
        resolve();
      };
      const fallback = setTimeout(finish, 5500);
      wheel.addEventListener('transitionend', finish, { once: true });
    });

    $('recipientName').textContent = data.recipient;
    $('result').classList.remove('hidden');
  } catch (error) {
    $('spinMessage').textContent = error.message;
  } finally {
    spinning = false;
    $('spinButton').disabled = false;
  }
});

// Sign out without changing the saved draw.
$('logoutButton').addEventListener('click', () => {
  token = null;
  wheelRotation = 0;
  wheelNames = [];
  $('wheel').style.transform = 'rotate(0deg)';
  $('wheelNames').replaceChildren();
  $('result').classList.add('hidden');
  $('spinMessage').textContent = '';
  $('passcode').value = '';
  $('wheelPanel').classList.add('hidden');
  $('loginPanel').classList.remove('hidden');
});
