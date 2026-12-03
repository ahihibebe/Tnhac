import { useCallback, useState } from 'react';
import type { Track } from '../types/music';
import { isCapacitorNative, readJsonResponse, resolveApiUrl } from '../utils/api';
import {
  castToNativeDlnaDevice,
  discoverNativeDlnaDevices,
  getNativeServerInfo,
  hasNativeOfflineScanner,
  nativeDlnaControl,
  toLanProxyUrl,
  type NativeDlnaDevice,
} from '../utils/offlineScanner';

export type DlnaDevice = NativeDlnaDevice;

function mimeFromFileName(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'mp3':
      return 'audio/mpeg';
    case 'flac':
      return 'audio/flac';
    case 'wav':
      return 'audio/wav';
    case 'ogg':
    case 'opus':
      return 'audio/ogg';
    case 'm4a':
    case 'mp4':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    default:
      return 'audio/mpeg';
  }
}

export function useDlnaCast() {
  const [devices, setDevices] = useState<DlnaDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [casting, setCasting] = useState(false);
  const [activeDevice, setActiveDevice] = useState<DlnaDevice | null>(null);
  const [dlnaMessage, setDlnaMessage] = useState('');
  const [dlnaError, setDlnaError] = useState('');

  const scanDevices = useCallback(async () => {
    setScanning(true);
    setDlnaError('');
    setDlnaMessage('');
    try {
      if (isCapacitorNative() && hasNativeOfflineScanner()) {
        const nativeDevices = await discoverNativeDlnaDevices(3000);
        setDevices(nativeDevices);
        if (nativeDevices.length === 0) {
          setDlnaMessage('Không tìm thấy TV hoặc loa DLNA/UPnP nào trong mạng Wi-Fi hiện tại.');
        }
        return;
      }

      const res = await fetch(resolveApiUrl('/api/dlna/devices'));
      const data = await readJsonResponse<{ devices?: DlnaDevice[]; error?: string }>(res);
      if (!res.ok) {
        setDlnaError(data.error || 'Quét thiết bị DLNA thất bại.');
        return;
      }
      const list = Array.isArray(data.devices) ? data.devices : [];
      setDevices(list);
      if (list.length === 0) {
        setDlnaMessage(
          'Chưa phát hiện TV/loa DLNA trong mạng Wi-Fi (lưu ý: môi trường cloud sandbox không truy cập được multicast Wi-Fi nội bộ; hãy chạy máy chủ cục bộ hoặc app Android).'
        );
      }
    } catch (err) {
      setDlnaError(err instanceof Error ? err.message : 'Lỗi kết nối khi tìm thiết bị DLNA.');
    } finally {
      setScanning(false);
    }
  }, []);

  const castTrack = useCallback(async (device: DlnaDevice, track: Track) => {
    setCasting(true);
    setDlnaError('');
    setDlnaMessage('');
    try {
      const mimeType = mimeFromFileName(track.fileName);

      // Native APK DLNA cast
      if (isCapacitorNative() && hasNativeOfflineScanner()) {
        let streamUrl = '';
        let coverUrl = track.coverUrl;

        if (track.source === 'offline') {
          const info = await getNativeServerInfo();
          if (info?.lanBaseUrl && track.localObjectUrl) {
            streamUrl = toLanProxyUrl(track.localObjectUrl, info.lanBaseUrl) || '';
            coverUrl = toLanProxyUrl(track.coverUrl, info.lanBaseUrl);
          } else if (track.lanStreamUrl) {
            streamUrl = track.lanStreamUrl;
          }
        } else {
          streamUrl = resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/stream`);
        }

        if (!streamUrl || streamUrl.startsWith('blob:')) {
          throw new Error('Không tạo được liên kết HTTP nội bộ để TV DLNA phát tệp này.');
        }

        await castToNativeDlnaDevice({
          controlUrl: device.controlUrl,
          renderingControlUrl: device.renderingControlUrl,
          streamUrl,
          title: track.title,
          artist: track.artist,
          album: track.album,
          coverUrl,
          mimeType,
        });
        setActiveDevice(device);
        setDlnaMessage(`Đang phát "${track.title}" lên ${device.name}`);
        return;
      }

      // Server-side DLNA cast
      if (track.source === 'offline') {
        throw new Error(
          'Phát nhạc Offline trên máy lên TV DLNA cần dùng ứng dụng TNhac APK trên điện thoại cùng Wi-Fi.'
        );
      }

      const res = await fetch(resolveApiUrl('/api/dlna/cast'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          controlUrl: device.controlUrl,
          renderingControlUrl: device.renderingControlUrl,
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          album: track.album,
          mimeType,
        }),
      });
      const data = await readJsonResponse<{ ok?: boolean; message?: string; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Không thể phát lên thiết bị DLNA.');
      }
      setActiveDevice(device);
      setDlnaMessage(data.message || `Đang phát lên ${device.name}`);
    } catch (err) {
      setDlnaError(err instanceof Error ? err.message : 'Lỗi phát tới thiết bị DLNA.');
    } finally {
      setCasting(false);
    }
  }, []);

  const controlPlayback = useCallback(
    async (action: 'pause' | 'resume' | 'stop' | 'seek' | 'volume', opts?: { seekSec?: number; volume?: number }) => {
      if (!activeDevice) return;
      setDlnaError('');
      try {
        if (isCapacitorNative() && hasNativeOfflineScanner()) {
          await nativeDlnaControl({
            controlUrl: activeDevice.controlUrl,
            renderingControlUrl: activeDevice.renderingControlUrl,
            action,
            seekSec: opts?.seekSec,
            volume: opts?.volume,
          });
        } else {
          const res = await fetch(resolveApiUrl('/api/dlna/control'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              controlUrl: activeDevice.controlUrl,
              renderingControlUrl: activeDevice.renderingControlUrl,
              action,
              seekSec: opts?.seekSec,
              volume: opts?.volume,
            }),
          });
          const data = await readJsonResponse<{ error?: string }>(res);
          if (!res.ok) throw new Error(data.error || 'Điều khiển thất bại.');
        }

        if (action === 'stop') {
          setActiveDevice(null);
          setDlnaMessage('Đã dừng phát trên thiết bị DLNA.');
        }
      } catch (err) {
        setDlnaError(err instanceof Error ? err.message : 'Điều khiển thiết bị DLNA thất bại.');
      }
    },
    [activeDevice]
  );

  return {
    devices,
    scanning,
    casting,
    activeDevice,
    dlnaMessage,
    dlnaError,
    scanDevices,
    castTrack,
    controlPlayback,
  };
}
