declare global {
  interface Window {
    garapro: {
      api: (method: string, ...args: any[]) => Promise<{ ok: boolean; data?: any; error?: string }>;
      printHtml: (html: string, options?: any) => Promise<any>;
      savePdf: (html: string, options?: any) => Promise<any>;
      saveBinary: (name: string, data: Uint8Array, filters?: any[]) => Promise<any>;
      saveText: (name: string, text: string, filters?: any[]) => Promise<any>;
      dbInfo: () => Promise<{ path: string; dir: string; version: string }>;
      openDataFolder: () => Promise<any>;
      backup: () => Promise<any>;
      restore: () => Promise<any>;
      updaterConfig: () => Promise<{ currentVersion: string; repo: string }>;
      updaterCheck: (repo?: string) => Promise<any>;
      updaterInstall: (downloadUrl: string, assetName: string) => Promise<any>;
      onUpdaterProgress: (cb: (pct: number) => void) => () => void;
    };
  }
}

export async function api<T = any>(method: string, ...args: any[]): Promise<T> {
  if (!window.garapro) throw new Error('Ứng dụng phải chạy trong cửa sổ GaraPro Desktop');
  const res = await window.garapro.api(method, ...args);
  if (!res.ok) throw new Error(res.error || 'Lỗi không xác định');
  return res.data as T;
}

export const native = () => window.garapro;
