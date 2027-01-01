import {describe,it,expect} from 'vitest';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {photoViews} from './Gallery';
import tags from './demoPhotoTags.json';
import modelIds from '../../../backend/scripts/demo_models.json';

describe('recursos de demostración del catálogo',()=>{
 it('carga sólo vistas verificadas y los dos tamaños WebP por cada fotografía',()=>{
  expect(Object.keys(tags).sort()).toEqual(Object.values(modelIds).map(id=>id.slice(-17)).sort());
  const seen=new Set<number>();
  for(const [tag,model] of Object.entries(tags)){
   expect(Object.values(modelIds).some(id=>id.slice(-17)===tag)).toBe(true);
   const views=photoViews(model);
   expect(views[0]?.label).toBe('Frente');
   expect(views.length).toBeGreaterThanOrEqual(3);
   expect(views.some(v=>v.label==='Vista lateral de tres cuartos')).toBe(true);
   expect(views.some(v=>v.label==='Detalle del frente')).toBe(true);
   for(const view of views){
    expect(seen.has(view.id)).toBe(false);seen.add(view.id);
    expect(view.label.trim().length).toBeGreaterThan(0);
    for(const size of [432,896]){
     const p=resolve('public/coleccion',view.id+'-'+size+'.webp');
     expect(existsSync(p)).toBe(true);
     const bytes=readFileSync(p);
     expect(bytes.subarray(0,4).toString()).toBe('RIFF');
     expect(bytes.subarray(8,12).toString()).toBe('WEBP');
    }
   }
  }
  expect(photoViews(99999)).toEqual([]);
 });
});
