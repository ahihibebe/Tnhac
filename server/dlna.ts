import dgram from 'node:dgram';
import net from 'node:net';
import os from 'node:os';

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

function isPrivateLanIpv4(ip: string): boolean {
  if (net.isIPv4(ip) === false) return false;
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  return false;
}

export function assertSafeLanDlnaUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:') {
    throw new Error('Chỉ hỗ trợ giao thức HTTP nội bộ cho thiết bị DLNA/UPnP.');
  }
  const host = parsed.hostname;
  if (!isPrivateLanIpv4(host)) {
    throw new Error('Địa chỉ DLNA/UPnP phải là IP mạng LAN nội bộ (192.168.x.x / 10.x.x.x / 172.16-31.x.x).');
  }
  return parsed;
}

export function getLocalLanIpv4(): string | null {
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal && isPrivateLanIpv4(entry.address)) {
        return entry.address;
      }
    }
  }
  return null;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function extractXmlTag(xml: string, tag: string): string {
  const regex = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[a-zA-Z0-9_-]+:)?${tag}>`, 'i');
  const match = regex.exec(xml);
  return match ? decodeXmlEntities(match[1]) : '';
}

function extractServiceControlUrl(xml: string, serviceTypeKeyword: string, baseUrl: string): string {
  const serviceRegex = /<service[^>]*>([\s\S]*?)<\/service>/gi;
  let match: RegExpExecArray | null;
  while ((match = serviceRegex.exec(xml)) !== null) {
    const block = match[1];
    const serviceType = extractXmlTag(block, 'serviceType');
    if (serviceType.toLowerCase().includes(serviceTypeKeyword.toLowerCase())) {
      const controlPath = extractXmlTag(block, 'controlURL');
      if (controlPath) {
        try {
          return new URL(controlPath, baseUrl).toString();
        } catch {
          return '';
        }
      }
    }
  }
  return '';
}

export async function probeDlnaDeviceByLocation(locationUrl: string): Promise<DlnaDevice | null> {
  let safeUrl: URL;
  try {
    safeUrl = assertSafeLanDlnaUrl(locationUrl);
  } catch {
    return null;
  }

  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const xml = await res.text();
    const urlBase = extractXmlTag(xml, 'URLBase') || `${safeUrl.protocol}//${safeUrl.host}`;
    const avTransportControlUrl = extractServiceControlUrl(xml, 'AVTransport', urlBase);
    if (!avTransportControlUrl) return null;

    // Verify control URL is also on LAN
    assertSafeLanDlnaUrl(avTransportControlUrl);

    const renderingControlUrl = extractServiceControlUrl(xml, 'RenderingControl', urlBase) || undefined;
    if (renderingControlUrl) {
      assertSafeLanDlnaUrl(renderingControlUrl);
    }

    const friendlyName =
      extractXmlTag(xml, 'friendlyName') || `DLNA Renderer (${safeUrl.hostname})`;
    const manufacturer = extractXmlTag(xml, 'manufacturer') || undefined;
    const modelName = extractXmlTag(xml, 'modelName') || undefined;

    return {
      id: `${safeUrl.host}:${avTransportControlUrl}`,
      friendlyName,
      manufacturer,
      modelName,
      locationUrl: safeUrl.toString(),
      host: safeUrl.hostname,
      avTransportControlUrl,
      renderingControlUrl,
    };
  } catch {
    return null;
  }
}

export async function probeDlnaFromHostOrUrl(input: string): Promise<DlnaDevice | null> {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    return probeDlnaDeviceByLocation(trimmed);
  }

  // User entered IP or IP:port
  const normalizedHost = trimmed.replace(/\/+$/, '');
  const hasPort = /:\d+$/.test(normalizedHost);
  const candidates = hasPort
    ? [
        `http://${normalizedHost}/description.xml`,
        `http://${normalizedHost}/dmr/description.xml`,
        `http://${normalizedHost}/DeviceDescription.xml`,
        `http://${normalizedHost}/`,
      ]
    : [
        `http://${normalizedHost}:49152/description.xml`,
        `http://${normalizedHost}:8200/rootDesc.xml`,
        `http://${normalizedHost}:1400/xml/device_description.xml`,
        `http://${normalizedHost}:9197/dmr`,
        `http://${normalizedHost}:38400/description.xml`,
        `http://${normalizedHost}:8060/`,
      ];

  for (const url of candidates) {
    const dev = await probeDlnaDeviceByLocation(url);
    if (dev) return dev;
  }
  return null;
}

