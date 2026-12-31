import type { ObdLogEntry } from '../types/launcher';

// Report-only policy. Never apply it to the live car profile or a recovery backup.
const privateKey = /(?:api.?key|secret|password|token|authorization|credential|contact|calllog|^phone$|phoneNumber|address|ssid|driverName|vehicleName|deviceName|displayName|adapterName|serialNumber|androidId|userName|caller|^name$|^number$|^vin$|^mac$|^uuid$|^lat(?:itude)?$|^lo?ng(?:itude)?$|^lon$|^coordinates$|^partial$|^response$|^raw$)/i;

export function reportString(value: string) {
  return value
    .replace(/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '[MAC]')
    .replace(/\b(?=[A-HJ-NPR-Z0-9]{17}\b)(?=[A-HJ-NPR-Z0-9]*\d)[A-HJ-NPR-Z0-9]{17}\b/gi, '[VIN]')
    .replace(/(?:49\s*02\s*01|62\s*F1\s*90)(?:[\s:0-9a-f]){20,}/gi, '[VIN data]')
    .replace(/(?:https?|wss?|content|file):\/\/[^\s"'<>]+/gi, '[URL]')
    .replace(/((?:api.?key|token|secret|password|authorization)["']?\s*[:=]\s*["']?|Bearer\s+)[^\s"',;&}]+/gi, '$1[REDACTED]')
    .replace(/\b\d{4}-\d{2}-\d{2}\b|(?:\+?\d[ ()-]*){9,14}\d\b/g,
      text => /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '[number]')
    .replace(/-?\d{1,3}\.\d{4,}\s*[,;]\s*-?\d{1,3}\.\d{4,}/g, '[coordinates]');
}

export function reportCopy<T>(input: T): T {
  function visit(value: unknown, depth: number): unknown {
    if (depth > 12) return '[REDACTED]';
    if (typeof value === 'string') return reportString(value);
    if (Array.isArray(value)) return value.map(v => visit(v, depth + 1));
    if (value == null || typeof value !== 'object') return value;
    const event = value as Record<string, unknown>;
    const hideText = /^(phone|contacts|bluetooth|bt|sms)$/i.test(String(event.category));
    return Object.fromEntries(Object.entries(event).filter(([key]) => !hideText || key !== 'details').map(([key, item]) => [
      reportString(key),
      (privateKey.test(key) && typeof item !== 'boolean' && item != null) ||
      (hideText && /^(message|reason|details)$/i.test(key))
        ? '[REDACTED]'
        : key === 'msg' && event.kind === 'rx' && typeof item === 'string' && /^\s*4[137A][\dA-F ]{2,70}$/i.test(item)
          ? item : visit(item, depth + 1),
    ]));
  }
  return visit(input, 0) as T;
}

export function reportBusLog(log: ObdLogEntry[]) {
  return log.slice(-60).map(({ t, kind, src, msg }) => {
    // Raw console commands and multi-line payloads can include VIN/serial bytes.
    const keep = kind === 'tx' ? /^(?:[0-9A-F]{2,6}|AT[A-Z0-9]+)(?:\s*\/\s*(?:[0-9A-F]{2,6}|AT[A-Z0-9]+))*$/i.test(msg)
      : kind === 'err' ? /^(?:[0-9A-F]{4} )?(?:CAN ERROR|ERROR|TIMEOUT|REJECTED|NOT_CONNECTED)$/i.test(msg)
      : kind === 'rx' && (src === 'poll'
        ? /^(?:[a-zA-Z]+=(?:-?\d+(?:\.\d+)?V?|received|unavailable))(?: · [a-zA-Z]+=(?:-?\d+(?:\.\d+)?V?|received|unavailable))*$/.test(msg)
        : /^(?:4[137A](?:[\dA-F]{2}){1,70}|NODATA|OK)$/i.test(msg.replace(/[>\s]/g, '')));
    return { t, kind, src, msg: keep ? msg : '[REDACTED]' };
  });
}
