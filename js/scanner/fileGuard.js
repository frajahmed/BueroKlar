export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const SNIFF_BYTES = 16;

// Dateityp über die ersten Bytes statt über Endung oder vom Browser gemeldeten MIME-Typ:
// Beides lässt sich fälschen, die Signatur im Inhalt nicht.
export function sniffImageType(bytes) {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
    && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
  return null;
}

export async function ensureSafeImage(blob) {
  if (blob.size === 0) throw new Error('Die Datei ist leer.');
  if (blob.size > MAX_IMAGE_BYTES) throw new Error('Das Bild ist zu groß (max. 15 MB).');

  const header = new Uint8Array(await blob.slice(0, SNIFF_BYTES).arrayBuffer());
  const type = sniffImageType(header);

  if (type === 'application/pdf') {
    throw new Error('PDF-Dateien werden nicht unterstützt. Bitte ein Foto des Belegs aufnehmen.');
  }
  if (!type) {
    throw new Error('Nicht unterstütztes Dateiformat. Erlaubt sind JPEG, PNG, WebP und GIF.');
  }
  return type;
}
