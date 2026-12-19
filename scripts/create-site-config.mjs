// Creates src/environments/site.ts from the example, unless it already exists.
import { copyFileSync, constants } from 'node:fs';

const dir = new URL('../src/environments/', import.meta.url);
try {
  copyFileSync(new URL('site.example.ts', dir), new URL('site.ts', dir), constants.COPYFILE_EXCL);
} catch (e) {
  if (e.code !== 'EEXIST') throw e;
}
