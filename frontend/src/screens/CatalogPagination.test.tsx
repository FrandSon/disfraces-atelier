import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {CatalogScreen} from './Catalog';
import type {ApiClient,Role} from '../api';
const employeeRole:Role='empleado';

const fixture=Array.from({length:12},(_,i)=>({id:'m-'+(i+1),name:'Modelo '+(i+1),category:i%2===0?'Época':'Fantasia',description:'Demostración',active:true,version:1}));
const getCards=()=>screen.getAllByRole('button',{name:/^Ver modelo /});
const names=()=>getCards().map(card=>card.getAttribute('aria-label'));
const pagination=()=>within(screen.getByRole('navigation',{name:'Paginación del catálogo'}));

beforeEach(()=>{
 vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
 vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()});

it('muestra sólo cinco modelos, navega por números y flechas y lleva el foco al comienzo',async()=>{
 const request=vi.fn(async(path:string)=>({items:path.startsWith('/models')?fixture:[],next_cursor:null}));
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 await screen.findByRole('button',{name:'Ver modelo Modelo 1'});
 expect(names()).toEqual(['Ver modelo Modelo 1','Ver modelo Modelo 2','Ver modelo Modelo 3','Ver modelo Modelo 4','Ver modelo Modelo 5']);
 expect(pagination().getByRole('button',{name:'Página 1'}).getAttribute('aria-current')).toBe('page');
 expect(pagination().getByRole('button',{name:'Página anterior'}).matches(':disabled')).toBe(true);
 fireEvent.click(pagination().getByRole('button',{name:'Página 2'}));
 expect(names()).toEqual(['Ver modelo Modelo 6','Ver modelo Modelo 7','Ver modelo Modelo 8','Ver modelo Modelo 9','Ver modelo Modelo 10']);
 expect(pagination().getByRole('button',{name:'Página 2'}).getAttribute('aria-current')).toBe('page');
 await waitFor(()=>expect(document.activeElement).toBe(screen.getByRole('heading',{name:'Catálogo visual'})));
 expect(window.scrollTo).toHaveBeenCalledWith({top:0,behavior:'smooth'});
 fireEvent.click(pagination().getByRole('button',{name:'Página siguiente'}));
 expect(names()).toEqual(['Ver modelo Modelo 11','Ver modelo Modelo 12']);
 expect(pagination().getByRole('button',{name:'Página siguiente'}).matches(':disabled')).toBe(true);
 fireEvent.click(pagination().getByRole('button',{name:'Página anterior'}));
 expect(names()[0]).toBe('Ver modelo Modelo 6');
 expect(request).toHaveBeenCalledTimes(1);
});

it('en escritorio muestra dos páginas de seis y conserva el modelo enfocado al pasar a móvil',async()=>{
 const media={matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()};
 vi.stubGlobal('matchMedia',(query:string)=>query.includes('min-width')?media:{matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()});
 const request=vi.fn(async(path:string)=>({items:path.startsWith('/models')?fixture:[],next_cursor:null}));
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 await screen.findByRole('button',{name:'Ver modelo Modelo 1'});
 expect(names()).toEqual(['Ver modelo Modelo 1','Ver modelo Modelo 2','Ver modelo Modelo 3','Ver modelo Modelo 4','Ver modelo Modelo 5','Ver modelo Modelo 6']);
 fireEvent.click(pagination().getByRole('button',{name:'Página 2'}));
 expect(names()).toEqual(['Ver modelo Modelo 7','Ver modelo Modelo 8','Ver modelo Modelo 9','Ver modelo Modelo 10','Ver modelo Modelo 11','Ver modelo Modelo 12']);
 expect(pagination().getByRole('button',{name:'Página siguiente'}).matches(':disabled')).toBe(true);
 screen.getByRole('button',{name:'Ver modelo Modelo 12'}).focus();
 await act(async()=>{
  media.matches=false;
  const listener=media.addEventListener.mock.calls.at(-1)?.[1];
  listener?.({matches:false});
 });
 expect(names()).toEqual(['Ver modelo Modelo 11','Ver modelo Modelo 12']);
 expect(pagination().getByRole('button',{name:'Página 3'}).getAttribute('aria-current')).toBe('page');
 expect(document.activeElement).toBe(screen.getByRole('button',{name:'Ver modelo Modelo 12'}));
});

