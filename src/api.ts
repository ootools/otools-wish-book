/**
 * xycloud wishbook 独立业务模块的数据接口。
 *
 * 身份复用 uTools 兼容的 `fetchUserServerTemporaryToken()`：插件前端只拿
 * opaque accessToken 和 pseudonymous openid，uid 留在 xycloud 服务端。
 * 业务数据不放在 otools 平台模块，路由与表都属于 wishbook 模块。
 */
import { avatarBase64, isCloudAvatarUrl } from "./avatars.ts";
import { uploadFile } from "./host.ts";

const API_BASE = "https://otools-api.lingyun.net/api/v1";
const DATA_KEY = "book-v1";

interface Envelope<T> {
  code: number;
  msg: string;
  data: T;
}

export class ApiError extends Error {
  readonly code: number;
  constructor(message: string, code: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }

  get expired(): boolean {
    return this.code === 401;
  }
}

async function request<T>(
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new Error(`网络连接失败：${String(error)}`);
  }
  const text = await response.text();
  let envelope: Envelope<T> | null = null;
  try {
    envelope = text ? (JSON.parse(text) as Envelope<T>) : null;
  } catch {
    envelope = null;
  }
  if (!envelope) {
    throw new ApiError(
      `服务异常（HTTP ${response.status}）`,
      response.status || 500,
    );
  }
  const code = Number(envelope.code);
  if (!Number.isFinite(code) || code !== 200) {
    throw new ApiError(
      envelope.msg || `服务异常（HTTP ${response.status}）`,
      Number.isFinite(code) ? code : 500,
    );
  }
  return envelope.data;
}

/** 按「服务端解析出的 uid + packid」隔离读写；请求里不能伪造 uid。 */
export async function loadCloudData<T>(accessToken: string): Promise<T | null> {
  const data = await request<{ value: string | null }>("/wishbook/book/data", {
    accessToken,
    key: DATA_KEY,
  });
  if (!data?.value) {
    return null;
  }
  try {
    return JSON.parse(data.value) as T;
  } catch {
    throw new Error("云端存档 JSON 损坏，已停止读取，请保留备份后重试");
  }
}

export async function saveCloudData<T>(
  accessToken: string,
  value: T,
): Promise<void> {
  await request("/wishbook/book/data", {
    accessToken,
    key: DATA_KEY,
    value: JSON.stringify(value),
  });
}

export async function uploadCloudAvatar(
  accessKey: string,
  photo: string,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  const dataBase64 = avatarBase64(photo);
  try {
    const result = await uploadFile({
      accessKey,
      name: "avatar.jpg",
      mimeType: "image/jpeg",
      dataBase64,
    });
    signal?.throwIfAborted();
    if (
      !isCloudAvatarUrl(result?.url) ||
      new URL(result.url).pathname !== `/${result.key}`
    ) {
      throw new Error("头像上传未返回有效图片地址");
    }
    return result.url;
  } catch (error) {
    signal?.throwIfAborted();
    // Tauri serializes the host's structured error without exposing signed URLs.
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === 401
    )
      throw new ApiError("插件上传令牌已过期", 401);
    if (error instanceof Error) throw error;
    const failure = error as { code?: number; message?: string } | undefined;
    throw new ApiError(
      failure?.message || "头像上传失败",
      Number(failure?.code) || 500,
    );
  }
}
