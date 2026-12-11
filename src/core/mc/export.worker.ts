import { exportMinecraft } from './index';
import { exportSummary, type ExportJob } from './exportJob';

const post = (self as unknown as Worker);
self.onmessage = (e: MessageEvent<ExportJob>) => {
  const { sheet, defs, name } = e.data;
  try {
    const r = exportSummary(exportMinecraft(sheet, new Map(defs.map((d) => [d.id, d])), { name, onProgress: (progress) => post.postMessage({ progress }) }));
    post.postMessage({ ok: r }, 'zip' in r ? [r.zip.buffer] : []);
  } catch (err) {
    post.postMessage({ failed: err instanceof Error ? err.message : String(err) });
  }
};
