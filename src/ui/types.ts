import type { Bit } from '../core/values';

export interface View {
  x: number;
  y: number;
  zoom: number;
}

export type Tool = 'select' | 'wire' | 'text' | 'pan';

export interface SimDisplay {
  pinValues: Map<string, Bit> | null;
  netValues: Map<number, Bit> | null;
  active: boolean;
}
