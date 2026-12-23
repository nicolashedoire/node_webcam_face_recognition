import { createTracker } from './tracker.js';

const MAX_SIDE = 640;
const JPEG_QUALITY = 0.7;
const MIN_INTERVAL_MS = 100;
const IDENTIFY_INTERVAL_MS = 1000;
const REPLY_TIMEOUT_MS = 5000;
const ENROLL_SHOTS = 3;
const ENROLL_DELAY_MS = 600;
const BLUE = 'rgb(0, 57, 234)';

const $ = (id) => document.getElementById(id);
const video = $('video');
const overlay = $('overlay');
const status = $('status');
const toggle = $('toggle');
const enrollForm = $('enroll');
const nameInput = $('name');
const enrollButton = $('enroll-button');
const enrollMessage = $('enroll-message');
const peopleList = $('people');
const clearButton = $('clear');

const overlayContext = overlay.getContext('2d');
const capture = document.createElement('canvas');
const captureContext = capture.getContext('2d');
const tracker = createTracker();
const socket = window.io();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let stream = null;
let people = [];
let enrolling = false;
let queue = Promise.resolve();

const CAMERA_ERRORS = {
  NotAllowedError: "L'accès à la caméra a été refusé. Autorise-le dans le navigateur, puis réessaie.",
  NotFoundError: 'Aucune caméra trouvée.',
  NotReadableError: 'La caméra est déjà utilisée par une autre application.',
};

// --- Caméra

async function start() {
  if (!navigator.mediaDevices) {
    status.textContent = 'La caméra demande une adresse en https:// ou http://localhost.';
    return;
  }

  toggle.disabled = true;
  status.textContent = 'Ouverture de la caméra…';
  try {
    const opened = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    stream = opened;
    // La caméra peut s'arrêter seule, par exemple si elle est débranchée.
    opened.getVideoTracks()[0].addEventListener('ended', () => {
      if (stream === opened) stop('La caméra a été coupée.');
    });
    video.srcObject = opened;
    await video.play();
    toggle.textContent = 'Arrêter';
    detectLoop(opened);
    drawLoop(opened);
  } catch (error) {
    stop(CAMERA_ERRORS[error.name] ?? `La caméra n'a pas pu démarrer : ${error.message}`);
  } finally {
    toggle.disabled = false;
    refreshEnrollButton();
  }
}

function stop(message = 'Caméra arrêtée.') {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
  tracker.clear();
  overlayContext.clearRect(0, 0, overlay.width, overlay.height);
  toggle.textContent = 'Démarrer';
  status.textContent = message;
  refreshEnrollButton();
}

async function captureFrame() {
  const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
  capture.width = Math.round(video.videoWidth * scale);
  capture.height = Math.round(video.videoHeight * scale);
  captureContext.drawImage(video, 0, 0, capture.width, capture.height);
  const blob = await new Promise((resolve) => {
    capture.toBlob(resolve, 'image/jpeg', JPEG_QUALITY);
  });
  if (!blob) throw new Error("L'image de la caméra n'a pas pu être lue.");
  return blob.arrayBuffer();
}

// --- Échanges avec le serveur

async function request(event, ...args) {
  if (!socket.connected) throw new Error('Connexion au serveur…');
  let reply;
  try {
    reply = await socket.timeout(REPLY_TIMEOUT_MS).emitWithAck(event, ...args);
  } catch {
    throw new Error('Le serveur ne répond pas.');
  }
  if (reply.error) throw new Error(reply.error);
  return reply;
}

// Le serveur n'analyse qu'une image à la fois par page : les envois passent l'un après l'autre.
function sendFrame(event, ...args) {
  const result = queue.then(async () => request(event, ...args, await captureFrame()));
  queue = result.catch(() => {});
  return result;
}

// Envoie une image, attend la réponse, puis recommence tant que cette caméra est active.
async function detectLoop(activeStream) {
  let identifiedAt = -Infinity;
  while (stream === activeStream) {
    const startedAt = performance.now();
    // Reconnaître est plus long que détecter : une fois par seconde suffit.
    const identify = people.length > 0 && startedAt - identifiedAt >= IDENTIFY_INTERVAL_MS;
    try {
      const { faces } = await sendFrame(identify ? 'identify' : 'frame');
      if (stream !== activeStream) return;
      if (identify) identifiedAt = startedAt;
      // La liste a pu être vidée pendant l'analyse : ne pas réafficher un prénom effacé.
      tracker.update(faces.map((face) => (
        face.name && !people.includes(face.name) ? { ...face, name: null } : face
      )));
      status.textContent = describe(faces.length);
    } catch (error) {
      if (stream !== activeStream) return;
      tracker.clear();
      status.textContent = error.message;
      await wait(500);
    }
    await wait(Math.max(0, MIN_INTERVAL_MS - (performance.now() - startedAt)));
  }
}

