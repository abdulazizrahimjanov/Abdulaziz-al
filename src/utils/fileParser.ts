import type { ChatAttachment, UserFileRecord } from '../types/domain';

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

const ALLOWED_EXTENSIONS = [
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.pdf', '.txt', '.csv', '.md', '.json',
  '.ts', '.tsx', '.js', '.jsx', '.py', '.kt', '.html', '.css', '.sql', '.xml',
];

export function validateUploadFile(file: File): { ok: true } | { ok: false; errorUz: string } {
  if (file.size <= 0) {
    return { ok: false, errorUz: "Bo'sh fayl yuklab bo'lmaydi." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, errorUz: "Fayl hajmi 20 MB dan oshmasligi kerak." };
  }
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  const safeMime =
    file.type.startsWith('image/') ||
    file.type.startsWith('text/') ||
    file.type === 'application/pdf' ||
    file.type === 'application/json';

  if (!hasAllowedExt && !safeMime) {
    return {
      ok: false,
      errorUz: "Qo'llab-quvvatlanmaydigan fayl turi. Ruxsat etilgan: PDF, TXT, CSV, kod fayllari va rasmlar.",
    };
  }
  return { ok: true };
}

export function inferFileCategory(file: File): UserFileRecord['category'] {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  const lower = file.name.toLowerCase();
  if (['.ts', '.tsx', '.js', '.jsx', '.py', '.kt', '.html', '.css', '.sql', '.json'].some((e) => lower.endsWith(e))) {
    return 'code';
  }
  return 'document';
}

export async function fileToChatAttachment(file: File): Promise<ChatAttachment> {
  const isImageOrPdf = file.type.startsWith('image/') || file.type === 'application/pdf';
  if (isImageOrPdf) {
    const base64Data = await readFileAsBase64(file);
    return {
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      base64Data,
    };
  }
  const textContent = await file.text();
  return {
    name: file.name,
    mimeType: file.type || 'text/plain',
    sizeBytes: file.size,
    textContent: textContent.slice(0, 40_000),
  };
}

export function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Faylni o'qishda xatolik."));
    reader.readAsDataURL(file);
  });
}
