const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf',
};

/** Returns the file labelled with an accepted MIME type, or null if unsupported. */
export function asKycUpload(file: File): File | null {
  if (Object.values(TYPES).includes(file.type)) return file;
  const type = TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''];
  return type ? new File([file], file.name, { type }) : null;
}
