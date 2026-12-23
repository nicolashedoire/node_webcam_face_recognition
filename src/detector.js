import { readFile } from 'node:fs/promises';
import opencv from '@techstark/opencv-js';
import sharp from 'sharp';
import { createRecognizer } from './recognizer.js';

const DETECTION_MODEL = 'face_detection_yunet_2023mar.onnx';
const RECOGNITION_MODEL = 'face_recognition_sface_2021dec_int8.onnx';
const MAX_SIDE = 640;
const MAX_INPUT_PIXELS = 1920 * 1080;
const SCORE_THRESHOLD = 0.8;
const NMS_THRESHOLD = 0.3;
const TOP_K = 100;

/** Charge OpenCV et les modèles une seule fois, puis renvoie le détecteur. */
export async function createDetector() {
  const cv = await opencv;
  // OpenCV lit les modèles dans son propre système de fichiers en mémoire.
  for (const name of [DETECTION_MODEL, RECOGNITION_MODEL]) {
    const model = await readFile(new URL(`../models/${name}`, import.meta.url));
    cv.FS_createDataFile('/', name, model, true, false, false);
  }

  const net = new cv.FaceDetectorYN(
    `/${DETECTION_MODEL}`,
    '',
    new cv.Size(MAX_SIDE, MAX_SIDE),
    SCORE_THRESHOLD,
    NMS_THRESHOLD,
    TOP_K,
  );
  const recognizer = createRecognizer(cv, `/${RECOGNITION_MODEL}`);

  /**
   * Cherche les visages dans une image encodée (JPEG, PNG, WebP).
   * Les coordonnées renvoyées sont des proportions de l'image, entre 0 et 1.
   * Avec `describe`, chaque visage reçoit aussi son empreinte (`descriptor`), plus longue à calculer.
   */
  async function detect(encodedImage, { describe = false } = {}) {
    const { data, info } = await sharp(encodedImage, { limitInputPixels: MAX_INPUT_PIXELS })
      .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // La mémoire WebAssembly n'est pas gérée par le ramasse-miettes : il faut libérer chaque Mat.
    const image = new cv.Mat(info.height, info.width, cv.CV_8UC3);
    const output = new cv.Mat();
    try {
      image.data.set(data);
      cv.cvtColor(image, image, cv.COLOR_RGB2BGR);
      net.setInputSize(new cv.Size(info.width, info.height));
      net.detect(image, output);
      return readRows(output).map((row) => ({
        ...readFace(row, info),
        ...(describe && { descriptor: recognizer.describe(image, readLandmarks(row)) }),
      }));
    } finally {
      image.delete();
      output.delete();
    }
  }

  return { detect };
}

// Chaque ligne contient : x, y, largeur, hauteur, 5 points du visage (10 valeurs), score.
function readRows(output) {
  return Array.from({ length: output.rows }, (_, row) =>
    Array.from(output.data32F.subarray(row * output.cols, (row + 1) * output.cols)));
}

function readFace(row, { width, height }) {
  return {
    x: row[0] / width,
    y: row[1] / height,
    width: row[2] / width,
    height: row[3] / height,
    score: row[14],
  };
}

function readLandmarks(row) {
  return [4, 6, 8, 10, 12].map((index) => [row[index], row[index + 1]]);
}
