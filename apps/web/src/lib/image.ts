/** What the browser accepts for profile photos; the API re-checks the bytes anyway. */
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp';

const ACCEPTED_IMAGE_TYPES = new Set(AVATAR_ACCEPT.split(','));

export function isAcceptedImage(file: File) {
  return ACCEPTED_IMAGE_TYPES.has(file.type);
}

/**
 * Centre-crops a picture to a square and resizes it, then encodes a JPEG data
 * URL. A 512px square at quality 0.86 is typically 40–150 KB, well inside the
 * API's 1.2 MB limit, and means a 12 MP phone photo never travels whole.
 */
export function squareAvatarDataUrl(file: File, size = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    const fail = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('That picture could not be read. Choose a JPEG, PNG or WebP image.'));
    };

    image.onerror = fail;
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Your browser could not prepare that picture. Try another one.'));
          return;
        }
        // Transparent PNGs get the ivory canvas instead of black corners.
        ctx.fillStyle = '#f8f1e6';
        ctx.fillRect(0, 0, size, size);
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        if (side > 0) {
          const sx = (image.naturalWidth - side) / 2;
          const sy = (image.naturalHeight - side) / 2;
          ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size);
        }
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Your browser could not prepare that picture. Try another one.'));
      }
    };
    image.src = objectUrl;
  });
}
