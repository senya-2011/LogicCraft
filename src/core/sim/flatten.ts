import { type PartDef, type PartInstance, type Point, type Sheet, type Wire } from '../model';

/**
 * Simulation view of a circuit that contains user-made parts: every such part is replaced by the
 * circuit inside it. Inner parts and wires are copied far away from the sheet (so their pins can
 * never touch anything else by geometry) and the inner Port parts are joined to the part's own pins
 * by explicit pin links (Sheet.links, understood by buildNetlist). The original parts stay in the sheet (the outer pins keep their live values).
 */
export interface FlatResult {
  sheet: Sheet;
  defs: Map<string, PartDef>;
  warnings: string[];
  /** true when at least one user-made part was expanded */
  expanded: boolean;
}

export const MAX_DEPTH = 12;
const STRIDE = 4_000_000;

export function portName(part: PartInstance): string {
  return (part.props?.name ?? '').trim();
}

export function flattenSheet(sheet: Sheet, defs: Map<string, PartDef>): FlatResult {
  const out: Sheet = { ...sheet, parts: [...sheet.parts], wires: [...sheet.wires], labels: sheet.labels, links: [...(sheet.links ?? [])] };
  const outDefs = new Map(defs);
  const warnings: string[] = [];
  let counter = 0;
  let expanded = false;

  const emit = (parent: Sheet, parentDefs: Map<string, PartDef>, prefix: string, translated: PartInstance[], depth: number): void => {
    for (let i = 0; i < parent.parts.length; i++) {
      const part = parent.parts[i];
      const placed = translated[i];
      const def = parentDefs.get(part.defId);
      if (!def?.inner) continue;
      if (depth >= MAX_DEPTH) {
        warnings.push(`${part.ref}: вложенность глубже ${MAX_DEPTH} (возможно, деталь содержит саму себя)`);
        continue;
      }
      expanded = true;
      const inner = def.inner;
      const innerDefs = new Map(parentDefs);
      for (const d of inner.defs) innerDefs.set(d.id, d);
      const off: Point = { x: STRIDE * ++counter, y: STRIDE * (counter % 7) };
      const childPrefix = `${prefix}${part.id}/`;
      const placedInner: PartInstance[] = inner.sheet.parts.map((p) => {
        // the same definition id may mean different things in different libraries: give each copy its own key
        const key = `${childPrefix}~${p.defId}`;
        const d = innerDefs.get(p.defId);
        if (d) outDefs.set(key, d);
        return { ...p, id: `${childPrefix}${p.id}`, defId: d ? key : p.defId, x: p.x + off.x, y: p.y + off.y, props: { ...p.props } };
      });
      out.parts.push(...placedInner);
      for (const w of inner.sheet.wires) {
        const nw: Wire = {
          ...w,
          id: `${childPrefix}${w.id}`,
          net: w.net ? `${childPrefix}${w.net}` : undefined,
          points: w.points.map((q) => ({ x: q.x + off.x, y: q.y + off.y })),
        };
        out.wires.push(nw);
      }
      // explicit links of the inner circuit (circuits read from library files are connected this way)
      for (const l of inner.sheet.links ?? []) out.links!.push({ a: { part: `${childPrefix}${l.a.part}`, pin: l.a.pin }, b: { part: `${childPrefix}${l.b.part}`, pin: l.b.pin } });
      // join every Port of the inner circuit with the pin of the same name on the outer part
      placedInner.forEach((ip, k) => {
        const idef = outDefs.get(ip.defId);
        if (idef?.behavior.kind !== 'port') return;
        const name = portName(inner.sheet.parts[k]);
        const outerPin = def.pins.find((pin) => pin.name === name);
        if (!outerPin) {
          warnings.push(name ? `${part.ref}: у порта «${name}» нет вывода с таким именем` : `${part.ref}: у порта внутри нет имени`);
          return;
        }
        out.links!.push({ a: { part: placed.id, pin: outerPin.name }, b: { part: ip.id, pin: idef.pins[0].name } });
      });
      // user-made parts inside the inner circuit
      emit(inner.sheet, innerDefs, childPrefix, placedInner, depth + 1);
    }
  };

  emit(sheet, defs, '', sheet.parts, 0);
  return { sheet: out, defs: outDefs, warnings, expanded };
}
