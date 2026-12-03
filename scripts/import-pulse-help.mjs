// Without --apply this validates the complete private pack locally and makes no network requests.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
const [directory, action, target] = process.argv.slice(2);
assert(directory && (!action || (action==='--apply' && target)), 'Usage: node scripts/import-pulse-help.mjs PRIVATE_PACK [--apply PROJECT_URL]');
const { guides }=JSON.parse(await readFile(join(directory,'guides.json'),'utf8'));
const expected='attendance children-training dailyword departments evangelism events followup formation graduation inquiries intake live media memberhome overview pastorate person-links prayerwall profile program-contacts school training treasury worker-checkin worker-conduct'.split(' ');
assert.deepEqual(guides.map(g=>g.id).sort(),expected);
const files=[];
async function add(path, source, type) {
  const bytes=await readFile(join(directory,'assets',source));
  assert(bytes.length>100,source);
  files.push({path,bytes,type});
}
for (const guide of guides) {
  for (const key of ['title','where','summary','confirmation','recovery']) assert.equal(typeof guide[key],'string');
  assert(guide.steps.length && guide.steps.every(s=>typeof s==='string' && s.trim()));
  if (guide.narration) {
    assert(guide.seconds>0 && guide.seconds<=90);
    for (const [ext,mime] of [['mp4','video/mp4'],['vtt','text/vtt'],['jpg','image/jpeg']])
      await add(guide.id+'/clip.'+ext,'videos/'+guide.id+'.'+ext,mime);
  }
}
assert.equal(files.length,24);
for (const [file,mime] of [['pulse-os-overview.png','image/png'],['pulse-os-overview.pdf','application/pdf'],['pulse-os-team-guide.pdf','application/pdf'],['pulse-os-tutorial-source.txt','text/plain']])
  await add('all-guides/'+file,file,mime);
if (action==='--apply') {
  assert(process.env.SUPABASE_URL===target && process.env.SUPABASE_SERVICE_ROLE_KEY,'The explicit target must match the configured Supabase project.');
  const client=createClient(target,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
  const bucket=await client.storage.getBucket('pulse-help');
  assert(!bucket.error && bucket.data?.public===false,'Apply the private help migration before importing.');
  for (const {path,bytes,type} of files) {
    const {error}=await client.storage.from('pulse-help').upload(path,bytes,{upsert:true,contentType:type,cacheControl:'0'});
    if(error) throw Error('Could not import '+path);
  }
  const rows=guides.map(guide=>({id:guide.id,guide}));
  rows.push({id:'all-guides',guide:{id:'all-guides',steps:[]}});
  const {error}=await client.from('pulse_help_guides').upsert(rows);
  if(error) throw Error('Could not import the guide index.');
}
console.log((action ? 'Imported' : 'Validated')+' '+guides.length+' guides and '+files.length+' private files.');