it('completa la quinta página de escritorio al consultar un cursor de 25 modelos sin saltos',async()=>{
 vi.stubGlobal('matchMedia',(query:string)=>({matches:query.includes('min-width'),addEventListener:vi.fn(),removeEventListener:vi.fn()}));
 const batch=Array.from({length:32},(_,i)=>({id:'m-batch-'+i,name:'Modelo '+(i+1),category:'Época',description:'Demostración',active:true,version:1}));
 const request=vi.fn(async(path:string)=>path.includes('cursor=next')?{items:batch.slice(25),next_cursor:null}:{items:batch.slice(0,25),next_cursor:'next'});
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 await screen.findByRole('button',{name:'Ver modelo Modelo 1'});
 fireEvent.click(pagination().getByRole('button',{name:'Página 5'}));
 expect(names()).toEqual(['Ver modelo Modelo 25']);
 expect(pagination().getByRole('button',{name:'Página siguiente'}).matches(':disabled')).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Consultar más modelos'}));
 await screen.findByRole('button',{name:'Ver modelo Modelo 30'});
 expect(names()).toEqual(['Ver modelo Modelo 25','Ver modelo Modelo 26','Ver modelo Modelo 27','Ver modelo Modelo 28','Ver modelo Modelo 29','Ver modelo Modelo 30']);
 fireEvent.click(pagination().getByRole('button',{name:'Página siguiente'}));
 expect(names()).toEqual(['Ver modelo Modelo 31','Ver modelo Modelo 32']);
 expect(request.mock.calls.map(([path])=>path)).toEqual(['/models?limit=25','/models?limit=25&cursor=next']);
});

it('la flecha de última página cargada consulta sólo un cursor y avanza sin perder filtros',async()=>{
 const extra=Array.from({length:7},(_,i)=>({id:'m-extra-'+i,name:'Modelo extra '+i,category:'Época',description:'Demostración',active:true,version:1}));
 const first=Array.from({length:25},(_,i)=>({id:'m-batch-'+i,name:'Modelo inicial '+i,category:'Época',description:'Demostración',active:true,version:1}));
 const request=vi.fn(async(path:string)=>path.includes('cursor=cursor2')?{items:extra,next_cursor:null}:{items:first,next_cursor:'cursor2'});
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 await screen.findByRole('button',{name:'Ver modelo Modelo inicial 0'});
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'Época'}});
 fireEvent.click(pagination().getByRole('button',{name:'Página 5'}));
 expect(names()[0]).toBe('Ver modelo Modelo inicial 20');
 fireEvent.click(pagination().getByRole('button',{name:'Página siguiente'}));
 await screen.findByRole('button',{name:'Ver modelo Modelo extra 0'});
 expect(names()).toEqual(['Ver modelo Modelo extra 0','Ver modelo Modelo extra 1','Ver modelo Modelo extra 2','Ver modelo Modelo extra 3','Ver modelo Modelo extra 4']);
 expect(screen.getByRole('searchbox')).toHaveProperty('value','Época');
 expect(pagination().getByRole('button',{name:'Página 6'}).getAttribute('aria-current')).toBe('page');
 expect(request.mock.calls.map(([path])=>path)).toEqual(['/models?limit=25','/models?limit=25&cursor=cursor2']);
});

it('conserva la página y búsqueda al regresar desde un detalle, y vuelve a página 1 al cambiar la búsqueda',async()=>{
 const request=vi.fn(async(path:string)=>({items:path.startsWith('/models')?fixture:[],next_cursor:null}));
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 await screen.findByRole('button',{name:'Ver modelo Modelo 1'});
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'Modelo'}});
 fireEvent.click(pagination().getByRole('button',{name:'Página 2'}));
 vi.stubGlobal('scrollY',610);
 fireEvent.click(screen.getByRole('button',{name:'Ver modelo Modelo 8'}));
 expect(screen.queryByRole('searchbox')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Volver al catálogo visual'}));
 expect(screen.getByRole('searchbox')).toHaveProperty('value','Modelo');
 expect(pagination().getByRole('button',{name:'Página 2'}).getAttribute('aria-current')).toBe('page');
 expect(document.activeElement).toBe(screen.getByRole('button',{name:'Ver modelo Modelo 8'}));
 expect(window.scrollTo).toHaveBeenLastCalledWith(0,610);
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'Época'}});
 expect(names()).toEqual(['Ver modelo Modelo 1','Ver modelo Modelo 3','Ver modelo Modelo 5','Ver modelo Modelo 7','Ver modelo Modelo 9']);
 expect(pagination().getByRole('button',{name:'Página 1'}).getAttribute('aria-current')).toBe('page');
 expect(document.activeElement).not.toBe(screen.getByRole('heading',{name:'Catálogo visual'}));
});

