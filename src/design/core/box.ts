// A saved box (docs/PRD-designer.md section 8). Pure.
import { FACTORY_CABINET, type CarcassParams } from './cabinet';

export interface Box {
  schemaVersion: 1;
  id: string;
  /** Prefixes the part names. Needed to save. */
  name: string;
  template: 'carcass';
  params: CarcassParams;
}

export const newBox = (id: string): Box => ({
  schemaVersion: 1,
  id,
  name: '',
  template: 'carcass',
  params: { ...FACTORY_CABINET },
});

/** Whether the two hold the same design, whatever their ids. */
export const sameDesign = (a: Box, b: Box) =>
  a.name === b.name &&
  (Object.keys(FACTORY_CABINET) as (keyof CarcassParams)[]).every((k) => a.params[k] === b.params[k]);
