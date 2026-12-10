const DEFAULT_MAX_DIMENSION = 2000;
const DEFAULT_QUALITY = 0.82;
const DEFAULT_MIN_BYTES = 1024 * 1024; // 1 MB

export interface CompressImageOptions {
    maxDimension?: number;
    quality?: number;
    minBytesToCompress?: number;
}

function isCompressibleImage(file: File): boolean {
    if (file.type === 'image/jpeg' || file.type === 'image/png') {
        return true;
    }

    const extension = file.name.split('.').pop()?.toLowerCase();

    return extension === 'jpg' || extension === 'jpeg' || extension === 'png';
}

function toJpegFileName(originalName: string): string {
    const dotIndex = originalName.lastIndexOf('.');
    const baseName =
        dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;

    return `${baseName}.jpg`;
}

function loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Failed to load image'));
        image.src = url;
    });
}

function canvasToBlob(
    canvas: HTMLCanvasElement,
    type: string,
    quality: number,
): Promise<Blob | null> {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), type, quality);
    });
}

/**
 * Kompres foto JPG/PNG berukuran besar secara proporsional di sisi browser
 * agar lebih cepat diunggah di jaringan seluler. Jika gagal atau hasil tidak
 * lebih kecil, otomatis mengembalikan berkas asli.
 */
export async function compressImageFile(
    file: File,
    options: CompressImageOptions = {},
): Promise<File> {
    const {
        maxDimension = DEFAULT_MAX_DIMENSION,
        quality = DEFAULT_QUALITY,
        minBytesToCompress = DEFAULT_MIN_BYTES,
    } = options;

    if (!isCompressibleImage(file) || file.size < minBytesToCompress) {
        return file;
    }

    const objectUrl = URL.createObjectURL(file);

    try {
        const image = await loadImage(objectUrl);
        const sourceWidth = image.naturalWidth || image.width;
        const sourceHeight = image.naturalHeight || image.height;

        if (sourceWidth <= 0 || sourceHeight <= 0) {
            return file;
        }

        const scale = Math.min(
            1,
            maxDimension / Math.max(sourceWidth, sourceHeight),
        );
        const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
        const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const context = canvas.getContext('2d');
        if (!context) {
            return file;
        }

        // Latar putih untuk PNG transparan agar tidak menjadi hitam saat dikonversi ke JPEG
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, targetWidth, targetHeight);
        context.drawImage(image, 0, 0, targetWidth, targetHeight);

        const compressedBlob = await canvasToBlob(
            canvas,
            'image/jpeg',
            quality,
        );

        if (
            !compressedBlob ||
            compressedBlob.size === 0 ||
            compressedBlob.size >= file.size
        ) {
            return file;
        }

        return new File([compressedBlob], toJpegFileName(file.name), {
            type: 'image/jpeg',
            lastModified: file.lastModified,
        });
    } catch {
        return file;
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}
