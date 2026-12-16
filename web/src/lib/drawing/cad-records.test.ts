import { describe, expect, test } from 'vitest';
import './topics';
import { UI } from '../ui/ui';
import { cadRecords, cadStandard, type CadRecord } from './cad-records';

/* what a record must hold for its kind of object; a field not handed over stands in `missing` instead */
const NEEDS: Record<CadRecord['object'], (keyof CadRecord)[]> = {
  block: ['block', 'source', 'layer', 'attributes', 'insert'],
  dimension: ['layer', 'dimstyle'],
  leader: ['layer', 'dimstyle', 'leader', 'text'],
  hatch: ['layer', 'patterns'],
};

const drawing = [...UI.items.values()].filter((it) => it.system === 'drawing');

describe('CAD records', () => {
  test('every part that is a CAD block in the office (firm) has a record', () => {
    const firm = drawing.filter((it) => it.firm).map((it) => it.id);
    expect(firm.length).toBeGreaterThan(0);
    expect(firm.filter((id) => !cadRecords[id])).toEqual([]);
  });

  test('every record is complete: each field its object needs is given or named as missing', () => {
    const gaps: string[] = [];
    for (const [id, records] of Object.entries(cadRecords)) {
      const it = UI.items.get(id);
      if (!it || it.system !== 'drawing') {
        gaps.push(`${id}: no drawing part`);
        continue;
      }
      for (const r of records) {
        const at = `${id}${r.when ? ' ' + JSON.stringify(r.when) : ''}`;
        if (r.sameAs) {
          if (!cadRecords[r.sameAs] || r.sameAs === id) gaps.push(`${at}: sameAs ${r.sameAs}`);
          continue;
        }
        const missing = r.missing ?? [];
        for (const k of r.none ?? [])
          if (missing.includes(k)) gaps.push(`${at}: ${k} is both none and missing`);
        for (const k of [...Object.keys(r.lines ?? {})])
          if (!(it.parts ?? {})[k]) gaps.push(`${at}: ${k} is no part of the item`);
        for (const k of NEEDS[r.object])
          if (r[k] === undefined && !missing.includes(k)) gaps.push(`${at}: ${k}`);
        if (r.source === 'ours' && !r.definition) gaps.push(`${at}: definition of a block of ours`);
        if (r.source === 'ours' && r.attributes?.some((a) => !a.at || !a.height || !a.layer))
          gaps.push(`${at}: an attribute of a block of ours without its place, height or layer`);
        for (const a of r.attributes ?? []) {
          if (!a.tag && !missing.includes('attributes.tag'))
            gaps.push(`${at}: an attribute without a tag`);
          if (!a.from.startsWith('value:') && !(it.parts ?? {})[a.from])
            gaps.push(`${at}: ${a.from} is no part of the item`);
        }
        for (const [k, v] of Object.entries(r.when ?? {}))
          if (!(it.props?.[k] ?? []).includes(v))
            gaps.push(`${at}: ${k}=${v} is no form of the item`);
        if (r.text && r.text.style !== cadStandard.textStyle) gaps.push(`${at}: text style`);
      }
    }
    expect(gaps).toEqual([]);
  });
});
