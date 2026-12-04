import {
  Check,
  Copy,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Shuffle,
  Square,
  Tv,
  Users,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DlnaDevice } from '../hooks/useDlnaCast';
import { generateRoomCode, type SyncPeerInfo } from '../hooks/useMultiDeviceSync';
import type { P2pTransferStatus } from '../hooks/useWifiP2pAudio';
import type { Track } from '../types/music';
import type { NativeLanSyncRoomInfo } from '../utils/offlineScanner';

interface CastModalProps {
  open: boolean;
  onClose: () => void;
  currentTrack: Track | null;
  // DLNA props
  dlnaDevices: DlnaDevice[];
  dlnaScanning: boolean;
  dlnaCasting: boolean;
  dlnaActiveDevice: DlnaDevice | null;
  dlnaMessage: string;
  dlnaError: string;
  onScanDlna: () => void;
  onCastDlna: (device: DlnaDevice) => void;
  onControlDlna: (
    action: 'pause' | 'resume' | 'stop' | 'seek' | 'volume',
    opts?: { seekSec?: number; volume?: number }
  ) => void;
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
  onRefreshLanRooms: () => void;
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
  dlnaDevices,
  dlnaScanning,
  dlnaCasting,
  dlnaActiveDevice,
  dlnaMessage,
  dlnaError,
  onScanDlna,
  onCastDlna,
  onControlDlna,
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
  const [tab, setTab] = useState<'dlna' | 'sync'>('dlna');
  const [roomInput, setRoomInput] = useState(() => syncRoomCode || '');
  const [dlnaVol, setDlnaVol] = useState(70);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (syncRoomCode) {
      setRoomInput(syncRoomCode);
    }
  }, [syncRoomCode]);

  useEffect(() => {
    if (open && tab === 'sync') {
      onRefreshLanRooms();
    }
  }, [open, tab, onRefreshLanRooms]);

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/30 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Phát DLNA và Đồng bộ nhiều thiết bị"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Phát ra thiết bị & Nhiều máy</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {currentTrack ? `Bài đang chọn: ${currentTrack.title}` : 'Chọn bài hát để phát'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => setTab('dlna')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === 'dlna' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Phát DLNA / UPnP</span>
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
          {tab === 'dlna' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Tìm Smart TV, loa Wi-Fi hoặc dàn âm thanh hỗ trợ DLNA/UPnP trong cùng mạng Wi-Fi.
                </p>
                <button
                  type="button"
                  onClick={onScanDlna}
                  disabled={dlnaScanning}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dlnaScanning ? 'animate-spin' : ''}`} />
                  <span>{dlnaScanning ? 'Đang tìm...' : 'Quét thiết bị'}</span>
                </button>
              </div>

              {dlnaError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {dlnaError}
                </p>
              )}
              {dlnaMessage && (
                <p className="text-xs text-sky-700 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                  {dlnaMessage}
                </p>
              )}

              {dlnaDevices.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center space-y-2">
                  <Tv className="w-6 h-6 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Bấm "Quét thiết bị" để dò TV / loa DLNA trên cùng Wi-Fi.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                  {dlnaDevices.map((dev) => {
                    const isCastingHere = dlnaActiveDevice?.controlUrl === dev.controlUrl;
                    return (
                      <div
                        key={dev.controlUrl}
                        className="px-4 py-3 flex items-center justify-between gap-3 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{dev.name}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {[dev.manufacturer, dev.modelName, dev.ip].filter(Boolean).join(' · ') ||
                              'DLNA Renderer'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!currentTrack || dlnaCasting}
                          onClick={() => onCastDlna(dev)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                            isCastingHere
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50'
                          }`}
                        >
                          {dlnaCasting ? 'Đang gửi...' : isCastingHere ? 'Đang phát' : 'Phát lên máy này'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {dlnaActiveDevice && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Điều khiển: {dlnaActiveDevice.name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onControlDlna('resume')}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                        title="Tiếp tục phát"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onControlDlna('pause')}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                        title="Tạm dừng"
                      >
                        <Pause className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onControlDlna('stop')}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-red-600 hover:bg-red-50"
                        title="Dừng phát"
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
                      value={dlnaVol}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setDlnaVol(v);
                        onControlDlna('volume', { volume: v });
                      }}
                      className="flex-1 ttpod-range"
                    />
                    <span className="text-xs font-mono text-slate-600 w-9 text-right">{dlnaVol}%</span>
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
                        onClick={onRefreshLanRooms}
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Quét phòng Wi-Fi</span>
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
                              onClick={() => onJoinSyncRoom(r.roomCode, 'guest')}
                              className="px-3 py-1 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 shrink-0"
                            >
                              Tham gia
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Chưa thấy phòng nào đang mở. Bạn có thể tạo phòng mới hoặc nhập mã phòng bên dưới.
                      </p>
                    )}
                  </div>

                  {/* Manual join or create room */}
                  <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-slate-700">
                        Mã phòng nghe chung
                      </label>
                      <button
                        type="button"
                        disabled={syncConnecting}
                        onClick={() => setRoomInput(generateRoomCode())}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:underline disabled:opacity-50"
                        title="Tạo mã phòng ngẫu nhiên"
                      >
                        <Shuffle className="w-3 h-3" />
                        <span>Mã ngẫu nhiên</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={roomInput}
                      onChange={(e) =>
                        setRoomInput(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 8)
                        )
                      }
                      placeholder="Nhập mã phòng (tự tạo nếu để trống)"
                      className="w-full px-3 py-2 text-sm font-mono uppercase rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-sky-600"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={syncConnecting}
                        onClick={() => {
                          const clean = roomInput
                            .trim()
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 8);
                          const targetCode =
                            clean ||
                            (discoveredLanRooms.length === 1
                              ? discoveredLanRooms[0].roomCode
                              : '');
                          if (targetCode && targetCode !== roomInput) {
                            setRoomInput(targetCode);
                          }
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
                          const clean = roomInput
                            .trim()
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 8);
                          const code = clean || generateRoomCode();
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
