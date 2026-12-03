import dgram from 'node:dgram';
import os from 'node:os';

export interface DlnaDevice {
  id: string;
  name: string;
  manufacturer?: string;
  modelName?: string;
  controlUrl: string;
  renderingControlUrl?: string;
  location: string;
  ip?: string;
}

function isPrivateLanHostname(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '');
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(clean)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean)) return true;
  const m172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(clean);
  if (m172) {
    const second = Number(m172[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

function validateSafeDlnaUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:') {
    throw new Error('Chỉ hỗ trợ thiết bị DLNA qua HTTP nội bộ.');
  }
  if (!isPrivateLanHostname(parsed.hostname)) {
    throw new Error('Địa chỉ thiết bị DLNA phải nằm trong mạng Wi-Fi / LAN nội bộ.');
  }
  return parsed;
}

export function getLanIpv4Addresses(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  // Prefer 192.168.x.x first
  return ips.sort((a, b) => {
    const scoreA = a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : 2;
    const scoreB = b.startsWith('192.168.') ? 0 : b.startsWith('10.') ? 1 : 2;
    return scoreA - scoreB;
  });
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractXmlTag(xml: string, tag: string): string {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}[^>]*>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tag}>`, 'i');
  const m = re.exec(xml);
  return m?.[1]?.trim() || '';
}

function resolveServiceControlUrl(xml: string, baseUrl: URL, serviceFragment: string): string {
  const serviceRegex = /<service>([\s\S]*?)<\/service>/gi;
  let match: RegExpExecArray | null;
  while ((match = serviceRegex.exec(xml)) !== null) {
    const block = match[1];
    if (block.toLowerCase().includes(serviceFragment.toLowerCase())) {
      const control = extractXmlTag(block, 'controlURL');
      if (control) {
        return new URL(control, baseUrl).toString();
      }
    }
  }
  return '';
}

async function fetchDeviceDescription(location: string): Promise<DlnaDevice | null> {
  try {
    const safeLoc = validateSafeDlnaUrl(location);
    const res = await fetch(safeLoc.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(2200),
    });
    if (!res.ok) return null;
    const xml = await res.text();
    const controlUrl = resolveServiceControlUrl(xml, safeLoc, 'AVTransport');
    if (!controlUrl) return null;

    const renderingControlUrl = resolveServiceControlUrl(xml, safeLoc, 'RenderingControl') || undefined;
    const name = extractXmlTag(xml, 'friendlyName') || `Thiết bị DLNA (${safeLoc.hostname})`;
    const manufacturer = extractXmlTag(xml, 'manufacturer') || undefined;
    const modelName = extractXmlTag(xml, 'modelName') || undefined;
    const udn = extractXmlTag(xml, 'UDN') || controlUrl;

    return {
      id: udn,
      name,
      manufacturer,
      modelName,
      controlUrl,
      renderingControlUrl,
      location: safeLoc.toString(),
      ip: safeLoc.hostname,
    };
  } catch {
    return null;
  }
}

export async function discoverDlnaDevices(timeoutMs = 2800): Promise<DlnaDevice[]> {
  const locations = new Set<string>();
  const targets = [
    'urn:schemas-upnp-org:service:AVTransport:1',
    'urn:schemas-upnp-org:device:MediaRenderer:1',
    'ssdp:all',
  ];

  await new Promise<void>((resolve) => {
    let socket: dgram.Socket;
    try {
      socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    } catch {
      resolve();
      return;
    }

    let closed = false;
    const done = () => {
      if (closed) return;
      closed = true;
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve();
    };

    const timer = setTimeout(done, Math.min(Math.max(timeoutMs, 1000), 6000));

    socket.on('error', () => {
      clearTimeout(timer);
      done();
    });

    socket.on('message', (msg) => {
      const text = msg.toString('utf8');
      const locMatch = /^LOCATION:\s*(.+)$/im.exec(text);
      if (locMatch?.[1]) {
        const loc = locMatch[1].trim();
        if (loc.startsWith('http://')) {
          locations.add(loc);
        }
      }
    });

    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
        for (const st of targets) {
          const payload = Buffer.from(
            [
              'M-SEARCH * HTTP/1.1',
              'HOST: 239.255.255.250:1900',
              'MAN: "ssdp:discover"',
              'MX: 2',
              `ST: ${st}`,
              '',
              '',
            ].join('\r\n'),
            'utf8'
          );
          socket.send(payload, 0, payload.length, 1900, '239.255.255.250');
        }
      } catch {
        clearTimeout(timer);
        done();
      }
    });
  });

  const resolved = await Promise.all(Array.from(locations).map((loc) => fetchDeviceDescription(loc)));
  const uniqueByControl = new Map<string, DlnaDevice>();
  for (const dev of resolved) {
    if (dev && !uniqueByControl.has(dev.controlUrl)) {
      uniqueByControl.set(dev.controlUrl, dev);
    }
  }
  return Array.from(uniqueByControl.values());
}

async function sendSoapAction(
  controlUrl: string,
  serviceType: string,
  action: string,
  bodyXml: string
): Promise<void> {
  const safeUrl = validateSafeDlnaUrl(controlUrl);
  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
  <s:Body>
    <u:${action} xmlns:u="${serviceType}">
      ${bodyXml}
    </u:${action}>
  </s:Body>
</s:Envelope>`;

  const res = await fetch(safeUrl.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/xml; charset="utf-8"',
      SOAPACTION: `"${serviceType}#${action}"`,
    },
    body: envelope,
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Thiết bị DLNA từ chối lệnh ${action} (${res.status}): ${text.slice(0, 140)}`);
  }
}

export async function castToDlnaDevice(params: {
  controlUrl: string;
  streamUrl: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  mimeType?: string;
}): Promise<void> {
  const serviceType = 'urn:schemas-upnp-org:service:AVTransport:1';
  const mime = params.mimeType || 'audio/mpeg';
  const didl = `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">
  <item id="0" parentID="-1" restricted="1">
    <dc:title>${escapeXml(params.title || 'TNhac Audio')}</dc:title>
    <dc:creator>${escapeXml(params.artist || 'TNhac')}</dc:creator>
    <upnp:artist>${escapeXml(params.artist || 'TNhac')}</upnp:artist>
    ${params.album ? `<upnp:album>${escapeXml(params.album)}</upnp:album>` : ''}
    ${params.coverUrl ? `<upnp:albumArtURI>${escapeXml(params.coverUrl)}</upnp:albumArtURI>` : ''}
    <upnp:class>object.item.audioItem.musicTrack</upnp:class>
    <res protocolInfo="http-get:*:${escapeXml(mime)}:*">${escapeXml(params.streamUrl)}</res>
  </item>
</DIDL-Lite>`;

  await sendSoapAction(
    params.controlUrl,
    serviceType,
    'SetAVTransportURI',
    `<InstanceID>0</InstanceID>
     <CurrentURI>${escapeXml(params.streamUrl)}</CurrentURI>
     <CurrentURIMetaData>${escapeXml(didl)}</CurrentURIMetaData>`
  );

  await sendSoapAction(
    params.controlUrl,
    serviceType,
    'Play',
    `<InstanceID>0</InstanceID><Speed>1</Speed>`
  );
}

function formatDlnaTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export async function controlDlnaDevice(params: {
  controlUrl: string;
  renderingControlUrl?: string;
  action: 'pause' | 'resume' | 'stop' | 'seek' | 'volume';
  seekSec?: number;
  volume?: number;
}): Promise<void> {
  const avService = 'urn:schemas-upnp-org:service:AVTransport:1';
  const rcService = 'urn:schemas-upnp-org:service:RenderingControl:1';

  switch (params.action) {
    case 'pause':
      await sendSoapAction(params.controlUrl, avService, 'Pause', `<InstanceID>0</InstanceID>`);
      return;
    case 'resume':
      await sendSoapAction(
        params.controlUrl,
        avService,
        'Play',
        `<InstanceID>0</InstanceID><Speed>1</Speed>`
      );
      return;
    case 'stop':
      await sendSoapAction(params.controlUrl, avService, 'Stop', `<InstanceID>0</InstanceID>`);
      return;
    case 'seek':
      await sendSoapAction(
        params.controlUrl,
        avService,
        'Seek',
        `<InstanceID>0</InstanceID><Unit>REL_TIME</Unit><Target>${formatDlnaTime(params.seekSec || 0)}</Target>`
      );
      return;
    case 'volume': {
      const targetUrl = params.renderingControlUrl || params.controlUrl.replace(/AVTransport/i, 'RenderingControl');
      const vol = Math.max(0, Math.min(100, Math.round(params.volume ?? 70)));
      await sendSoapAction(
        targetUrl,
        rcService,
        'SetVolume',
        `<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>${vol}</DesiredVolume>`
      );
      return;
    }
  }
}
