import {
  Cast,
  Check,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Speaker,
  Tv,
  Users,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DlnaDevice } from '../hooks/useDlnaCast';
import type { SyncClientInfo, SyncRoomState } from '../hooks/useMultiDeviceSync';
import type { WifiP2pTransferStatus } from '../hooks/useWifiP2pAudio';
import type { Track } from '../types/music';

interface CastModalProps {
  open: boolean;
  onClose: () => void;
  currentTrack: Track | null;
  // DLNA / UPnP props
  dlnaDevices: DlnaDevice[];
  dlnaScanning: boolean;
  dlnaProbing: boolean;
  castConnected: boolean;
  castDeviceName: string;
  connectedDeviceId?: string;
  castPlaying: boolean;
  castVolume: number;
  castStatusText: string;
  hasRenderingVolumeControl: boolean;
  onScanDlna: () => void;
  onProbeDlna: (address: string) => Promise<DlnaDevice | null>;
  onPlayOnDlna: (device: DlnaDevice) => Promise<boolean>;
  onToggleCastPlayPause: () => void;
  onChangeCastVolume: (vol: number) => void;
  onStopCasting: () => void;
  // Multi-device sync props
  syncClientId: string;
  syncJoined: boolean;
  syncConnecting: boolean;
  syncWsConnected: boolean;
  syncRoomId: string;
  syncDeviceName: string;
  syncClients: SyncClientInfo[];
  syncRoomState: SyncRoomState | null;
  syncError: string;
  wifiP2pStatus?: WifiP2pTransferStatus | null;
  onJoinSyncRoom: (roomId: string, deviceName: string) => void;
  onLeaveSyncRoom: () => void;
}

