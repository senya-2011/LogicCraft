import React, { useMemo } from 'react';
import type { Catalog, CatalogLibrary, CatalogPart } from '../platform';
import type { PartDef, Project } from '../core/model';
import { cleanPartName, libraryEntries } from '../core/libraryCatalog';
import { PartThumb } from './PartThumb';

export interface PendingPart {
  lib: CatalogLibrary;
  part: CatalogPart;
  def: PartDef;
}

interface Props {
  project: Project;
  catalog: Catalog;
  selectedLib: string;
  setSelectedLib: (v: string) => void;
  filter: string;
  setFilter: (v: string) => void;
  preview: boolean;
  setPreview: (v: boolean) => void;
  selected?: PendingPart | null;
  onSelect: (p: PendingPart) => void;
  onPlaceSelected: () => void;
}

export function LibraryPanel(props: Props) {
  const { project, catalog, selectedLib, filter } = props;
  const entries = useMemo(() => {
    const all = libraryEntries(project, catalog.libraries, selectedLib);
    const q = filter.trim().toLowerCase();
    return q ? all.filter((e) => e.part.name.toLowerCase().includes(q)) : all;
  }, [project, catalog, selectedLib, filter]);

  return (
    <aside className="library-panel">
      <div className="lib-title">Libraries</div>
      <select className="classic-select lib-select" value={selectedLib} onChange={(e) => props.setSelectedLib(e.target.value)}>
        <option value="ALL LIBRARIES">ALL LIBRARIES</option>
        {catalog.libraries.map((l) => (
          <option key={l.name} value={l.name}>{l.name}</option>
        ))}
      </select>

      <div className="lib-preview">
        {props.preview && props.selected ? (
          <PartThumb def={props.selected.def} width={120} height={86} />
        ) : (
          <div className="lib-preview-empty">Preview</div>
        )}
      </div>
      <label className="preview-check">
        <input type="checkbox" checked={props.preview} onChange={(e) => props.setPreview(e.target.checked)} /> Preview
      </label>

      <div className="lib-filter">
        <span>Filter:</span>
        <input value={filter} onChange={(e) => props.setFilter(e.target.value)} spellCheck={false} />
      </div>

      <div className="lib-list" onDoubleClick={props.onPlaceSelected}>
        {entries.map((e, i) => (
          <button
            key={`${e.lib.name}:${e.part.name}:${i}`}
            className={`lib-item ${cleanPartName(props.selected?.part.name ?? '') === cleanPartName(e.part.name) && props.selected?.lib.name === e.lib.name ? 'active' : ''}`}
            onClick={() => props.onSelect(e)}
            title={`${cleanPartName(e.part.name)} — ${e.lib.name}`}
          >
            {cleanPartName(e.part.name)}
          </button>
        ))}
        {!entries.length && <div className="lib-empty">No parts</div>}
      </div>
      <div className="lib-footer">{entries.length} parts {catalog.dir ? `· ${catalog.dir}` : ''}</div>
    </aside>
  );
}
