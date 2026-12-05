import {test} from 'node:test';import assert from 'node:assert/strict';
import {check,run} from './check.mjs';
test('external check uses fixed destination, bounded request and strict health response',async()=>{
 assert.equal(await check(async(url,options)=>{assert.equal(url,'https://heartbeatofgod.ca/api/site-health');assert.equal(options.redirect,'error');assert.ok(options.signal);return Response.json({healthy:true});}),true);
 for(const response of [new Response('unavailable',{status:503}),Response.json([]),Response.json({healthy:false}),new Response('not json'),Response.json({healthy:'true'})]) assert.equal(await check(async()=>response),false);
});
test('outage is retried once; recovery suppresses failed status',async()=>{
 let calls=0,waits=0;assert.equal(await run(async()=>{calls++;return Response.json({healthy:calls===2});},async()=>{waits++;}),true);assert.equal(calls,2);assert.equal(waits,1);
 calls=0;assert.equal(await run(async()=>{calls++;throw Error('offline');},async()=>{}),false);assert.equal(calls,2);
});
