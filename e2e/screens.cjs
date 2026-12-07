// Run against a local stack: npm run dev:api (fresh DB) and a build served on :4173 built with VITE_API_URL=http://localhost:8787.
// Signs in as the admin and an employee and opens every screen, reporting any render error.
const { chromium } = require('playwright')
const fs = require('fs')
const U = (process.env.BASE_URL ?? 'http://localhost:4173')
const { keys, tasks, sopId, vid } = JSON.parse(fs.readFileSync(__dirname + '/.keys.json', 'utf8'))
fs.mkdirSync((process.env.OUT_DIR ?? __dirname + '/out'), { recursive: true })
async function as(b, who, vp) {
  const p = await (await b.newContext({ viewport: vp })).newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(`${p.url().replace(U, '')} PAGEERROR ${e.message}`))
  p.on('console', (m) => { if (m.type() === 'error' && !/images\.unsplash|ERR_TUNNEL|favicon|fonts\.g/.test(m.text())) errs.push(`${p.url().replace(U, '')} CONSOLE ${m.text().slice(0, 200)}`) })
  await p.goto(U); await p.waitForTimeout(800)
  await p.fill('#passkey', keys[who]); await p.keyboard.press('Enter')
  await p.waitForURL(/\/(manager|author|employee)/, { timeout: 10000 }); await p.waitForTimeout(1500)
  return { p, errs }
}
;(async () => {
  const b = await chromium.launch()
  const { p, errs } = await as(b, 'Elena Rossi', { width: 1440, height: 900 })
  const routes = ['/manager', '/manager/tasks', '/manager/assign-rooms', '/manager/incidents', '/manager/staff', '/manager/shift-cover', '/manager/acknowledgments', '/manager/notices',
    '/manager/team-progress', '/manager/sop-results', '/manager/sops', '/manager/sop-policy', '/manager/guided-or-standard', '/manager/join-requests', '/manager/platform',
    '/manager/lead/board', '/manager/lead/planner', '/manager/lead/pulse', '/author', '/author/new', `/author/sops/${sopId}`, '/author/feedback', '/author/use-results', '/author/platform',
    '/employee', '/employee/guides', `/employee/guides/${sopId}`, '/employee/reports', '/employee/me', '/screens']
  for (const r of routes) {
    await p.goto(U + r); await p.waitForTimeout(1300)
    const h = (await p.locator('h1').first().textContent().catch(() => '—'))?.trim()
    const boundary = await p.getByText(/Something went wrong|This screen hit a problem/i).count()
    console.log(r.padEnd(34), '|', h, boundary ? ' !! ERROR BOUNDARY' : '')
    await p.screenshot({ path: `${process.env.OUT_DIR ?? __dirname + '/out'}/${r.replace(/\//g, '_') || 'root'}.png` })
  }
  const m = await as(b, 'Maya Fernando', { width: 390, height: 844 })
  for (const r of ['/employee', `/employee/tasks/${tasks.t1}`, '/employee/guides', '/employee/reports', '/employee/me']) {
    await m.p.goto(U + r); await m.p.waitForTimeout(1300)
    console.log('maya', r.padEnd(29), '|', (await m.p.locator('h1').first().textContent().catch(() => '—'))?.trim())
    await m.p.screenshot({ path: `${process.env.OUT_DIR ?? __dirname + '/out'}/maya${r.replace(/\//g, '_')}.png` })
  }
  console.log('ERRORS:\n' + [...errs, ...m.errs].join('\n'))
  await b.close()
})().catch((e) => { console.error('FAILED', e.message.split('\n')[0]); process.exit(1) })
