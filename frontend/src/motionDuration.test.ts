import {expect,test} from 'vitest';
import {cssTimeMs} from './motionDuration';
test('converts minified seconds and milliseconds to the same duration',()=>{
 expect(cssTimeMs('210ms',110)).toBe(210);
 expect(cssTimeMs(' .21s ',110)).toBe(210);
 expect(cssTimeMs('.36s',360)).toBe(360);
 expect(cssTimeMs('0s',120)).toBe(0);
 expect(cssTimeMs('unknown',210)).toBe(210);
});
