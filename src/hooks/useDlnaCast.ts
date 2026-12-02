import { useCallback, useState } from 'react';
import type { Track } from '../types/music';
import { isCapacitorNative, readJsonResponse, resolveApiUrl } from '../utils/api';
import {
  discoverDlnaNative,
  dlnaControlNative,
  dlnaPlayNative,
  ensureNativeAudioProxyInfo,
  probeDlnaNative,
  toLanProxyUrl,
} from '../utils/offlineScanner';

export interface DlnaDevice {
  id: string;
  friendlyName: string;
  manufacturer?: string;
  modelName?: string;
  locationUrl: string;
  host: string;
  avTransportControlUrl: string;
  renderingControlUrl?: string;
}

function guessAudioMimeType(format: string, fileName: string): string {
  const lower = (format || fileName.split('.').pop() || '').toLowerCase();
  if (lower === 'flac') return 'audio/flac';
  if (lower === 'wav') return 'audio/wav';
  if (lower === 'ogg' || lower === 'opus') return 'audio/ogg';
  if (lower === 'm4a' || lower === 'mp4') return 'audio/mp4';
  if (lower === 'aac') return 'audio/aac';
  if (lower === 'webm') return 'audio/webm';
  return 'audio/mpeg';
}

function toReachableDlnaUrl(rawUrl: string, proxyInfo: { lanBaseUrl?: string } | null): string {
  if (!rawUrl) return '';
  if (isCapacitorNative()) {
    return toLanProxyUrl(rawUrl, proxyInfo as Parameters<typeof toLanProxyUrl>[1]) || rawUrl;
  }
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (
      parsed.origin === window.location.origin &&
      /^(localhost|127\.0\.0\.1)$/i.test(parsed.hostname)
    ) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function useDlnaCast() {
  const [devices, setDevices] = useState<DlnaDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [probing, setProbing] = useState(false);
  const [connectedDevice, setConnectedDevice] = useState<DlnaDevice | null>(null);
  const [castPlaying, setCastPlaying] = useState(false);
  const [castVolume, setCastVolume] = useState(0.85);
  const [castStatusText, setCastStatusText] = useState('');

  const castConnected = Boolean(connectedDevice);
  const castDeviceName = connectedDevice?.friendlyName || '';

  const scanDevices = useCallback(async () => {
    setScanning(true);
    setCastStatusText('');
    try {
      if (isCapacitorNative()) {
        const list = await discoverDlnaNative();
        setDevices(list);
        if (list.length === 0) {
          setCastStatusText(
            'Không tìm thấy thiết bị DLNA/UPnP tự động. Bạn có thể nhập IP TV/loa bên dưới.'
          );
        }
        return list;
      }

      const res = await fetch(resolveApiUrl('/api/dlna/discover'), { cache: 'no-store' });
      const data = await readJsonResponse<{ devices?: DlnaDevice[]; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Không thể quét thiết bị DLNA/UPnP.');
      }
      const list = Array.isArray(data.devices) ? data.devices : [];
      setDevices(list);
      if (list.length === 0) {
        setCastStatusText(
          'Chưa thấy thiết bị DLNA/UPnP trên Wi-Fi. Thử bật chia sẻ DLNA trên TV hoặc nhập IP thủ công.'
        );
      }
      return list;
    } catch (err) {
      setCastStatusText(
        err instanceof Error ? err.message : 'Quét thiết bị DLNA/UPnP thất bại.'
      );
      return [];
    } finally {
      setScanning(false);
    }
  }, []);

  const probeDevice = useCallback(async (address: string): Promise<DlnaDevice | null> => {
    const trimmed = address.trim();
    if (!trimmed) {
      setCastStatusText('Vui lòng nhập địa chỉ IP hoặc URL XML của thiết bị DLNA.');
      return null;
    }
    setProbing(true);
    setCastStatusText('');
    try {
      let dev: DlnaDevice | null = null;
      if (isCapacitorNative()) {
        dev = await probeDlnaNative(trimmed);
      } else {
        const res = await fetch(resolveApiUrl('/api/dlna/probe'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: trimmed }),
        });
        const data = await readJsonResponse<{ device?: DlnaDevice; error?: string }>(res);
        if (!res.ok || !data.device) {
          throw new Error(data.error || 'Không tìm thấy dịch vụ DLNA/UPnP tại địa chỉ này.');
        }
        dev = data.device;
      }

      if (!dev) {
        setCastStatusText('Không tìm thấy dịch vụ DLNA/UPnP tại địa chỉ này.');
        return null;
      }

      setDevices((prev) => {
        const exists = prev.some((d) => d.id === dev!.id);
        return exists ? prev.map((d) => (d.id === dev!.id ? dev! : d)) : [dev!, ...prev];
      });
      return dev;
    } catch (err) {
      setCastStatusText(
        err instanceof Error ? err.message : 'Không thể kết nối tới địa chỉ DLNA này.'
      );
      return null;
    } finally {
      setProbing(false);
    }
  }, []);

  const playOnDlnaDevice = useCallback(
    async (
      device: DlnaDevice,
      track: Track,
      rawAudioUrl: string,
      rawCoverUrl?: string
    ): Promise<boolean> => {
      if (!rawAudioUrl) {
        setCastStatusText('Không tìm thấy đường dẫn phát nhạc hợp lệ.');
        return false;
      }

      if (rawAudioUrl.startsWith('blob:')) {
        setCastStatusText(
          'Bài Offline trên trình duyệt web (blob://) không thể gửi qua DLNA TV. Hãy phát nhạc Online hoặc dùng bản APK trên điện thoại.'
        );
        return false;
      }

      try {
        const proxyInfo = isCapacitorNative() ? await ensureNativeAudioProxyInfo() : null;
        const audioUrl = toReachableDlnaUrl(rawAudioUrl, proxyInfo);
        const coverUrl = rawCoverUrl ? toReachableDlnaUrl(rawCoverUrl, proxyInfo) : undefined;
        const mimeType = guessAudioMimeType(track.format, track.fileName);

        if (isCapacitorNative()) {
          if (audioUrl.startsWith('http://127.0.0.1:')) {
            setCastStatusText(
              'Không tìm thấy IP Wi-Fi LAN của điện thoại để TV truy cập tệp Offline.'
            );
            return false;
          }
          await dlnaPlayNative({
            avTransportControlUrl: device.avTransportControlUrl,
            audioUrl,
            title: track.title,
            artist: track.artist,
            album: track.album,
            coverUrl,
            mimeType,
          });
        } else {
          const res = await fetch(resolveApiUrl('/api/dlna/play'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              avTransportControlUrl: device.avTransportControlUrl,
              audioUrl,
              title: track.title,
              artist: track.artist,
              album: track.album,
              coverUrl,
              mimeType,
            }),
          });
          const data = await readJsonResponse<{ ok?: boolean; error?: string }>(res);
          if (!res.ok) {
            throw new Error(data.error || 'Không thể phát nhạc tới thiết bị DLNA.');
          }
        }

        setConnectedDevice(device);
        setCastPlaying(true);
        setCastStatusText('');
        return true;
      } catch (err) {
        setCastStatusText(
          err instanceof Error ? err.message : 'Phát nhạc lên thiết bị DLNA thất bại.'
        );
        return false;
      }
    },
    []
  );

  const loadTrackToCast = useCallback(
    async (track: Track, audioUrl: string, coverUrl?: string): Promise<boolean> => {
      if (!connectedDevice) return false;
      return playOnDlnaDevice(connectedDevice, track, audioUrl, coverUrl);
    },
    [connectedDevice, playOnDlnaDevice]
  );

  const toggleCastPlayPause = useCallback(async () => {
    if (!connectedDevice) return;
    const nextAction = castPlaying ? 'pause' : 'play';
    try {
      if (isCapacitorNative()) {
        await dlnaControlNative({
          action: nextAction,
          avTransportControlUrl: connectedDevice.avTransportControlUrl,
        });
      } else {
        const res = await fetch(
          resolveApiUrl(nextAction === 'pause' ? '/api/dlna/pause' : '/api/dlna/resume'),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              avTransportControlUrl: connectedDevice.avTransportControlUrl,
            }),
          }
        );
        if (!res.ok) {
          const data = await readJsonResponse<{ error?: string }>(res);
          throw new Error(data.error || 'Điều khiển phát/tạm dừng DLNA thất bại.');
        }
      }
      setCastPlaying(!castPlaying);
      setCastStatusText('');
    } catch (err) {
      setCastStatusText(
        err instanceof Error ? err.message : 'Không thể điều khiển thiết bị DLNA.'
      );
    }
  }, [castPlaying, connectedDevice]);

  const setCastVolumeLevel = useCallback(
    async (level: number) => {
      const clamped = Math.max(0, Math.min(1, level));
      setCastVolume(clamped);
      if (!connectedDevice?.renderingControlUrl) return;
      const percent = Math.round(clamped * 100);
      try {
        if (isCapacitorNative()) {
          await dlnaControlNative({
            action: 'setVolume',
            renderingControlUrl: connectedDevice.renderingControlUrl,
            volume: percent,
          });
        } else {
          await fetch(resolveApiUrl('/api/dlna/volume'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              renderingControlUrl: connectedDevice.renderingControlUrl,
              volume: percent,
            }),
          });
        }
      } catch {
        // Ignore transient volume errors
      }
    },
    [connectedDevice]
  );

  const stopCasting = useCallback(async () => {
    const dev = connectedDevice;
    setConnectedDevice(null);
    setCastPlaying(false);
    setCastStatusText('');
    if (!dev) return;
    try {
      if (isCapacitorNative()) {
        await dlnaControlNative({
          action: 'stop',
          avTransportControlUrl: dev.avTransportControlUrl,
        });
      } else {
        await fetch(resolveApiUrl('/api/dlna/stop'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            avTransportControlUrl: dev.avTransportControlUrl,
          }),
        });
      }
    } catch {
      // Ignore stop error on disconnect
    }
  }, [connectedDevice]);

  return {
    devices,
    scanning,
    probing,
    connectedDevice,
    castConnected,
    castDeviceName,
    castPlaying,
    castVolume,
    castStatusText,
    setCastStatusText,
    scanDevices,
    probeDevice,
    playOnDlnaDevice,
    loadTrackToCast,
    toggleCastPlayPause,
    setCastVolumeLevel,
    stopCasting,
  };
}
