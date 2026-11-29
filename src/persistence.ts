export const CLOUD_BYTE_LIMIT = 1_048_576;
export function assertCloudSize(value: unknown): void {
  if (
    new TextEncoder().encode(JSON.stringify(value)).byteLength >
    CLOUD_BYTE_LIMIT
  )
    throw new Error(
      "存档超过云端 1 MB 上限，完整记录已保留在本机待同步快照，请导出备份；不会裁剪历史",
    );
}
export interface Pending<T> {
  pending: boolean;
  snapshot: T;
}
export const recoverSnapshot = <T>(
  remote: T | null,
  pending: Pending<T> | null,
): T | null => (pending?.pending ? pending.snapshot : remote);
export interface SaveJob {
  key: string;
  mode: "local" | "cloud";
  snapshot: unknown;
  token: string;
}
export interface SaveStatus {
  state: "saving" | "saved" | "error";
  error?: string;
  key?: string;
}
export function createPersistence(io: {
  write: (key: string, value: unknown) => Promise<void>;
  cloud: (token: string, value: unknown) => Promise<void>;
  status: (s: SaveStatus) => void;
}) {
  let queue = Promise.resolve();
  return {
    enqueue(input: SaveJob): Promise<void> {
      const job: SaveJob = JSON.parse(JSON.stringify(input));
      queue = queue.then(async () => {
        io.status({ state: "saving", key: job.key });
        try {
          await io.write(`${job.key}:pending`, {
            pending: true,
            snapshot: job.snapshot,
          });
          await io.write(job.key, job.snapshot);
          if (job.mode === "cloud") {
            assertCloudSize(job.snapshot);
            if (!job.token) throw new Error("尚未登录，数据保留在本机等待同步");
            await io.cloud(job.token, job.snapshot);
          }
          await io.write(`${job.key}:pending`, {
            pending: false,
            snapshot: job.snapshot,
          });
          io.status({ state: "saved", key: job.key });
        } catch (e) {
          io.status({
            state: "error",
            key: job.key,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      });
      return queue;
    },
    flush: (): Promise<void> => queue,
  };
}