export async function discoverDlnaDevices(timeoutMs = 2000): Promise<DlnaDevice[]> {
  const locations = new Set<string>();

  await new Promise<void>((resolve) => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      try {
        socket.close();
      } catch {
        // Ignore close error
      }
      resolve();
    };

    const timer = setTimeout(finish, timeoutMs);

    socket.on('error', () => {
      clearTimeout(timer);
      finish();
    });

    socket.on('message', (msg) => {
      const text = msg.toString('utf8');
      const match = /^LOCATION:\s*(.+)$/im.exec(text);
      if (match && match[1]) {
        locations.add(match[1].trim());
      }
    });

    socket.bind(0, () => {
      const searchTargets = [
        'urn:schemas-upnp-org:service:AVTransport:1',
        'urn:schemas-upnp-org:device:MediaRenderer:1',
      ];
      for (const st of searchTargets) {
        const packet = Buffer.from(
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
        socket.send(packet, 0, packet.length, 1900, '239.255.255.250', () => {});
      }
    });
  });

  const settled = await Promise.all(
    Array.from(locations).map((loc) => probeDlnaDeviceByLocation(loc))
  );

  const byId = new Map<string, DlnaDevice>();
  for (const dev of settled) {
    if (dev && !byId.has(dev.id)) {
      byId.set(dev.id, dev);
    }
  }
  return Array.from(byId.values());
}

async function sendUpnpSoapAction(params: {
  controlUrl: string;
  serviceUrn: string;
  action: string;
  bodyXml: string;
}): Promise<void> {
  const safeUrl = assertSafeLanDlnaUrl(params.controlUrl);
  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
  <s:Body>
    <u:${params.action} xmlns:u="${params.serviceUrn}">
      ${params.bodyXml}
    </u:${params.action}>
  </s:Body>
</s:Envelope>`;

  const res = await fetch(safeUrl.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/xml; charset="utf-8"',
      SOAPACTION: `"${params.serviceUrn}#${params.action}"`,
    },
    body: envelope,
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Thiết bị DLNA phản hồi lỗi (${res.status}): ${errBody.slice(0, 180)}`);
  }
}

export async function dlnaSetUriAndPlay(params: {
  avTransportControlUrl: string;
  audioUrl: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  mimeType?: string;
}): Promise<void> {
  const mime = params.mimeType || 'audio/mpeg';
  const didl = `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">
  <item id="tnhac-0" parentID="-1" restricted="1">
    <dc:title>${escapeXml(params.title || 'TNhac Audio')}</dc:title>
    <upnp:artist>${escapeXml(params.artist || 'TNhac')}</upnp:artist>
    <upnp:album>${escapeXml(params.album || 'TNhac')}</upnp:album>
    ${params.coverUrl ? `<upnp:albumArtURI>${escapeXml(params.coverUrl)}</upnp:albumArtURI>` : ''}
    <upnp:class>object.item.audioItem.musicTrack</upnp:class>
    <res protocolInfo="http-get:*:${escapeXml(mime)}:*">${escapeXml(params.audioUrl)}</res>
  </item>
</DIDL-Lite>`;

  await sendUpnpSoapAction({
    controlUrl: params.avTransportControlUrl,
    serviceUrn: 'urn:schemas-upnp-org:service:AVTransport:1',
    action: 'SetAVTransportURI',
    bodyXml: `<InstanceID>0</InstanceID>
      <CurrentURI>${escapeXml(params.audioUrl)}</CurrentURI>
      <CurrentURIMetaData>${escapeXml(didl)}</CurrentURIMetaData>`,
  });

  await sendUpnpSoapAction({
    controlUrl: params.avTransportControlUrl,
    serviceUrn: 'urn:schemas-upnp-org:service:AVTransport:1',
    action: 'Play',
    bodyXml: `<InstanceID>0</InstanceID><Speed>1</Speed>`,
  });
}

export async function dlnaPlay(avTransportControlUrl: string): Promise<void> {
  await sendUpnpSoapAction({
    controlUrl: avTransportControlUrl,
    serviceUrn: 'urn:schemas-upnp-org:service:AVTransport:1',
    action: 'Play',
    bodyXml: `<InstanceID>0</InstanceID><Speed>1</Speed>`,
  });
}

export async function dlnaPause(avTransportControlUrl: string): Promise<void> {
  await sendUpnpSoapAction({
    controlUrl: avTransportControlUrl,
    serviceUrn: 'urn:schemas-upnp-org:service:AVTransport:1',
    action: 'Pause',
    bodyXml: `<InstanceID>0</InstanceID>`,
  });
}

export async function dlnaStop(avTransportControlUrl: string): Promise<void> {
  await sendUpnpSoapAction({
    controlUrl: avTransportControlUrl,
    serviceUrn: 'urn:schemas-upnp-org:service:AVTransport:1',
    action: 'Stop',
    bodyXml: `<InstanceID>0</InstanceID>`,
  });
}

export async function dlnaSetVolume(
  renderingControlUrl: string,
  volumePercent: number
): Promise<void> {
  const clamped = Math.max(0, Math.min(100, Math.round(volumePercent)));
  await sendUpnpSoapAction({
    controlUrl: renderingControlUrl,
    serviceUrn: 'urn:schemas-upnp-org:service:RenderingControl:1',
    action: 'SetVolume',
    bodyXml: `<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>${clamped}</DesiredVolume>`,
  });
}
