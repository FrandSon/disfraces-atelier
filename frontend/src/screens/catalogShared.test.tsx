import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it} from 'vitest';
import {Field,Notice,type Problem} from './catalogShared';
afterEach(cleanup);

it('identifica la instancia exacta de un campo repetido y explica cómo corregirla',()=>{
 const problem:Problem={status:422,fields:[{field:'components.1.name',code:'too_long'}],message:'Corrige los campos indicados.'};
 render(<form>
  <Field label="Nombre del modelo" name="name" error={problem}>{a=><input {...a}/>}</Field>
  <Field label="Pieza 1 nombre" name="components.0.name" error={problem}>{a=><input {...a}/>}</Field>
  <Field label="Pieza 2 nombre" name="components.1.name" error={problem} hint="Máximo 120 caracteres.">{a=><input {...a}/>}</Field>
  <Notice error={problem}/>
 </form>);
 const first=screen.getByLabelText('Pieza 1 nombre');
 const second=screen.getByLabelText('Pieza 2 nombre');
 expect(screen.getByLabelText('Nombre del modelo').getAttribute('aria-invalid')).toBeNull();
 expect(first.getAttribute('aria-invalid')).toBeNull();
 expect(second.getAttribute('aria-invalid')).toBe('true');
 const note=document.getElementById(second.getAttribute('aria-describedby')!);
 expect(note?.textContent).toContain('Demasiado largo');
 expect(note?.textContent).toContain('Máximo 120 caracteres');
 expect(document.activeElement).toBe(second);
});

it('valida al salir y retira la advertencia nativa al corregir, sin avisos prematuros',()=>{
 render(<Field label="Nombre" name="name" hint="Entre 3 y 120 caracteres.">{a=><input {...a} required pattern=".{3,120}"/>}</Field>);
 const input=screen.getByLabelText('Nombre') as HTMLInputElement;
 fireEvent.input(input,{target:{value:'a'}});
 expect(input.getAttribute('aria-invalid')).toBeNull();
 fireEvent.blur(input);
 expect(input.getAttribute('aria-invalid')).toBe('true');
 expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toContain('formato');
 fireEvent.input(input,{target:{value:'Capa'}});
 expect(input.getAttribute('aria-invalid')).toBeNull();
 expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toContain('Entre 3 y 120');
});
