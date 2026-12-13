import type { NativeObdBleScanDevice } from '../types/nativeBridge';

export const WEB_OBD_BLE_SERVICE_UUIDS: Array<number | string> = [
  0xfff0,
  0xffe0,
  0x18f0,
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  0xae30,
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
];

const NORMALIZED_KNOWN_OBD_SERVICES: string[] = [
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
];

const IGNORED_STANDARD_SERVICES = new Set([
  '00001800-0000-1000-8000-00805f9b34fb',
  '00001801-0000-1000-8000-00805f9b34fb',
  '0000180a-0000-1000-8000-00805f9b34fb',
  '0000180f-0000-1000-8000-00805f9b34fb',
]);

export interface WebBleCharacteristicLike {
  uuid?: string;
  startNotifications: () => Promise<unknown>;
  writeValue?: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  writeValueWithResponse?: (data: BufferSource) => Promise<void>;
  addEventListener: (type: string, listener: (ev: Event) => void) => void;
  removeEventListener: (type: string, listener: (ev: Event) => void) => void;
  value?: DataView;
  properties?: {
    notify?: boolean;
    indicate?: boolean;
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
}

export interface WebBleServiceLike {
  uuid?: string;
  getCharacteristics: () => Promise<WebBleCharacteristicLike[]>;
}

export interface WebBleGattServerLike {
  connected: boolean;
  disconnect: () => void;
  getPrimaryService: (uuid: number | string) => Promise<WebBleServiceLike>;
  getPrimaryServices?: () => Promise<WebBleServiceLike[]>;
}

function normalizeWebUuid(raw?: string): string {
  const s = (raw ?? '').trim().toLowerCase();
  if (/^[0-9a-f]{4}$/.test(s)) {
    return `0000${s}-0000-1000-8000-00805f9b34fb`;
  }
  return s;
}

function pickServiceChars(chars: WebBleCharacteristicLike[]): {
  rx: WebBleCharacteristicLike | null;
  tx: WebBleCharacteristicLike | null;
} {
  const rxCandidates = chars.filter((c) => Boolean(c.properties?.notify || c.properties?.indicate));
  const rx = rxCandidates.find((c) => Boolean(c.properties?.notify)) ?? rxCandidates[0] ?? null;

  const txCandidates = chars.filter((c) =>
    Boolean(c.properties?.write || c.properties?.writeWithoutResponse),
  );
  const distinctTx = rx ? txCandidates.filter((c) => c !== rx) : txCandidates;
  const txPool = distinctTx.length > 0 ? distinctTx : txCandidates;
  const tx = txPool.find((c) => Boolean(c.properties?.writeWithoutResponse)) ?? txPool[0] ?? null;

  return { rx, tx };
}

export async function findWebBleObdCharacteristics(
  server: WebBleGattServerLike,
): Promise<{
  notifyChar: WebBleCharacteristicLike;
  writeChar: WebBleCharacteristicLike;
} | null> {
  // 1. Try enumerating all primary services (matches working standalone Web Bluetooth flow)
  if (typeof server.getPrimaryServices === 'function') {
    try {
      const services = await server.getPrimaryServices();
      const nonStandard: Array<{ svc: WebBleServiceLike; chars: WebBleCharacteristicLike[] }> = [];
      for (const svc of services) {
        const norm = normalizeWebUuid(svc.uuid);
        const chars = await svc.getCharacteristics();
        if (!IGNORED_STANDARD_SERVICES.has(norm)) {
          nonStandard.push({ svc, chars });
        }
      }

      // Check prioritized known OBD service UUIDs first
      for (const knownUuid of NORMALIZED_KNOWN_OBD_SERVICES) {
        const hit = nonStandard.find((item) => normalizeWebUuid(item.svc.uuid) === knownUuid);
        if (hit) {
          const { rx, tx } = pickServiceChars(hit.chars);
          if (rx && tx) return { notifyChar: rx, writeChar: tx };
        }
      }

      // Then any non-standard service containing both RX and TX
      for (const item of nonStandard) {
        const { rx, tx } = pickServiceChars(item.chars);
        if (rx && tx) return { notifyChar: rx, writeChar: tx };
      }

      // Cross-service fallback across non-standard services
      let crossRx: WebBleCharacteristicLike | null = null;
      let crossTx: WebBleCharacteristicLike | null = null;
      for (const item of nonStandard) {
        for (const ch of item.chars) {
          if (!crossRx && (ch.properties?.notify || ch.properties?.indicate)) crossRx = ch;
          if (!crossTx && (ch.properties?.write || ch.properties?.writeWithoutResponse)) crossTx = ch;
        }
      }
      if (crossRx && crossTx) {
        return { notifyChar: crossRx, writeChar: crossTx };
      }
    } catch {
      // Fall back to explicit getPrimaryService list below
    }
  }

  // 2. Fallback to querying known service UUIDs directly
  for (const uuid of WEB_OBD_BLE_SERVICE_UUIDS) {
    try {
      const svc = await server.getPrimaryService(uuid);
      const chars = await svc.getCharacteristics();
      const { rx, tx } = pickServiceChars(chars);
      if (rx && tx) {
        return { notifyChar: rx, writeChar: tx };
      }
    } catch {
      // Service not present on adapter
    }
  }

  return null;
}

export async function writeWebBleChunkedPayload(
  char: WebBleCharacteristicLike,
  payload: Uint8Array,
  chunkSize = 20,
): Promise<void> {
  const sendChunk = async (chunk: Uint8Array) => {
    if (char.properties?.writeWithoutResponse && typeof char.writeValueWithoutResponse === 'function') {
      await char.writeValueWithoutResponse(chunk as unknown as BufferSource);
      return;
    }
    if (char.properties?.write && typeof char.writeValueWithResponse === 'function') {
      await char.writeValueWithResponse(chunk as unknown as BufferSource);
      return;
    }
    if (typeof char.writeValue === 'function') {
      await char.writeValue(chunk as unknown as BufferSource);
      return;
    }
    if (typeof char.writeValueWithoutResponse === 'function') {
      await char.writeValueWithoutResponse(chunk as unknown as BufferSource);
      return;
    }
    throw new Error('BLE write characteristic method unavailable');
  };

  for (let offset = 0; offset < payload.length; offset += chunkSize) {
    const chunk = payload.slice(offset, Math.min(offset + chunkSize, payload.length));
    await sendChunk(chunk);
  }
}

export function sortNativeBleObdDevices(
  devices: NativeObdBleScanDevice[],
): NativeObdBleScanDevice[] {
  return [...devices].sort((a, b) => {
    if (Boolean(a.obdLikely) !== Boolean(b.obdLikely)) {
      return a.obdLikely ? -1 : 1;
    }
    const aNamed = Boolean(a.name && a.name.trim() && a.name.toUpperCase() !== a.address.toUpperCase());
    const bNamed = Boolean(b.name && b.name.trim() && b.name.toUpperCase() !== b.address.toUpperCase());
    if (aNamed !== bNamed) {
      return aNamed ? -1 : 1;
    }
    if (Boolean(a.bonded) !== Boolean(b.bonded)) {
      return a.bonded ? -1 : 1;
    }
    return (b.rssi ?? -127) - (a.rssi ?? -127);
  });
}
