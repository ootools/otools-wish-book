import type { AvatarPhoto } from "./types.ts";

export const AVATAR_SIZE = 256;
export const AVATAR_MAX_BYTES = 96 * 1024;
const JPEG_PREFIX = "data:image/jpeg;base64,";
const JPEG_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const LEGACY_AVATAR =
  /^https:\/\/otools-api\.lingyun\.net\/storage\/(?:uploads|tenant-[1-9]\d*)\/common\/wishbook-avatars\/[a-f0-9]{48}\.jpg$/;
const AVATAR_OBJECT =
  /^\/public\/tenant-\d+\/otools\/otools-wish-book\/[a-f0-9]{48}\.jpg$/;

export function isCloudAvatarUrl(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    value !== value.trim()
  )
    return false;
  if (LEGACY_AVATAR.test(value)) return true;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*$/.test(url.hostname) &&
      !/\.(local|localhost|internal|test)$/.test(url.hostname) &&
      AVATAR_OBJECT.test(url.pathname) &&
      url.href === value
    );
  } catch {
    return false;
  }
}

export function isAvatarDataUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith(JPEG_PREFIX)) return false;
  const base64 = value.slice(JPEG_PREFIX.length);
  return (
    base64.length <= (AVATAR_MAX_BYTES / 3) * 4 &&
    base64.length % 4 === 0 &&
    base64.startsWith("/9j/") &&
    JPEG_BASE64.test(base64)
  );
}

export function normalizeAvatar(value: unknown): AvatarPhoto | undefined {
  if (!value || typeof value !== "object") return undefined;
  const photo = value as Partial<AvatarPhoto>;
  if (photo.kind === "local" && isAvatarDataUrl(photo.dataUrl))
    return { kind: "local", dataUrl: photo.dataUrl };
  if (photo.kind === "cloud" && isCloudAvatarUrl(photo.url))
    return { kind: "cloud", url: photo.url };
  return undefined;
}

export function avatarBase64(dataUrl: string): string {
  if (!isAvatarDataUrl(dataUrl))
    throw new Error("头像格式无效，请重新选择图片");
  return dataUrl.slice(JPEG_PREFIX.length);
}

export function cropAvatar(
  source: CanvasImageSource,
  width: number,
  height: number,
): string {
  const side = Math.min(width, height);
  if (!Number.isFinite(side) || side <= 0)
    throw new Error("图片还未就绪，请重试");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前环境不能处理头像图片");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  ctx.drawImage(
    source,
    (width - side) / 2,
    (height - side) / 2,
    side,
    side,
    0,
    0,
    AVATAR_SIZE,
    AVATAR_SIZE,
  );
  const url = canvas.toDataURL("image/jpeg", 0.86);
  if (!isAvatarDataUrl(url)) throw new Error("头像压缩失败，请换一张图片");
  return url;
}

export async function prepareAvatarFile(file: File): Promise<string> {
  if (!file.size || file.size > 12 * 1024 * 1024)
    throw new Error("请选择不超过 12 MB 的图片");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (signature: number[], at = 0) =>
    signature.every((byte, i) => header[at + i] === byte);
  if (
    !starts([0xff, 0xd8, 0xff]) &&
    !starts([137, 80, 78, 71, 13, 10, 26, 10]) &&
    !(starts([82, 73, 70, 70]) && starts([87, 69, 66, 80], 8))
  ) {
    throw new Error("请选择 JPG、PNG 或 WebP 图片");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return cropAvatar(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}
