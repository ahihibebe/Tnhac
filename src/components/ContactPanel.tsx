import { Check, Cloud, Copy, Mail, MessageSquare, Music2, ShieldCheck } from 'lucide-react';
import { useState, type CSSProperties, type FormEvent } from 'react';
import type { B2ConfigStatus } from '../types/music';

interface ContactPanelProps {
  surfaceStyle: CSSProperties;
  b2Status: B2ConfigStatus;
  onOpenSettings: () => void;
}

const CONTACT_EMAIL = 'xizaiwap@gmail.com';

export function ContactPanel({
  surfaceStyle,
  b2Status,
  onOpenSettings,
}: ContactPanelProps) {
  const [copied, setCopied] = useState(false);
  const [senderName, setSenderName] = useState('');
  const [message, setMessage] = useState('');
  const [sentNotice, setSentNotice] = useState(false);

  const handleCopyEmail = () => {
    navigator.clipboard?.writeText(CONTACT_EMAIL).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleSendNote = (e: FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    const subject = encodeURIComponent(
      `[TNhac] Liên hệ từ ${senderName.trim() || 'Người nghe'}`
    );
    const body = encodeURIComponent(message.trim());
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
    setSentNotice(true);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* TApp Contact Header Card */}
      <section
        style={surfaceStyle}
        className="rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-xs space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200/80 flex items-center justify-center text-sky-600 shrink-0">
              <Music2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Liên hệ TNhac</h1>
              <p className="text-sm text-slate-500">
                Hỗ trợ kỹ thuật, góp ý tính năng và đồng bộ kho nhạc cá nhân
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            Mở Cài đặt & Quản trị
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="rounded-xl border border-slate-200/80 bg-white/75 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Mail className="w-4 h-4 text-sky-600" />
              <span>Email quản trị viên</span>
            </div>
            <p className="text-sm font-mono font-medium text-slate-900 break-all">
              {CONTACT_EMAIL}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyEmail}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Đã sao chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Sao chép email</span>
                  </>
                )}
              </button>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 text-white hover:bg-sky-700 transition-colors"
              >
                Gửi thư ngay
              </a>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white/75 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Cloud className="w-4 h-4 text-sky-600" />
              <span>Kho lưu trữ đám mây</span>
            </div>
            <p className="text-sm font-semibold text-slate-900">
              {b2Status.configured
                ? `Backblaze B2 · ${b2Status.bucketName}`
                : 'Backblaze B2 (Chưa kết nối)'}
            </p>
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>Hỗ trợ nghe Online & quét thư mục Download Offline</span>
            </p>
          </div>
        </div>
      </section>

      {/* Quick Message Form */}
      <form
        onSubmit={handleSendNote}
        style={surfaceStyle}
        className="rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-xs space-y-4"
      >
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-sky-600" />
          <h2 className="text-base font-bold text-slate-900">Gửi phản hồi nhanh</h2>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tên của bạn
            </label>
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Ví dụ: Minh Tuấn"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nội dung liên hệ / yêu cầu thêm nhạc
            </label>
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Nhập lời nhắn gửi tới quản trị viên TNhac..."
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
            />
          </div>
        </div>

        {sentNotice && (
          <p className="text-xs font-medium text-emerald-700">
            Đã mở ứng dụng thư mặc định để gửi tới {CONTACT_EMAIL}.
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-5 py-2 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition-colors"
          >
            Gửi liên hệ
          </button>
        </div>
      </form>
    </div>
  );
}
