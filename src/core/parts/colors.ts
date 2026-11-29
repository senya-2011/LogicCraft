/** display colour named in a library part name, e.g. "LED - Green" or "7-Seg Disp Inv - Red" */
const NAMED: Record<string, string> = {
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6',
  yellow: '#facc15',
  cyan: '#22d3ee',
  magenta: '#d946ef',
  black: '#e5e7eb',
};

export function colorFromName(name: string): string | undefined {
  const m = /[-\s](red|green|blue|yellow|cyan|magenta|black)\b/i.exec(name);
  return m ? NAMED[m[1].toLowerCase()] : undefined;
}
