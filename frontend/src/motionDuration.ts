// The production CSS optimizer may serialize 210ms as .21s. Web Animations
// and timers consume milliseconds, unlike CSS time-valued custom properties.
export function cssTimeMs(value:string,fallback:number):number{
 const match=/^(\d*\.?\d+)(ms|s)$/.exec(value.trim());
 if(!match)return fallback;
 const amount=Number(match[1])*(match[2]==='s'?1000:1);
 return Number.isFinite(amount)&&amount>=0?amount:fallback;
}
