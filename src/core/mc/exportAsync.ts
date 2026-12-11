import type { ExportJob, ExportSummary } from './exportJob';
import type { McProgress } from './layout';
import { exportSummary } from './exportJob';

/**
 * Export in a background thread, so that the window (and the busy animation) stays alive while the redstone is laid out.
 * Without workers the export runs in place.
 */
export async function exportMinecraftAsync(job: ExportJob, onProgress?: (p: McProgress) => void): Promise<ExportSummary> {
  const here = async () => {
    const { exportMinecraft } = await import('./index');
    await new Promise((r) => setTimeout(r, 350)); // let the busy overlay appear first
    return exportSummary(exportMinecraft(job.sheet, new Map(job.defs.map((d) => [d.id, d])), { name: job.name }));
  };
  let worker: Worker;
  try {
    worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return here();
  }
  return new Promise<ExportSummary>((resolve, reject) => {
    const finish = () => worker.terminate();
    worker.onmessage = (e: MessageEvent<{ ok?: ExportSummary; failed?: string; progress?: McProgress }>) => {
      if (e.data.progress) {
        onProgress?.(e.data.progress);
        return;
      }
      finish();
      if (e.data.ok) resolve(e.data.ok);
      else reject(new Error(e.data.failed));
    };
    worker.onerror = () => { finish(); here().then(resolve, reject); };
    worker.postMessage(job);
  });
}