// --- Dessin

function drawLoop(activeStream) {
  let previous = performance.now();
  function draw(now) {
    if (stream !== activeStream) return;
    drawFaces(tracker.advance(Math.max(0, now - previous)));
    previous = now;
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}

function drawFaces(faces) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  // Changer la taille d'un canvas l'efface aussi.
  overlay.width = width;
  overlay.height = height;
  overlayContext.lineWidth = Math.max(3, width / 200);

  for (const face of faces) {
    const centerX = (face.x + face.width / 2) * width;
    const centerY = (face.y + face.height / 2) * height;
    const radiusY = (face.height / 2) * height;
    overlayContext.strokeStyle = BLUE;
    overlayContext.beginPath();
    overlayContext.ellipse(centerX, centerY, (face.width / 2) * width, radiusY, 0, 0, 2 * Math.PI);
    overlayContext.stroke();
    if (people.length > 0 && face.name !== undefined) {
      drawLabel(face.name ?? 'Inconnu', centerX, centerY - radiusY);
    }
  }
}

function drawLabel(text, centerX, faceTop) {
  const size = Math.max(16, overlay.width / 32);
  const boxHeight = size * 1.5;
  overlayContext.font = `600 ${size}px system-ui, sans-serif`;
  const boxWidth = overlayContext.measureText(text).width + size;
  const left = Math.min(Math.max(0, centerX - boxWidth / 2), Math.max(0, overlay.width - boxWidth));
  const top = Math.max(0, faceTop - boxHeight - size / 3);
  overlayContext.fillStyle = BLUE;
  overlayContext.fillRect(left, top, boxWidth, boxHeight);
  overlayContext.fillStyle = 'white';
  overlayContext.textBaseline = 'middle';
  overlayContext.fillText(text, left + size / 2, top + boxHeight / 2);
}

function describe(count) {
  if (count === 0) return 'Aucun visage détecté';
  return count === 1 ? '1 visage détecté' : `${count} visages détectés`;
}

// --- Personnes connues

async function enroll(event) {
  event.preventDefault();
  const name = nameInput.value.trim();
  if (!name || !stream) return;

  enrolling = true;
  refreshEnrollButton();
  let saved = 0;
  try {
    // Plusieurs prises, légèrement différentes, rendent la reconnaissance plus sûre.
    while (saved < ENROLL_SHOTS) {
      enrollMessage.textContent = `Prise ${saved + 1} sur ${ENROLL_SHOTS} : bouge légèrement la tête.`;
      await wait(ENROLL_DELAY_MS);
      if (!stream) throw new Error('La caméra est arrêtée.');
      await sendFrame('people:add', name);
      saved += 1;
    }
    enrollMessage.textContent = `Visage enregistré : ${name}.`;
    nameInput.value = '';
  } catch (error) {
    enrollMessage.textContent = saved > 0
      ? `Enregistrement incomplet (${saved} prise sur ${ENROLL_SHOTS}) : ${error.message}`
      : error.message;
  } finally {
    enrolling = false;
    refreshEnrollButton();
  }
}

function refreshEnrollButton() {
  enrollButton.disabled = enrolling || !stream;
}

async function erase(event, ...args) {
  try {
    await request(event, ...args);
    enrollMessage.textContent = 'Effacé.';
  } catch (error) {
    enrollMessage.textContent = error.message;
  }
}

function showPeople(names) {
  people = names;
  tracker.forgetNames();
  clearButton.hidden = names.length === 0;
  peopleList.replaceChildren(...names.map((name) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    const button = document.createElement('button');
    label.textContent = name;
    button.type = 'button';
    button.textContent = 'Effacer';
    button.setAttribute('aria-label', `Effacer ${name}`);
    button.addEventListener('click', () => erase('people:remove', name));
    item.append(label, button);
    return item;
  }));
}

socket.on('people', showPeople);
toggle.addEventListener('click', () => (stream ? stop() : start()));
enrollForm.addEventListener('submit', enroll);
clearButton.addEventListener('click', () => {
  if (window.confirm('Effacer toutes les personnes enregistrées ?')) erase('people:clear');
});
start();
