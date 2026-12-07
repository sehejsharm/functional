// Run against a local stack: npm run dev:api (fresh DB) and a build served on :4173 built with VITE_API_URL=http://localhost:8787.
// Employee checks in, works a room (with a photo) and sends it for verification; the manager verifies it.
const { chromium } = require('playwright'); const fs = require('fs')
const U = (process.env.BASE_URL ?? 'http://localhost:4173')
const { keys, tasks } = JSON.parse(fs.readFileSync(__dirname + '/.keys.json', 'utf8'))
const log = (...a) => console.log('•', ...a)
async function as(b, who, vp) {
  const p = await (await b.newContext({ viewport: vp })).newPage(); const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(U); await p.waitForTimeout(700); await p.fill('#passkey', keys[who]); await p.keyboard.press('Enter'); await p.waitForURL(/\/(manager|author|employee)/); await p.waitForTimeout(1500)
  return { p, errs }
}
const state = async (who) => {
  const tok = (await (await fetch((process.env.API_URL ?? 'http://localhost:8787') + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passkey: keys[who] }) })).json()).token
  return (await (await fetch((process.env.API_URL ?? 'http://localhost:8787') + '/state', { headers: { Authorization: 'Bearer ' + tok } })).json()).state
}
;(async () => {
  const b = await chromium.launch()
  const { p: m, errs } = await as(b, 'Maya Fernando', { width: 390, height: 844 })
  await m.getByRole('button', { name: 'Check in' }).first().click(); await m.waitForTimeout(1500)
  log('maya checked in on server:', (await state('Elena Rossi')).attendance.some((a) => a.mark === 'checkin' && a.personId !== undefined && Date.parse(a.at) > Date.now() - 60e3))
  await m.goto(U + '/employee/tasks/' + tasks.t1); await m.waitForTimeout(1200)
  await m.getByRole('button', { name: /^Start room/ }).first().click(); await m.waitForTimeout(1200)
  const dlg = m.locator('[role=dialog] button', { hasText: /Start/ }); if (await dlg.count()) { await dlg.last().click(); await m.waitForTimeout(800) }
  for (let n = 1; n <= 3; n++) { await m.getByRole('button', { name: new RegExp(`^Step ${n}`) }).first().click().catch(async () => { await m.locator('ol li button').nth(n - 1).click() }); await m.waitForTimeout(500) }
  const jpg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64')
  await m.setInputFiles('input[type=file][accept="image/*"]', { name: 'step.jpg', mimeType: 'image/jpeg', buffer: jpg }); await m.waitForTimeout(2500)
  let t = (await state('Elena Rossi')).tasks.find((x) => x.id === tasks.t1)
  log('server task after ticks:', t.status, 'steps', t.doneStepIds.length, 'photo', Object.keys(t.photoKeys ?? {}).length)
  const fin = m.getByRole('button', { name: /verification|Finish|Send to|Submit/i }).first(); await fin.click(); await m.waitForTimeout(800)
  const conf = m.locator('[role=dialog] button', { hasText: /Send|Submit|Finish|verification/i }); if (await conf.count()) { await conf.last().click() }
  await m.waitForTimeout(1500)
  t = (await state('Elena Rossi')).tasks.find((x) => x.id === tasks.t1); log('server status after finish:', t.status)
  const { p: e, errs: e2 } = await as(b, 'Elena Rossi', { width: 1440, height: 900 })
  await e.goto(U + '/manager/tasks?task=' + tasks.t1); await e.waitForTimeout(1500)
  await e.getByRole('button', { name: 'Record verification' }).click(); await e.waitForTimeout(800)
  const vc = e.locator('[role=dialog] button', { hasText: /Verify|Confirm/ }); if (await vc.count() > 1) await vc.last().click()
  await e.waitForTimeout(1500)
  t = (await state('Elena Rossi')).tasks.find((x) => x.id === tasks.t1); log('server status after manager verify:', t.status, 'verifiedBy', !!t.verifiedById)
  await m.waitForTimeout(1500); log('maya sees done live:', await m.getByText(/verified|Done|complete/i).count() > 0)
  await e.screenshot({ path: (process.env.OUT_DIR ?? __dirname + '/out') + '/flow-manager.png' })
  console.log('errors', [...errs, ...e2])
  await b.close()
})().catch((err) => { console.error('FAILED', err.message.split('\n')[0]); process.exit(1) })
