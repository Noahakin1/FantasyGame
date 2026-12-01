import { test, expect, type Page } from '@playwright/test';
async function currentSession(page: Page) { const id = page.url().split('/').pop()!; return await (await page.request.get('/api/session/' + id)).json(); }
async function chooseFirst(page: Page, slot: number) { await page.getByRole('button', { name: `Search player for slot ${slot}` }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await page.locator('.search-result').first().click(); await expect(page.getByRole('dialog')).not.toBeVisible(); }
test('a full seven-question flight works, persists, and shares a result', async ({ page, context }) => {
  const errors: string[]=[]; page.on('pageerror',e=>errors.push(e.message));
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.goto('/'); await expect(page.getByRole('button',{name:'Launch Daily Challenge'})).toBeEnabled();
  await page.screenshot({path:'test-results/home-desktop.png',fullPage:true});
  await page.getByRole('button',{name:'Launch Daily Challenge'}).click(); await page.waitForURL('**/play/**');
  const url=page.url(); let s=await currentSession(page); expect(s.status).toBe('playing');
  await chooseFirst(page,1); await page.reload(); await expect(page.locator('.selected-players .player-card')).toHaveCount(1);
  const recovered=await currentSession(page); expect(recovered.id).toBe(s.id); expect(recovered.deadline).toBe(s.deadline);
  for(let i=0;i<7;i++) {
    s=await currentSession(page); const q=s.challenge.questions[s.index];
    await expect(page.locator('.question-panel')).toBeVisible();
    if(q.kind==='decision'||q.kind==='consensus') await page.getByRole('button',{name:'ACCEPT',exact:true}).click();
    else if(q.kind==='compare') { await page.locator('.compare-option').first().click(); await page.getByRole('button',{name:'Lock In Answer'}).click(); }
    else if(q.kind==='rank') { await page.locator('.rank-arrows button').nth(1).click(); await page.getByRole('button',{name:'Lock In Rankings'}).click(); }
    else { if(i!==0) for(let n=1;n<=q.slots;n++) await chooseFirst(page,n); await page.getByRole('button',{name:'Submit Your Trade'}).click(); }
    await expect(page.locator('.reveal-panel')).toBeVisible(); await expect(page.getByText('TRAJECTORY CONFIRMED')).toBeVisible();
    if(i===0) await page.screenshot({path:'test-results/reveal-desktop.png',fullPage:true});
    await page.getByRole('button',{name:i===6?'See Your Final Destination':'Continue Your Journey'}).click();
    if(i<6) await expect(page.locator('.hud-question')).toContainText(`Question ${i+2}`);
  }
  await expect(page.getByRole('button',{name:'Share Your Flight'})).toBeVisible();
  await page.screenshot({path:'test-results/results-desktop.png',fullPage:true});
  await page.getByRole('button',{name:'Share Your Flight'}).click(); await expect(page.getByRole('button',{name:'Copied to clipboard'})).toBeVisible();
  const copied=await page.evaluate(()=>navigator.clipboard.readText()); expect(copied).toContain('TRADEORBIT'); expect(copied).toContain('/ 7,000');
  await page.goto('/'); await page.getByRole('button',{name:'View Today’s Flight'}).click(); await expect(page).toHaveURL(url); await expect(page.locator('.results-main')).toBeVisible();
  await page.goto('/stats'); await expect(page.locator('.stat-card').first()).toContainText('1');
  await page.goto('/leaderboard'); await expect(page.locator('.you-row')).toHaveCount(1);
  await page.goto('/admin'); await page.locator('.data-table button').first().click(); await expect(page.getByRole('dialog')).toBeVisible(); await expect(page.getByRole('dialog').locator('details')).toHaveCount(7); await page.getByRole('button',{name:'Close dialog'}).click();
  expect(errors).toEqual([]);
});
test('an expired timer records zero once and the next question gets a fresh timer', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button',{name:'Practice Mode',exact:true}).click(); await page.waitForURL('**/play/**');
  const original=await currentSession(page);
  await expect(page.locator('.reveal-panel')).toBeVisible({timeout:40000});
  await expect(page.getByRole('heading',{name:'Time’s up. Keep exploring.'})).toBeVisible();
  await page.reload(); const expired=await currentSession(page); expect(expired.answers).toHaveLength(1); expect(expired.answers[0].evaluation.score).toBe(0);
  await page.getByRole('button',{name:'Continue Your Journey'}).click(); await expect(page.locator('.hud-question')).toContainText('Question 2');
  const next=await currentSession(page); expect(next.deadline).toBeGreaterThan(original.deadline); expect(next.status).toBe('playing');
});
test('mobile search, filters, preferences, and practice layout work without overflow', async ({ page }) => {
  await page.setViewportSize({width:390,height:844}); await page.goto('/');
  await expect(page.getByRole('button',{name:'Practice Mode',exact:true})).toBeEnabled();
  await page.screenshot({path:'test-results/home-mobile.png',fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Reduce motion'}).click(); await expect(page.getByRole('button',{name:'Enable full motion'})).toBeVisible();
  await page.getByRole('button',{name:'Practice Mode',exact:true}).click(); await page.waitForURL('**/play/**');
  await page.getByRole('button',{name:'Search player for slot 1'}).click(); await page.getByRole('textbox',{name:'Search players'}).fill('jeffersn');
  const excluded=(await currentSession(page)).challenge.questions[0].targetIds;
  if(!excluded.includes('demo:justinjefferson')) await expect(page.locator('.search-result')).toContainText('Justin Jefferson');
  await page.getByRole('button',{name:'Clear search'}).click(); await page.getByRole('button',{name:'QB',exact:true}).click(); await page.getByLabel('Filter by team').selectOption('BUF');
  if(!excluded.includes('demo:joshallen')) { await expect(page.locator('.search-result')).toHaveCount(1); await page.locator('.search-result').click(); } else await page.getByRole('button',{name:'Close dialog'}).click();
  await page.screenshot({path:'test-results/game-mobile.png',fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.reload(); await expect(page.getByRole('button',{name:'Enable full motion'})).toBeVisible();
});
test('admin validation, daily preview, and scenario creation are functional', async ({ page }) => {
  await page.goto('/admin'); await expect(page.getByRole('heading',{name:'Active valuation snapshot'})).toBeVisible();
  await page.getByRole('button',{name:'Generate / inspect daily mission'}).click(); await expect(page.locator('details.admin-preview')).toHaveCount(7);
  const players=await (await page.request.get('/api/admin/export')).json();
  const invalid=await page.request.post('/api/admin/import',{data:{source:'Test',format:'json',text:JSON.stringify([players[0],players[0]])}}); expect(invalid.status()).toBe(400);
  await page.getByLabel('You receive',{exact:true}).selectOption([players[0].id]); await page.getByLabel('You give',{exact:true}).selectOption([players[1].id,players[3].id]);
  await page.getByRole('button',{name:'Save scenario'}).click(); await expect(page.getByText('Trade scenario saved.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Launch scenario in practice'}).first().click(); await page.waitForURL('**/play/**'); await expect(page.getByRole('button',{name:'ACCEPT',exact:true})).toBeVisible();
});
