const SIZE = 112;

// Position attendue des yeux, du nez et des coins de la bouche dans l'image donnée à SFace.
const REFERENCE_POINTS = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

/** Calcule l'empreinte d'un visage : 128 nombres, proches pour deux photos d'une même personne. */
export function createRecognizer(cv, modelPath) {
  const net = cv.readNetFromONNX(modelPath);

  function describe(image, landmarks) {
    const transform = cv.matFromArray(2, 3, cv.CV_64F, alignment(landmarks));
    const aligned = new cv.Mat();
    let blob;
    let output;
    try {
      cv.warpAffine(image, aligned, transform, new cv.Size(SIZE, SIZE));
      blob = cv.blobFromImage(
        aligned, 1, new cv.Size(SIZE, SIZE), new cv.Scalar(0, 0, 0), true, false,
      );
      net.setInput(blob);
      output = net.forward();
      return normalize(Array.from(output.data32F));
    } finally {
      for (const mat of [transform, aligned, blob, output]) mat?.delete();
    }
  }

  return { describe };
}

// Rotation, échelle et déplacement qui amènent au mieux le visage sur les points de référence.
function alignment(points) {
  const from = mean(points);
  const to = mean(REFERENCE_POINTS);
  let a = 0;
  let b = 0;
  let spread = 0;
  points.forEach(([px, py], index) => {
    const x = px - from[0];
    const y = py - from[1];
    const u = REFERENCE_POINTS[index][0] - to[0];
    const v = REFERENCE_POINTS[index][1] - to[1];
    a += x * u + y * v;
    b += x * v - y * u;
    spread += x * x + y * y;
  });
  a /= spread;
  b /= spread;
  return [
    a, -b, to[0] - a * from[0] + b * from[1],
    b, a, to[1] - b * from[0] - a * from[1],
  ];
}

function mean(points) {
  return [0, 1].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);
}

function normalize(vector) {
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
}
