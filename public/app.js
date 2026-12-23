const MAX_SIDE = 640;
const JPEG_QUALITY = 0.7;
const MIN_INTERVAL_MS = 100;
const REPLY_TIMEOUT_MS = 5000;

const video = document.getElementById('video');
const overlay = document.getElementById('overlay');
const status = document.getElementById('status');
const toggle = document.getElementById('toggle');
const overlayContext = overlay.getContext('2d');
const capture = document.createElement('canvas');
const captureContext = capture.getContext('2d');

const socket = window.io();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let stream = null;

const CAMERA_ERRORS = {
  NotAllowedError: "L'accès à la caméra a été refusé. Autorise-le dans le navigateur, puis réessaie.",
  NotFoundError: 'Aucune caméra trouvée.',
  NotReadableError: 'La caméra est déjà utilisée par une autre application.',
};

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
  } catch (error) {
    stop(CAMERA_ERRORS[error.name] ?? `La caméra n'a pas pu démarrer : ${error.message}`);
  } finally {
    toggle.disabled = false;
  }
}

function stop(message = 'Caméra arrêtée.') {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
  overlayContext.clearRect(0, 0, overlay.width, overlay.height);
  toggle.textContent = 'Démarrer';
  status.textContent = message;
}

// Envoie une image, attend la réponse, puis recommence tant que cette caméra est active.
async function detectLoop(activeStream) {
  while (stream === activeStream) {
    const startedAt = performance.now();
    try {
      if (!socket.connected) throw new Error('Connexion au serveur…');
      const frame = await captureFrame();
      const { faces, error } = await socket.timeout(REPLY_TIMEOUT_MS).emitWithAck('frame', frame);
      if (stream !== activeStream) return;
      if (error) throw new Error(error);
      drawFaces(faces);
      status.textContent = describe(faces.length);
    } catch (error) {
      if (stream !== activeStream) return;
      drawFaces([]);
      status.textContent = socket.connected ? error.message : 'Connexion au serveur…';
      await wait(500);
    }
    await wait(Math.max(0, MIN_INTERVAL_MS - (performance.now() - startedAt)));
  }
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

function drawFaces(faces) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  // Changer la taille d'un canvas l'efface aussi.
  overlay.width = width;
  overlay.height = height;
  overlayContext.strokeStyle = 'rgb(0, 57, 234)';
  overlayContext.lineWidth = Math.max(3, width / 200);

  for (const face of faces) {
    overlayContext.beginPath();
    overlayContext.ellipse(
      (face.x + face.width / 2) * width,
      (face.y + face.height / 2) * height,
      (face.width / 2) * width,
      (face.height / 2) * height,
      0,
      0,
      2 * Math.PI,
    );
    overlayContext.stroke();
  }
}

function describe(count) {
  if (count === 0) return 'Aucun visage détecté';
  return count === 1 ? '1 visage détecté' : `${count} visages détectés`;
}

toggle.addEventListener('click', () => (stream ? stop() : start()));
start();
