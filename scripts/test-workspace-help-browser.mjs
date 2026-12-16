// Fictional account and local-only fixtures. No ministry records or credentials.
import assert from 'node:assert/strict';
const { chromium,expect }=await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3217';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const user={id:'00000000-0000-4000-8000-000000000001',email:'recorder@example.test',role:'authenticated',aud:'authenticated'};
const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,role:user.role,exp:Date.now()/1000+3600})).toString('base64url'),'test-only'].join('.');
const guide={id:'attendance',title:'Service attendance',summary:'Record a headcount',where:'Attendance',steps:['Choose the service.'],confirmation:'Saved',recovery:'Keep your counts and retry the same report.'};
const service={id:'example',title:'Sunday Celebration Service',service_date:'2026-11-29',service_time:'09:00:00',recorded:false};
try {
  for(const width of [390,1280]) {
    const ctx=await browser.newContext({viewport:{width,height:840}});
    await ctx.addInitScript(({user,token})=>localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:Date.now()/1000+3600,token_type:'bearer',user})),{user,token});
    const page=await ctx.newPage();
    let posts=0, stored=null;
    await page.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin===base) return route.continue();
      if(url.hostname!=='placeholder.supabase.co') return route.abort();
      const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      const endpoint=url.pathname.split('/').at(-1);
      if(url.pathname==='/auth/v1/user') return reply(user);
      if(endpoint==='staff_workspaces') return reply(['attendance']);
      if(endpoint==='staff_workspace') return reply('attendance');
      if(endpoint==='service_attendance_access') return reply({can_submit:true,can_schedule:false,can_correct:false});
      if(endpoint==='can_add_pulse_service') return reply(true);
      if(endpoint==='shared_service_choices') return reply([{...service,recorded:!!stored}]);
      if(endpoint==='pulse_help_guides') return reply([{guide}]);
      if(endpoint==='service_attendance') {
        if(request.method()==='POST') {
          posts++;
          if(posts===1) { stored=request.postDataJSON(); return route.abort('failed'); }
          assert.deepEqual(request.postDataJSON(),stored);
          return reply({code:'23505',message:'duplicate'},409);
        }
        return reply(request.headers().accept?.includes('object') ? stored : stored ? [stored] : []);
      }
      return reply([]);
    });
    await page.goto(base+'/admin?view=attendance');
    const picker=page.getByLabel('Which service are you recording?');
    await expect(picker).toBeVisible();
    await expect(page.getByLabel('Men',{exact:true})).toBeDisabled();
    await picker.selectOption('example');
    await page.getByLabel('Men',{exact:true}).fill('2');
    await page.getByLabel('Women',{exact:true}).fill('3');
    await page.getByLabel('Children',{exact:true}).fill('1');
    await page.getByLabel('Newcomers',{exact:true}).fill('7');
    await page.getByRole('button',{name:'Save headcount'}).click();
    await expect(page.locator('form').getByRole('alert')).toContainText('included');
    assert.equal(posts,0);
    await page.getByLabel('Newcomers',{exact:true}).fill('1');
    await page.getByRole('button',{name:'Save headcount'}).click();
    await expect(page.locator('form').getByRole('alert')).toContainText('counts are still here');
    await expect(page.getByLabel('Women',{exact:true})).toHaveValue('3');
    await page.getByRole('button',{name:'Guide me',exact:true}).click();
    await expect(page.getByRole('region',{name:'Ask Wordie'})).toContainText(guide.recovery);
    await page.getByRole('button',{name:'Close',exact:true}).click();
    await page.getByRole('button',{name:'Save headcount'}).click();
    await expect(page.getByText(/Saved · .*6 attendees/)).toBeVisible();
    assert.equal(posts,2);
    await page.reload();
    await picker.selectOption('example');
    await expect(page.getByText(/already has a saved headcount/)).toBeVisible();
    await expect(page.getByRole('button',{name:'Save headcount'})).toHaveCount(0);
    await page.goto(base+'/admin?view=help&guide=treasury');
    await expect(page.getByText('That guide is unavailable', {exact:false})).toBeVisible();
    await expect(page.locator('option',{hasText:'Treasury'})).toHaveCount(0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.goto(base+'/login');
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('pulse-help',{detail:'signin'})));
    await page.getByRole('button',{name:'Guide me',exact:true}).click();
    await page.getByRole('button',{name:'Reset my password'}).click();
    await expect(page.getByRole('region',{name:'Ask Wordie'})).toContainText('newest reset email');
    await ctx.close();
    console.log('PASS validation, interrupted save, retained counts, Wordie recovery, duplicate-safe retry, scoped help and sign-in at '+width+'px');
  }
}finally{await browser.close();}
