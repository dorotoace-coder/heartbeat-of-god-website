// Fictional inputs only. Checks what the calm home menu offers for each kind of worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseMenu,searchEntries,isHomeView,greetingFor,firstNameOf} from '../../src/lib/pulse/menu.ts';
const ids=entries=>entries.map(e=>e.id);
const base={workspace:null,workspaces:[],pastoralAssignment:false,marriagesEnabled:false};

test('home is the bare page or view=home; every other view keeps its own screen',()=>{
 assert.equal(isHomeView(null),true);assert.equal(isHomeView(''),true);assert.equal(isHomeView('home'),true);
 for(const view of ['help','profile','next-action','training','preparation','pastorate','invitation','followup','overview','media','pastor','member'])assert.equal(isHomeView(view),false,view);
});
test('pastors see their dashboard first and no duplicate pastor department',()=>{
 const menu=pulseMenu({...base,workspace:'pastor',workspaces:['pastor','media']});
 assert.equal(menu[0].id,'pastor');assert.equal(menu[0].href,'/admin?view=pastor');
 assert.deepEqual(ids(menu).filter(id=>id.startsWith('department-')),['department-media']);
 assert.equal(menu.find(e=>e.id==='department-media').action,'department');
});
test('department workers get one entry per department; only other departments switch',()=>{
 const menu=pulseMenu({...base,workspace:'attendance',workspaces:['attendance','treasury']});
 assert.ok(!ids(menu).includes('pastor'));
 const current=menu.find(e=>e.id==='department-attendance'),other=menu.find(e=>e.id==='department-treasury');
 assert.equal(current.href,'/admin?view=attendance');assert.equal(current.action,undefined);
 assert.equal(other.action,'department');assert.equal(other.department,'treasury');
 assert.ok(!ids(menu).includes('member'));
});
test('pastorate and marriages appear only when allowed',()=>{
 assert.ok(!ids(pulseMenu({...base,pastoralAssignment:null})).includes('pastorate'));
 assert.ok(!ids(pulseMenu(base)).includes('pastorate'));
 assert.ok(ids(pulseMenu({...base,pastoralAssignment:true})).includes('pastorate'));
 assert.ok(!ids(pulseMenu(base)).includes('marriages'));
 assert.ok(ids(pulseMenu({...base,marriagesEnabled:true})).includes('marriages'));
});
test('members without a department keep their member home links',()=>{
 const menu=ids(pulseMenu(base));
 for(const id of ['next-action','preparation','training','member','serve','journey','help','profile','partnership','signout'])assert.ok(menu.includes(id),id);
 assert.equal(menu.at(-1),'signout');
});
test('search matches names and keywords and ignores empty input',()=>{
 const menu=pulseMenu({...base,workspace:'media',workspaces:['media']});
 assert.deepEqual(searchEntries(menu,'  '),[]);
 assert.equal(searchEntries(menu,'train')[0].id,'training');
 assert.equal(searchEntries(menu,'upload')[0].id,'department-media');
 assert.equal(searchEntries(menu,'log out')[0].id,'signout');
 assert.deepEqual(searchEntries(menu,'zzzz'),[]);
});
test('greeting follows local time and uses the first name only',()=>{
 assert.equal(greetingFor(8),'Good morning');assert.equal(greetingFor(13),'Good afternoon');assert.equal(greetingFor(20),'Good evening');assert.equal(greetingFor(2),'Good evening');
 assert.equal(firstNameOf('  Example   Person '),'Example');assert.equal(firstNameOf(''),'');assert.equal(firstNameOf(undefined),'');
});
