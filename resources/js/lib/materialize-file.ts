function inferMimeType(file: File): string {
    if (file.type) {
        return file.type;
    }

    const extension = file.name.split('.').pop()?.toLowerCase();
    if (extension === 'pdf') return 'application/pdf';
    if (extension === 'png') return 'image/png';
    if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';

    return '';
}

/**
 * Salin isi berkas ke memori browser (ArrayBuffer -> File baru) agar tidak
 * bergantung pada handle sementara Android (`content://`). Mencegah kegagalan
 * `ERR_UPLOAD_FILE_CHANGED` / `ERR_NETWORK` saat submit multi-berkas di Chrome Android.
 */
export async function materializeFile(file: File): Promise<File> {
    const buffer = await file.arrayBuffer();

    if (buffer.byteLength === 0) {
        throw new Error('EMPTY_FILE');
    }

    return new File([buffer], file.name, {
        type: inferMimeType(file),
        lastModified: file.lastModified,
    });
}
