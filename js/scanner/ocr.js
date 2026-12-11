const VENDOR_PATH = '/vendor/tesseract';
const MAX_IMAGE_SIDE = 2000;

let tesseractLoading;

function loadTesseract() {
  tesseractLoading ??= new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve(window.Tesseract);
    const script = document.createElement('script');
    script.src = `${VENDOR_PATH}/tesseract.min.js`;
    script.onload = () => resolve(window.Tesseract);
    script.onerror = () => reject(new Error('OCR-Dateien fehlen unter /vendor/tesseract'));
    document.head.appendChild(script);
  });
  return tesseractLoading;
}

// Graustufen und begrenzte Größe: weniger Rauschen, deutlich schnellere Erkennung.
async function prepareImage(blob) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const ctx = canvas.getContext('2d');
  ctx.filter = 'grayscale(1) contrast(1.3)';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export async function recognizeText(imageBlob, onProgress = () => {}) {
  const Tesseract = await loadTesseract();
  const image = await prepareImage(imageBlob);

  const worker = await Tesseract.createWorker('deu', 1, {
    workerPath: `${VENDOR_PATH}/worker.min.js`,
    corePath: VENDOR_PATH,
    langPath: VENDOR_PATH,
    workerBlobURL: false,
    logger: message => {
      if (message.status === 'recognizing text') onProgress(message.progress);
    },
  });

  try {
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