export function CastModal({
  open,
  onClose,
  currentTrack,
  dlnaDevices,
  dlnaScanning,
  dlnaProbing,
  castConnected,
  castDeviceName,
  connectedDeviceId,
  castPlaying,
  castVolume,
  castStatusText,
  hasRenderingVolumeControl,
  onScanDlna,
  onProbeDlna,
  onPlayOnDlna,
  onToggleCastPlayPause,
  onChangeCastVolume,
  onStopCasting,
  syncClientId,
  syncJoined,
  syncConnecting,
  syncWsConnected,
  syncRoomId,
  syncDeviceName,
  syncClients,
  syncRoomState,
  syncError,
  wifiP2pStatus,
  onJoinSyncRoom,
  onLeaveSyncRoom,
}: CastModalProps) {
  const [activeSubTab, setActiveSubTab] = useState<'dlna' | 'sync'>('dlna');
  const [manualAddress, setManualAddress] = useState('');
  const [connectingDeviceId, setConnectingDeviceId] = useState<string | null>(null);
  const [roomInput, setRoomInput] = useState(syncRoomId);
  const [nameInput, setNameInput] = useState(syncDeviceName);
  const nameEditedRef = useRef(false);

  useEffect(() => {
    if (!syncJoined && !nameEditedRef.current && syncDeviceName) {
      setNameInput(syncDeviceName);
    }
  }, [syncDeviceName, syncJoined]);

  useEffect(() => {
    if (!open) {
      nameEditedRef.current = false;
    }
  }, [open]);

  if (!open) return null;

  const handleManualConnect = async () => {
    const dev = await onProbeDlna(manualAddress);
    if (dev) {
      setConnectingDeviceId(dev.id);
      await onPlayOnDlna(dev);
      setConnectingDeviceId(null);
    }
  };

  const handlePlayDevice = async (dev: DlnaDevice) => {
    setConnectingDeviceId(dev.id);
    await onPlayOnDlna(dev);
    setConnectingDeviceId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                castConnected || syncJoined
                  ? 'bg-sky-600 text-white'
                  : 'bg-sky-50 text-sky-600 border border-sky-200/70'
              }`}
            >
              <Cast className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                {castConnected
                  ? `Đang phát DLNA tới ${castDeviceName}`
                  : syncJoined
                    ? `Đang đồng bộ phòng ${syncRoomState?.roomId || roomInput}`
                    : 'Phát qua DLNA / UPnP & Nhiều thiết bị'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Truyền TV/loa qua DLNA/UPnP hoặc nghe cùng lúc trên nhiều máy
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ kết nối"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => setActiveSubTab('dlna')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                activeSubTab === 'dlna'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>DLNA / UPnP</span>
              {castConnected && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('sync')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                activeSubTab === 'sync'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Phát cùng nhiều máy</span>
              {syncJoined && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-sky-100 text-sky-700 font-mono">
                  {syncClients.length}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {activeSubTab === 'dlna' ? (
            <>
              {castStatusText && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                  {castStatusText}
                </p>
              )}

              {castConnected && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Wifi className="w-4 h-4 text-sky-600 shrink-0" />
                      <span className="text-xs font-bold text-slate-900 truncate">
                        Đang kết nối: {castDeviceName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onStopCasting}
                      className="text-xs font-semibold text-rose-600 hover:underline shrink-0"
                    >
                      Ngắt kết nối
                    </button>
                  </div>

                  {currentTrack && (
                    <div className="rounded-xl border border-slate-200/80 bg-white p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {currentTrack.title}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{currentTrack.artist}</p>
                      </div>
                      <button
                        type="button"
                        onClick={onToggleCastPlayPause}
                        className="w-9 h-9 rounded-full bg-sky-600 text-white hover:bg-sky-700 flex items-center justify-center shrink-0"
                        aria-label={castPlaying ? 'Tạm dừng trên thiết bị DLNA' : 'Phát trên thiết bị DLNA'}
                      >
                        {castPlaying ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4 ml-0.5" />
                        )}
                      </button>
                    </div>
                  )}

                  {hasRenderingVolumeControl && (
                    <div className="flex items-center gap-3">
                      <Volume2 className="w-4 h-4 text-slate-500 shrink-0" />
                      <input
                        type="range"
                        aria-label="Âm lượng thiết bị DLNA"
                        min={0}
                        max={1}
                        step={0.05}
                        value={castVolume}
                        onChange={(e) => onChangeCastVolume(Number(e.target.value))}
                        className="flex-1 ttpod-range"
                      />
                      <span className="text-xs font-mono text-slate-600 w-9 text-right tabular-nums">
                        {Math.round(castVolume * 100)}%
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">
                  Thiết bị DLNA / UPnP trong mạng Wi-Fi
                </p>
                <button
                  type="button"
                  disabled={dlnaScanning}
                  onClick={onScanDlna}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dlnaScanning ? 'animate-spin' : ''}`} />
                  <span>{dlnaScanning ? 'Đang quét...' : 'Quét DLNA'}</span>
                </button>
              </div>

              {dlnaDevices.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-1.5">
                  <Speaker className="w-5 h-5 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600">
                    {dlnaScanning
                      ? 'Đang gửi tín hiệu SSDP tìm Smart TV, Android TV, loa DLNA...'
                      : 'Bấm "Quét DLNA" để tự tìm TV/loa hỗ trợ DLNA/UPnP cùng Wi-Fi.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                  {dlnaDevices.map((dev) => {
                    const isActive = connectedDeviceId === dev.id;
                    const isConnecting = connectingDeviceId === dev.id;
                    return (
                      <div
                        key={dev.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                          isActive ? 'bg-sky-50/70' : 'bg-white hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {dev.friendlyName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {dev.host}
                            {dev.modelName ? ` · ${dev.modelName}` : ''}
                            {dev.manufacturer ? ` · ${dev.manufacturer}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isConnecting || !currentTrack}
                          onClick={() => handlePlayDevice(dev)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors shrink-0 ${
                            isActive
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50'
                          }`}
                        >
                          {isConnecting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isActive ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : null}
                          <span>{isActive ? 'Đang phát' : 'Phát qua DLNA'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Manual IP / XML Location Probe */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Kết nối nhanh bằng IP thiết bị (nếu TV chặn quét multicast)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualAddress}
                    onChange={(e) => setManualAddress(e.target.value)}
                    placeholder="Ví dụ: 192.168.1.55 hoặc http://192.168.1.55:49152/description.xml"
                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-sky-600 text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={dlnaProbing || !manualAddress.trim()}
                    onClick={handleManualConnect}
                    className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {dlnaProbing ? 'Đang dò...' : 'Kết nối IP'}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600 leading-relaxed space-y-1">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Radio className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Phát cùng 1 bài hát đồng bộ trên nhiều thiết bị</span>
                </div>
                <p>
                  Nhập cùng <strong className="text-slate-900">Mã phòng</strong> trên các thiết bị
                  cùng mạng Wi-Fi mở app TNhac. Hỗ trợ đồng bộ cả{' '}
                  <strong className="text-slate-900">Nhạc Online</strong> lẫn{' '}
                  <strong className="text-slate-900">Nhạc Offline</strong> (truyền trực tiếp ngang
                  hàng qua Wi-Fi, không đưa lên máy chủ).
                </p>
              </div>

              {syncError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  {syncError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Mã phòng chung</label>
                  <input
                    type="text"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                    disabled={syncJoined}
                    placeholder="TNHAC"
                    className="w-full px-3 py-2 text-xs font-mono uppercase rounded-xl border border-slate-200 bg-white disabled:bg-slate-100 text-slate-900 focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Tên thiết bị này
                  </label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      nameEditedRef.current = true;
                      setNameInput(e.target.value);
                    }}
                    disabled={syncJoined}
                    placeholder={syncDeviceName || 'Tên máy'}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white disabled:bg-slate-100 text-slate-900 focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              {syncJoined ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-emerald-900">
                        {syncWsConnected
                          ? `Đã tham gia phòng ${syncRoomState?.roomId || roomInput}`
                          : 'Đang kết nối lại máy chủ đồng bộ...'}
                      </p>
                      <p className="text-[11px] text-emerald-700 truncate">
                        {syncRoomState?.trackMeta
                          ? `Đang đồng bộ: ${syncRoomState.trackMeta.title} (${
                              syncRoomState.isPlaying ? 'Đang phát' : 'Tạm dừng'
                            }${
                              syncRoomState.trackMeta.source === 'offline'
                                ? wifiP2pStatus && wifiP2pStatus.trackId === syncRoomState.trackId
                                  ? wifiP2pStatus.mode === 'sending'
                                    ? ` · Đang gửi Wi-Fi ${wifiP2pStatus.progressPct}%`
                                    : ` · Đang nhận Wi-Fi ${wifiP2pStatus.progressPct}%`
                                  : ' · Trực tiếp Wi-Fi (Offline)'
                                : ''
                            })`
                          : 'Chờ chọn bài hát để đồng bộ'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onLeaveSyncRoom}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 shrink-0"
                    >
                      Rời phòng
                    </button>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      Thiết bị đang nghe chung ({syncClients.length})
                    </p>
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                      {syncClients.map((client) => {
                        const isSelf = client.clientId === syncClientId;
                        return (
                          <div
                            key={client.clientId}
                            className="px-3.5 py-2 flex items-center justify-between gap-2 bg-white text-xs"
                          >
                            <span className="font-medium text-slate-900 truncate">
                              {client.deviceName}
                            </span>
                            {isSelf && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-sky-100 text-sky-700 shrink-0">
                                Máy này
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={syncConnecting}
                  onClick={() => onJoinSyncRoom(roomInput, nameInput)}
                  className="w-full py-2.5 px-4 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
                >
                  {syncConnecting
                    ? 'Đang kết nối phòng...'
                    : `Tham gia phòng đồng bộ (${roomInput.trim() || 'TNHAC'})`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
