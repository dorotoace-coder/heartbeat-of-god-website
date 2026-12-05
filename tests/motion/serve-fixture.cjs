const http=require('node:http');
const id='00000000-0000-4000-8000-000000000001';
const word={id,slug:'fixture-word',title:'Local fixture word',publish_date:'2026-01-01',scripture_ref:'Psalm 46:10',scripture_text:'Be still, and know that I am God.',devotional:'Fictional test devotional.',published:true,image_url:null,created_at:'2026-01-01T00:00:00Z'};
const prayer={id,created_at:'2026-01-01T00:00:00Z',kind:'prayer',name:'Local fixture',message:'Fictional request for testing only.',prayed_count:2};
http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1:3241');const e=u.pathname.split('/').at(-1);let data=[];
res.setHeader('access-control-allow-origin','*');res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-expose-headers','content-range');res.setHeader('content-type','application/json');
if(req.method==='OPTIONS'){res.end();return;}
if(e==='daily_words'){data=u.searchParams.has('slug')?word:[word];res.setHeader('content-range','0-0/1');if(u.searchParams.has('lt')||u.searchParams.has('gt'))data=null;}
if(e==='prayer_wall_entries')data=[prayer];
if(e==='prayer_wall_pray')data=3;
if(e==='sermons')data=[{id,title:'Local fixture recording',preacher:'Example',category:'General',date_preached:'2026-01-06',youtube_url:'https://youtu.be/abcdefghijk',publication_status:'published'}];
res.end(JSON.stringify(data));}).listen(3241,'127.0.0.1',()=>console.log('Local fictional fixture 3241'));
