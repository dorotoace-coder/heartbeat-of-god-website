// Prepare the private authoring pack. Pass its directory explicitly to avoid web output.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const root=resolve(process.argv[2] ?? '.');
if(root.startsWith(process.cwd()+'/') || root===process.cwd()) throw Error('Choose the private pack directory outside the checkout.');
const library={};
runInNewContext(ts.transpileModule(readFileSync(join(root,'guides-source.ts'),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,{exports:library});
writeFileSync(join(root,'guides.json'),JSON.stringify({edition:library.guideEdition,start:library.startSteps,guides:library.pulseGuides},null,2));
writeFileSync(join(root,'assets/pulse-os-tutorial-source.txt'),library.videoSourcePack());