it('respeta movimiento reducido y completa la página parcial al encontrar más coincidencias',async()=>{
 vi.stubGlobal('matchMedia',(query:string)=>({matches:query.includes('prefers-reduced-motion'),addEventListener:vi.fn(),removeEventListener:vi.fn()}));
 const request=vi.fn(async(path:string)=>path.includes('cursor=next')?{items:fixture.slice(7),next_cursor:null}:{items:fixture.slice(0,7),next_cursor:'next'});
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 await screen.findByRole('button',{name:'Ver modelo Modelo 1'});
 fireEvent.click(pagination().getByRole('button',{name:'Página 2'}));
 expect(window.scrollTo).toHaveBeenLastCalledWith({top:0,behavior:'instant'});
 expect(getCards()).toHaveLength(2);
 const more=screen.getByRole('button',{name:'Consultar más modelos'});
 more.focus();fireEvent.click(more);
 await screen.findByRole('button',{name:'Ver modelo Modelo 10'});
 expect(document.activeElement).toBe(screen.getByRole('button',{name:'Ver modelo Modelo 8'}));
 expect(getCards()).toHaveLength(5);
 expect(pagination().getByRole('button',{name:'Página 2'}).getAttribute('aria-current')).toBe('page');
 fireEvent.click(pagination().getByRole('button',{name:'Página siguiente'}));
 expect(names()).toEqual(['Ver modelo Modelo 11','Ver modelo Modelo 12']);
});

it('un cursor que falla conserva la página y reintenta sin volver a consultar desde el inicio',async()=>{
 let attempts=0;
 const extra=fixture.slice(10);
 const request=vi.fn(async(path:string)=>{
  if(!path.includes('cursor='))return {items:fixture.slice(0,10),next_cursor:'next'};
  if(++attempts===1)throw {status:503,message:'Consulta temporalmente no disponible'};
  return {items:extra,next_cursor:null};
 });
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 await screen.findByRole('button',{name:'Ver modelo Modelo 1'});
 fireEvent.click(pagination().getByRole('button',{name:'Página 2'}));
 fireEvent.click(pagination().getByRole('button',{name:'Página siguiente'}));
 await screen.findByText('Consulta temporalmente no disponible');
 expect(names()[0]).toBe('Ver modelo Modelo 6');
 fireEvent.click(screen.getByRole('button',{name:'Volver a consultar'}));
 await screen.findByRole('button',{name:'Ver modelo Modelo 12'});
 expect(request.mock.calls.map(([path])=>path)).toEqual(['/models?limit=25','/models?limit=25&cursor=next','/models?limit=25&cursor=next']);
});

it('una consulta tardía no cambia la página ni roba foco después de modificar la búsqueda',async()=>{
 let deliver:(result:{items:typeof fixture;next_cursor:null})=>void=()=>{};
 const delayed=new Promise<{items:typeof fixture;next_cursor:null}>(resolve=>{deliver=resolve});
 const request=vi.fn(async(path:string)=>path.includes('cursor=')?delayed:{items:fixture.slice(0,10),next_cursor:'next'});
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 await screen.findByRole('button',{name:'Ver modelo Modelo 1'});
 fireEvent.click(pagination().getByRole('button',{name:'Página 2'}));
 fireEvent.click(pagination().getByRole('button',{name:'Página siguiente'}));
 const search=screen.getByRole('searchbox');
 search.focus();fireEvent.change(search,{target:{value:'Fantasia'}});
 deliver({items:fixture.slice(10),next_cursor:null});
 await screen.findByText(/6 coincidencias entre 12 modelos cargados/);
 expect(pagination().getByRole('button',{name:'Página 1'}).getAttribute('aria-current')).toBe('page');
 expect(document.activeElement).toBe(search);
 expect(getCards()).toHaveLength(5);
});
