import { readFile } from 'node:fs/promises';
import opencv from '@techstark/opencv-js';
import sharp from 'sharp';

const MODEL_URL = new URL('../models/face_detection_yunet_2023mar.onnx', import.meta.url);
const MODEL_NAME = 'yunet.onnx';
const MAX_SIDE = 640;
const MAX_INPUT_PIXELS = 1920 * 1080;
const SCORE_THRESHOLD = 0.8;
const NMS_THRESHOLD = 0.3;
const TOP_K = 100;

/** Charge OpenCV et le modèle une seule fois, puis renvoie le détecteur. */
export async function createDetector() {
  const cv = await opencv;
  const model = await readFile(MODEL_URL);
  cv.FS_createDataFile('/', MODEL_NAME, model, true, false, false);

  const net = new cv.FaceDetectorYN(
    `/${MODEL_NAME}`,
    '',
    new cv.Size(MAX_SIDE, MAX_SIDE),
    SCORE_THRESHOLD,
    NMS_THRESHOLD,
    TOP_K,
  );

  /**
   * Cherche les visages dans une image encodée (JPEG, PNG, WebP).
   * Les coordonnées renvoyées sont des proportions de l'image, entre 0 et 1.
   */
  async function detect(encodedImage) {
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
      return readFaces(output, info);
    } finally {
      image.delete();
      output.delete();
    }
  }

  return { detect };
}

// Chaque ligne contient : x, y, largeur, hauteur, 5 points du visage (10 valeurs), score.
function readFaces(output, { width, height }) {
  const faces = [];
  for (let row = 0; row < output.rows; row += 1) {
    const values = output.data32F.subarray(row * output.cols, (row + 1) * output.cols);
    faces.push({
      x: values[0] / width,
      y: values[1] / height,
      width: values[2] / width,
      height: values[3] / height,
      score: values[14],
    });
  }
  return faces;
}
