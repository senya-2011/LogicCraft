import type { McProgress } from '../core/mc/layout';
import type { BusyProgress } from './busyProgress';

/** The bar for a Minecraft export: placing 0-5 %, wires 5-70 %, crossings 70-90 %, blocks 90 % and up. */
export function mcProgressBar(p: McProgress, ru: boolean, firstOverlap: number): BusyProgress {
  if (p.stage === 'place') return { fraction: 0.02, label: ru ? `Расставляю вентили: ${p.total}` : `Placing ${p.total} gates` };
  if (p.stage === 'wires') {
    return { fraction: 0.05 + 0.65 * (p.done / Math.max(1, p.total)), label: ru ? `Тяну провода: ${p.done} из ${p.total}` : `Wires: ${p.done} of ${p.total}` };
  }
  if (p.stage === 'fix') {
    // the number of shared places falls roughly geometrically to zero
    const left = Math.log(p.total + 1) / Math.log(Math.max(firstOverlap, p.total) + 2);
    return { fraction: 0.7 + 0.2 * (1 - left), label: ru ? `Развожу пересечения: осталось ${p.total}` : `Removing crossings: ${p.total} left` };
  }
  return { fraction: 0.92, label: ru ? 'Собираю блоки и файл…' : 'Building blocks and the file…' };
}
