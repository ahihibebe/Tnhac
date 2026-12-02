const SERVER_URL_STORAGE_KEY = 'tnhac_server_url';

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    const isLocalHostOrIp =
      /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
        candidate
      );
    candidate = `${isLocalHostOrIp ? 'http' : 'https'}://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getDefaultBuildServerUrl(): string {
  try {
    const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_API_BASE_URL;
    return envUrl ? normalizeServerUrl(envUrl) : '';
  } catch {
    return '';
  }
}

export function getServerBaseUrl(): string {
  try {
    const stored = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (stored && stored.trim()) {
      const normalized = normalizeServerUrl(stored);
      if (normalized) return normalized;
    }
  } catch {
    // Ignore storage issues
  }
  return getDefaultBuildServerUrl();
}

export function setServerBaseUrl(raw: string): string {
  const normalized = normalizeServerUrl(raw);
  try {
    if (!normalized) {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    } else {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage issues
  }
  return normalized;
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  if (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:') {
    return true;
  }
  return false;
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://') ||
    pathOrUrl.startsWith('blob:') ||
    pathOrUrl.startsWith('data:')
  ) {
    return pathOrUrl;
  }

  const base = getServerBaseUrl();
  if (!base) {
    return pathOrUrl;
  }

  const cleanPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${cleanPath}`;
}

export async function readJsonResponse<T = Record<string, unknown>>(res: Response): Promise<T> {
  const text = await res.text();
  const trimmed = text.trim();

  if (!trimmed) {
    return {} as T;
  }

  if (trimmed.startsWith('<')) {
    throw new Error(
      'Máy chủ không phản hồi API JSON (đang trả về trang web). Hãy kiểm tra lại Địa chỉ máy chủ (Server URL).'
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error('Phản hồi từ máy chủ không đúng định dạng JSON hợp lệ.');
  }
}

export function diagnoseServerUrlHint(rawUrl: string): string | null {
  const lower = rawUrl.trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes('backblazeb2.com')) {
    return 'Địa chỉ bạn nhập là endpoint của Backblaze B2, không phải máy chủ TNhac. Hãy chuyển sang chế độ "Trực tiếp Backblaze B2" để nhập Key ID & Application Key.';
  }
  if (lower.includes('ais-dev-') || lower.includes('ais-pre-')) {
    return 'URL xem trước AI Studio có lớp bảo vệ / không mở API công khai cho APK. Nếu không có máy chủ riêng, hãy chọn "Trực tiếp Backblaze B2" để APK kết nối thẳng tới kho nhạc B2 của bạn.';
  }
  return null;
}

export function parseServerUrlFromTxtContent(raw: string): string {
  const clean = raw.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
    const keyMatch =
      /^(?:server_?url|api_?(?:base_)?url|dia_chi_may_chu|may_chu|server|host|url)\s*(?:=|:)\s*(.+)$/i.exec(
        trimmed
      );
    if (keyMatch && keyMatch[1]) {
      const normalized = normalizeServerUrl(keyMatch[1].replace(/^["']|["']$/g, ''));
      if (normalized) return normalized;
    }
  }

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
    const urlTokenMatch = /(https?:\/\/[^\s"'<>]+|(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/[^\s"'<>]*)?)/i.exec(
      trimmed
    );
    if (urlTokenMatch && urlTokenMatch[1]) {
      const normalized = normalizeServerUrl(urlTokenMatch[1]);
      if (normalized) return normalized;
    }
    if (!/\s/.test(trimmed) && trimmed.includes('.')) {
      const normalized = normalizeServerUrl(trimmed);
      if (normalized) return normalized;
    }
  }

  return '';
}
