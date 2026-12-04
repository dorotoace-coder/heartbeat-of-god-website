import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
for(const file of ['src/app/page.tsx','src/app/media/page.tsx','src/app/watch/page.tsx']){
 const source=readFileSync(file,'utf8');
 assert.doesNotMatch(source,/getLatestVideos|getSermonSeries|<LatestVideos|<SermonSeries|YOUTUBE_LIVE_EMBED/,file+' must not inject uncontrolled recordings');
}
assert.match(readFileSync('src/app/media/[slug]/page.tsx','utf8'),/export const dynamic = "force-dynamic"/,'Withdrawn detail pages must recheck publication');
console.log('PASS public routes exclude automatic recordings and detail pages recheck publication');
