import {useId,type InputHTMLAttributes} from 'react';

type Props=InputHTMLAttributes<HTMLInputElement> & {value:string};

// El navegador elige el formato de edición según el sistema operativo.
export function DateInput({value,...props}:Props){
  const id=useId();
  const local=value.split('-').reverse().join('/');
  return <>
    <input {...props} type="date" value={value} aria-describedby={[props['aria-describedby'],id].filter(Boolean).join(' ')}/>
    <small className="local-date" id={id}>{value?'Ecuador · '+local:'Usa el calendario del dispositivo'}</small>
  </>;
}

export function DateField({label,...props}:Props & {label:string}){
  const id=useId();
  return <div className="field date-field">
    <label htmlFor={id}>{label}</label>
    <DateInput {...props} id={id}/>
  </div>;
}
