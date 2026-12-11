import type { PartDef, Sheet } from '../model';
import type { McExportResult } from './index';

export interface ExportJob {
  sheet: Sheet;
  defs: PartDef[];
  name: string;
}

/** what the window needs from an export (the voxel grid stays in the worker: it is large) */
export type ExportSummary = Pick<McExportResult, 'zip' | 'name' | 'namespace' | 'stats' | 'warnings'> | { errors: string[] };

export function exportSummary(r: McExportResult | { errors: string[] }): ExportSummary {
  if ('errors' in r) return { errors: r.errors };
  return { zip: r.zip, name: r.name, namespace: r.namespace, stats: r.stats, warnings: r.warnings };
}
