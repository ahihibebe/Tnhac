import {
  Cast,
  Check,
  Copy,
  Pause,
  Play,
  Radio,
  RefreshCw,
  SkipBack,
  SkipForward,
  Square,
  Users,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { CastDeviceInfo } from '../hooks/useChromecast';
import {
  DEFAULT_SYNC_ROOM_CODE,
  normalizeSyncRoomCode,
  type SyncPeerInfo,
} from '../hooks/useMultiDeviceSync';
import type { P2pTransferStatus } from '../hooks/useWifiP2pAudio';
import type { Track } from '../types/music';
import { isCapacitorNative } from '../utils/api';
import type { NativeCastStatus, NativeLanSyncRoomInfo } from '../utils/offlineScanner';

interface CastModalProps {
  open: boolean;
  onClose: () => void;
  currentTrack: Track | null;
  // Chromecast props
  castDevices: CastDeviceInfo[];
  castScanning: boolean;
  castSending: boolean;
  castActiveDevice: CastDeviceInfo | null;
  castStatus: NativeCastStatus;
  castAutoNext: boolean;
  onChangeCastAutoNext: (enabled: boolean) => void;
  castMessage: string;
  castError: string;
  onScanCast: () => void;
  onCastDevice: (device: CastDeviceInfo) => void;
  onOpenSystemCastChooser?: () => void;
  onControlCast: (
    action: 'play' | 'pause' | 'resume' | 'stop' | 'seek' | 'volume' | 'mute',
    opts?: { seekSec?: number; volume?: number; muted?: boolean }
  ) => void;
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  // Multi-device sync props
  deviceName: string;
  onChangeDeviceName: (name: string) => void;
  syncConnected: boolean;
  syncConnecting: boolean;
  syncRoomCode: string;
  syncRole: 'host' | 'guest';
  syncPeers: SyncPeerInfo[];
  syncRttMs: number;
  syncError: string;
  syncModeLabel: string;
  discoveredLanRooms: NativeLanSyncRoomInfo[];
  onRefreshLanRooms: () => Promise<unknown> | void;
  onJoinSyncRoom: (code: string, role?: 'host' | 'guest') => void;
  onLeaveSyncRoom: () => void;
  p2pStatus: P2pTransferStatus;
  p2pProgress: number;
  p2pMessage: string;
}

export function CastModal({
  open,
  onClose,
  currentTrack,
  castDevices,
  castScanning,
  castSending,
  castActiveDevice,
  castStatus,
  castAutoNext,
  onChangeCastAutoNext,
  castMessage,
  castError,
  onScanCast,
  onCastDevice,
  onOpenSystemCastChooser,
  onControlCast,
  onPrevTrack,
  onNextTrack,
  deviceName,
  onChangeDeviceName,
  syncConnected,
  syncConnecting,
  syncRoomCode,
  syncRole,
  syncPeers,
  syncRttMs,
  syncError,
  syncModeLabel,
  discoveredLanRooms,
  onRefreshLanRooms,
  onJoinSyncRoom,
  onLeaveSyncRoom,
  p2pStatus,
  p2pProgress,
  p2pMessage,
}: CastModalProps) {
  const [tab, setTab] = useState<'chromecast' | 'sync'>('chromecast');
  const [roomInput, setRoomInput] = useState(() => syncRoomCode || DEFAULT_SYNC_ROOM_CODE);
  const [castVol, setCastVol] = useState(70);
  const [copiedCode, setCopiedCode] = useState(false);
  const [scanningRooms, setScanningRooms] = useState(false);
  const [hasScannedRooms, setHasScannedRooms] = useState(false);

  const handleScanWifiRooms = useCallback(async () => {
    setScanningRooms(true);
    try {
      await Promise.resolve(onRefreshLanRooms());
      setHasScannedRooms(true);
    } finally {
      setScanningRooms(false);
    }
  }, [onRefreshLanRooms]);

  useEffect(() => {
    if (syncRoomCode) {
      setRoomInput(syncRoomCode);
    }
  }, [syncRoomCode]);

  useEffect(() => {
    if (typeof castStatus.volume === 'number' && Number.isFinite(castStatus.volume)) {
      setCastVol(Math.round(Math.max(0, Math.min(1, castStatus.volume)) * 100));
    }
  }, [castStatus.volume]);

  useEffect(() => {
    if (open && tab === 'sync') {
      void handleScanWifiRooms();
    } else if (open && tab === 'chromecast') {
      void onScanCast();
    }
  }, [open, tab, handleScanWifiRooms, onScanCast]);

  if (!open) return null;

  const handleCopyCode = () => {
    const code = syncRoomCode || roomInput;
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/30 backdrop-blur-[2px] overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl tnhac-glass-3d-modal overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Chromecast và Đồng bộ nhiều thiết bị"
      >
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-4 border-b border-white/50 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Phát Chromecast & Nhiều máy</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {currentTrack ? `Bài đang chọn: ${currentTrack.title}` : 'Chọn bài hát để phát'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/50 transition-colors"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="shrink-0 px-4 sm:px-6 pt-3 sm:pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl tnhac-glass-3d-sub">
            <button
              type="button"
              onClick={() => setTab('chromecast')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === 'chromecast' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cast className="w-3.5 h-3.5" />
              <span>Chromecast</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('sync')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === 'sync' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                Phát cùng nhiều máy
                {syncConnected ? ` (${syncPeers.length})` : ''}
              </span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {tab === 'chromecast' ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <p className="text-xs text-slate-600 leading-relaxed min-w-0">
                  Tìm Google TV, Android TV, loa Google Nest hoặc thiết bị hỗ trợ Google Cast trong cùng mạng Wi-Fi.
                </p>
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  {isCapacitorNative() && onOpenSystemCastChooser && (
                    <button
                      type="button"
                      onClick={onOpenSystemCastChooser}
                      disabled={!currentTrack || castSending}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                      title="Mở hộp thoại chọn Chromecast chuẩn của Google Cast"
                    >
                      <Cast className="w-3.5 h-3.5 text-sky-600" />
                      <span>Hộp thoại Cast</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onScanCast}
                    disabled={castScanning}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${castScanning ? 'animate-spin' : ''}`} />
                    <span>{castScanning ? 'Đang tìm...' : 'Quét thiết bị'}</span>
                  </button>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 cursor-pointer">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Tự chuyển bài khi phát Chromecast</p>
                  <p className="text-[11px] text-slate-500">
                    Giữ máy chủ HTTP NanoHTTPD chạy nền và tự phát bài kế tiếp khi hết bài.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={castAutoNext}
                  onChange={(e) => onChangeCastAutoNext(e.target.checked)}
                  className="w-4 h-4 accent-sky-600 shrink-0"
                />
              </label>

              {castError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {castError}
                </p>
              )}
              {castMessage && (
                <p className="text-xs text-sky-700 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                  {castMessage}
                </p>
              )}

              {castDevices.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center space-y-2">
                  {castScanning ? (
                    <RefreshCw className="w-6 h-6 text-sky-500 mx-auto animate-spin" />
                  ) : (
                    <Cast className="w-6 h-6 text-slate-300 mx-auto" />
                  )}
                  <p className="text-xs text-slate-500">
                    {castScanning
                      ? 'Đang tự động tìm thiết bị Chromecast trên cùng mạng Wi-Fi...'
                      : 'Chưa phát hiện thiết bị Chromecast nào trên Wi-Fi. Danh sách sẽ tự cập nhật khi tìm thấy hoặc bấm "Quét thiết bị".'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                  {castDevices.map((dev) => {
                    const isCastingHere =
                      castActiveDevice?.routeId === dev.routeId ||
                      castActiveDevice?.id === dev.id ||
                      dev.isConnected;
                    return (
                      <div
                        key={dev.routeId || dev.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{dev.name}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {[dev.modelName, dev.description, dev.ip].filter(Boolean).join(' · ') ||
                              'Google Cast Receiver'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!currentTrack || castSending}
                          onClick={() => onCastDevice(dev)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                            isCastingHere
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50'
                          }`}
                        >
                          {castSending ? 'Đang kết nối...' : isCastingHere ? 'Đang phát' : 'Phát lên máy này'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {castActiveDevice && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-800 block truncate">
                        Chromecast: {castActiveDevice.name}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {castStatus.state === 'playing'
                          ? 'Đang phát'
                          : castStatus.state === 'paused'
                            ? 'Đã tạm dừng'
                            : castStatus.state === 'buffering'
                              ? 'Đang đệm...'
                              : 'Đã kết nối'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onPrevTrack && (
                        <button
                          type="button"
                          onClick={onPrevTrack}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                          title="Bài trước"
                        >
                          <SkipBack className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onControlCast('resume')}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                        title="Tiếp tục phát"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onControlCast('pause')}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                        title="Tạm dừng"
                      >
                        <Pause className="w-3.5 h-3.5" />
                      </button>
                      {onNextTrack && (
                        <button
                          type="button"
                          onClick={onNextTrack}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                          title="Bài tiếp theo"
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onControlCast('stop')}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-red-600 hover:bg-red-50"
                        title="Ngắt Chromecast"
                      >
                        <Square className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-3.5 h-3.5 text-slate-500" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={castVol}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setCastVol(v);
                        onControlCast('volume', { volume: v });
                      }}
                      className="flex-1 ttpod-range"
                    />
                    <span className="text-xs font-mono text-slate-600 w-9 text-right">{castVol}%</span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Wifi className="w-3.5 h-3.5 text-sky-600" />
                  <span>Đồng bộ trực tiếp cùng Wi-Fi (Không cần nhập Địa chỉ máy chủ)</span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Phát cùng bài hát qua nhiều điện thoại/máy tính dùng TNhac. Hỗ trợ cả nhạc Offline trong máy qua kết nối P2P cùng mạng Wi-Fi (không tải lên máy chủ).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tên thiết bị của bạn (tự nhận từ tên máy)
                </label>
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => onChangeDeviceName(e.target.value)}
                  placeholder="Tên thiết bị..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
              </div>

              {!syncConnected ? (
                <div className="space-y-4">
                  {/* Discovered rooms on same Wi-Fi */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Phòng đang mở trên cùng Wi-Fi
                      </span>
                      <button
                        type="button"
                        disabled={scanningRooms}
                        onClick={() => void handleScanWifiRooms()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3 h-3 ${scanningRooms ? 'animate-spin' : ''}`} />
                        <span>{scanningRooms ? 'Đang quét...' : 'Quét phòng Wi-Fi'}</span>
                      </button>
                    </div>
                    {discoveredLanRooms.length > 0 ? (
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                        {discoveredLanRooms.map((r) => (
                          <div
                            key={`${r.roomCode}:${r.hostUrl}`}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                Phòng <span className="font-mono text-sky-700">{r.roomCode}</span> · {r.hostName}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setRoomInput(r.roomCode);
                                onJoinSyncRoom(r.roomCode, 'guest');
                              }}
                              className="px-3 py-1 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 shrink-0"
                            >
                              Tham gia
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        {scanningRooms
                          ? 'Đang quét tìm phòng trên cùng mạng Wi-Fi...'
                          : hasScannedRooms
                            ? 'Đã quét Wi-Fi nhưng chưa thấy phòng nào đang mở. Bấm "Tạo phòng mới" hoặc "Tham gia" phòng mặc định bên dưới.'
                            : 'Bấm "Quét phòng Wi-Fi" để tìm phòng đang mở trên cùng mạng.'}
                      </p>
                    )}
                  </div>

                  {/* Manual join or create room */}
                  <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
                    <label className="block text-xs font-medium text-slate-700">
                      Mã phòng nghe chung (mặc định {DEFAULT_SYNC_ROOM_CODE})
                    </label>
                    <input
                      type="text"
                      value={roomInput}
                      onChange={(e) =>
                        setRoomInput(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 12)
                        )
                      }
                      placeholder={DEFAULT_SYNC_ROOM_CODE}
                      className="w-full px-3 py-2 text-sm font-mono uppercase rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-sky-600"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={syncConnecting}
                        onClick={() => {
                          const targetCode = normalizeSyncRoomCode(roomInput);
                          setRoomInput(targetCode);
                          onJoinSyncRoom(targetCode, 'guest');
                        }}
                        className="py-2 px-3 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>{syncConnecting ? 'Đang nối...' : 'Tham gia'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={syncConnecting}
                        onClick={() => {
                          const code = normalizeSyncRoomCode(roomInput);
                          setRoomInput(code);
                          onJoinSyncRoom(code, 'host');
                        }}
                        className="py-2 px-3 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Radio className="w-3.5 h-3.5 shrink-0" />
                        <span>Tạo phòng mới</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-emerald-800">
                          Đã kết nối phòng:
                        </span>
                        <span className="font-mono text-sm font-bold text-slate-900">{syncRoomCode}</span>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="p-1 rounded-md text-slate-500 hover:bg-white"
                          title="Sao chép mã phòng"
                        >
                          {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Vai trò: {syncRole === 'host' ? 'Máy phát chính (Host)' : 'Máy nghe đồng bộ (Guest)'}
                        {syncRttMs > 0 ? ` · Độ trễ ${syncRttMs} ms` : ''}
                        {syncModeLabel ? ` · ${syncModeLabel}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onLeaveSyncRoom}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 shrink-0"
                    >
                      Rời phòng
                    </button>
                  </div>

                  {/* Peers list */}
                  <div className="space-y-1.5 pt-2 border-t border-emerald-200/60">
                    <p className="text-xs font-semibold text-slate-700">
                      Thiết bị trong phòng ({syncPeers.length})
                    </p>
                    <div className="space-y-1">
                      {syncPeers.map((peer) => (
                        <div
                          key={peer.clientId}
                          className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white border border-slate-200/70"
                        >
                          <span className="font-medium text-slate-800 truncate">{peer.deviceName}</span>
                          <span className="text-[11px] font-mono text-slate-500 shrink-0">
                            {peer.role === 'host' ? 'Máy phát' : 'Máy nghe'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* P2P Offline Transfer Progress */}
                  {p2pStatus !== 'idle' && p2pMessage && (
                    <div className="rounded-lg bg-white border border-slate-200 px-3 py-2 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-700 font-medium">{p2pMessage}</span>
                        {p2pStatus === 'transferring' && (
                          <span className="font-mono text-sky-700">{p2pProgress}%</span>
                        )}
                      </div>
                      {p2pStatus === 'transferring' && (
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-sky-600 transition-all duration-150"
                            style={{ width: `${p2pProgress}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {syncError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {syncError}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
