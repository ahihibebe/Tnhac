const SERVER_URL_STORAGE_KEY = 'tnhac_server_base_url_v1';

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  };
  if (typeof win.Capacitor?.isNativePlatform === 'function') {
    return win.Capacitor.isNativePlatform();
  }
  const proto = window.location?.protocol || '';
  return proto === 'capacitor:' || proto === 'ionic:';
}

export function normalizeServerBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + (parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '');
  } catch {
    return '';
  }
}

export function getServerBaseUrl(): string {
  try {
    const saved = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved) {
      const clean = normalizeServerBaseUrl(saved);
      if (clean) return clean;
    }
  } catch {
    // Ignore storage issues
  }
  const envBase = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL;
  if (envBase) {
    const clean = normalizeServerBaseUrl(envBase);
    if (clean) return clean;
  }
  return '';
}

export function setServerBaseUrl(raw: string): string {
  const clean = normalizeServerBaseUrl(raw);
  try {
    if (clean) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage issues
  }
  return clean;
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (/^(https?:|blob:|data:)/i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const base = getServerBaseUrl();
  if (!base) return pathOrUrl;
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${normalizedPath}`;
}

export async function readJsonResponse<T = Record<string, unknown>>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  if (!text) {
    return {} as T;
  }
  if (contentType.includes('application/json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
    try {
      return JSON.parse(text) as T;
    } catch {
      // fall through
    }
  }
  const trimmed = text.trim().toLowerCase();
  const isHtmlFallback =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html');
  if (isHtmlFallback && isCapacitorNative() && !getServerBaseUrl()) {
    throw new Error('Chưa cấu hình Địa chỉ máy chủ (chỉ cần khi dùng Nhạc Online).');
  }
  const hint = diagnoseServerUrlHint(res.url || getServerBaseUrl());
  throw new Error(
    isHtmlFallback
      ? `Địa chỉ máy chủ đang trả về trang web thay vì API JSON (${res.status}). ${hint || 'Kiểm tra lại Địa chỉ máy chủ trong Cài đặt.'}`
      : `Máy chủ phản hồi không phải dữ liệu JSON (${res.status}). ${hint || 'Kiểm tra lại Địa chỉ máy chủ.'}`
  );
}

export function diagnoseServerUrlHint(url: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('ais-dev-') || parsed.hostname.includes('ais-pre-')) {
      return 'Liên kết preview tạm thời có thể đã hết hạn hoặc yêu cầu phiên trình duyệt.';
    }
    if (
      parsed.protocol === 'http:' &&
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      !isCapacitorNative()
    ) {
      return 'Trình duyệt HTTPS không thể gọi trực tiếp máy chủ HTTP thường (Mixed Content).';
    }
  } catch {
    return 'Định dạng URL máy chủ không hợp lệ.';
  }
  return '';
}

export function parseServerUrlFromTxtContent(content: string): string | null {
  if (!content || typeof content !== 'string') return null;
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    // Match key=https://... or key: https://... or direct URL
    const match = line.match(/(https?:\/\/[^\s"'<>]+)/i);
    if (match?.[1]) {
      const normalized = normalizeServerBaseUrl(match[1]);
      if (normalized) return normalized;
    }
  }
  return null;
}
