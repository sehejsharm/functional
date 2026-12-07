// Run against a local stack: npm run dev:api (fresh DB) and a build served on :4173 built with VITE_API_URL=http://localhost:8787.
// Seeds a property, staff with passkeys, rooms, shifts, a published SOP and work in progress. Needs SETUP_TOKEN=local-setup in worker/.dev.vars.
// Seeds a fresh local Mise backend through the real API, the way people would through the app.
const A = (process.env.API_URL ?? 'http://localhost:8787')
const fs = require('fs')
let tok = ''
const call = async (path, body, token = tok, method = 'POST') => {
  const r = await fetch(A + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json(); if (!r.ok || j.ok === false) throw new Error(path + ' ' + JSON.stringify(body?.action?.type ?? body) + ' → ' + JSON.stringify(j)); return j
}
const act = (action, token) => call('/action', { action }, token)
const id = (p) => `${p}-${Math.random().toString(36).slice(2, 12)}`
const hm = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Colombo' })
;(async () => {
  const { passkey: adminPk } = await call('/setup', { setupToken: 'local-setup', propertyName: 'Aurora Grand Colombo', city: 'Colombo', timeZone: 'Asia/Colombo', adminName: 'Elena Rossi' })
  tok = (await call('/auth/login', { passkey: adminPk })).token
  const st = (await (await fetch(A + '/state', { headers: { Authorization: 'Bearer ' + tok } })).json()).state
  const attendant = st.jobRoles.find((r) => r.name === 'Room attendant').id
  const admin = st.people[0].id
  for (const n of ['101', '102', '104', '114', '208', '305', '309', '312']) await act({ type: 'upsertRoom', room: { id: id('room'), number: n, floor: +n[0], wing: +n % 2 ? 'East' : 'West' } })
  const people = {}, keys = { 'Elena Rossi': adminPk }
  for (const [name, grants] of [['Maya Fernando', [{ portal: 'employee', tier: 'base' }]], ['Joseph Dsouza', [{ portal: 'employee', tier: 'base' }]], ['Leah Cohen', [{ portal: 'author', tier: 'base' }, { portal: 'manager', tier: 'base' }]]]) {
    const pid = id('person'); people[name] = pid
    await act({ type: 'upsertPerson', person: { id: pid, name, jobRoleId: attendant, title: '' } })
    keys[name] = (await call('/admin/accounts', { personId: pid, name, grants })).passkey
  }
  const now = Date.now()
  const shiftId = id('shift')
  await act({ type: 'upsertShift', shift: { id: shiftId, name: 'Afternoon', start: hm(now - 2 * 3600e3), end: hm(now + 6 * 3600e3), staffTarget: 2, team: 'Housekeeping', memberIds: [people['Maya Fernando'], people['Joseph Dsouza']] } })
  await act({ type: 'upsertShift', shift: { id: id('shift'), name: 'Night', start: hm(now + 6 * 3600e3), end: hm(now + 14 * 3600e3), staffTarget: 1, team: 'Housekeeping', memberIds: [] } })
  // SOP: draft → publish (review step is off)
  const vid = id('ver'), sopId = id('sop')
  const d = (await act({ type: 'newDraftFrom', id: vid, sopId, versionId: null })).value
  const steps = ['Knock, announce housekeeping and confirm the room is clear.', 'Reset bed, bathroom and surfaces in the shown order.', 'Walk the guest path and request an independent check.']
    .map((t, i) => ({ id: `${vid}-s${i + 1}`, icon: 'check', instruction: t, guestCare: '', requireCheck: i === 2, allowPhoto: i === 1 }))
  await act({ type: 'saveDraft', version: { ...d, title: 'Guest room reset', code: 'HK-ROOM-RESET', jobRoleId: attendant, timeTargetMin: 25, tags: ['roomcare'], steps } })
  await act({ type: 'submitForReview', versionId: vid })
  // Assign two rooms to Maya, one to Joseph
  const s2 = (await (await fetch(A + '/state', { headers: { Authorization: 'Bearer ' + tok } })).json()).state
  const room = (n) => s2.rooms.find((r) => r.number === n).id
  const t1 = id('task'), t2 = id('task'), t3 = id('task')
  const iso = (ms) => new Date(ms).toISOString()
  await act({ type: 'assignTask', id: t1, shiftId, personId: people['Maya Fernando'], roomId: room('114'), start: iso(now - 60e3), end: iso(now + 24 * 60e3), priority: 'urgent', sopId })
  await act({ type: 'assignTask', id: t2, shiftId, personId: people['Maya Fernando'], roomId: room('208'), start: iso(now + 40 * 60e3), end: iso(now + 65 * 60e3), priority: 'standard', sopId, notes: 'Late checkout — guest leaves at 5 PM' })
  await act({ type: 'assignTask', id: t3, shiftId, personId: people['Joseph Dsouza'], roomId: room('305'), start: iso(now - 60e3), end: iso(now + 24 * 60e3), priority: 'standard', sopId })
  // Joseph works his room to verification
  const jt = (await call('/auth/login', { passkey: keys['Joseph Dsouza'] }, '')).token
  await act({ type: 'checkIn', id: id('att') }, jt)
  await act({ type: 'startTask', taskId: t3 }, jt)
  for (const s of steps) await act({ type: 'toggleStep', taskId: t3, stepId: s.id }, jt)
  await act({ type: 'requestVerification', taskId: t3 }, jt)
  await act({ type: 'reportIssue', id: id('iss'), taskId: t3, text: 'Bathroom tap is dripping', category: 'maintenance', severity: 'medium' }, jt)
  await act({ type: 'sendNotice', id: id('ntc'), title: 'VIP arrival on floor 3', body: 'Rooms 305–312 must be verified by 4 PM.', replyNeeded: true, audience: 'team', teamShiftId: shiftId, recipientIds: [people['Maya Fernando'], people['Joseph Dsouza']] })
  fs.writeFileSync(__dirname + '/.keys.json', JSON.stringify({ keys, tasks: { t1, t2, t3 }, sopId, vid }, null, 2))
  console.log('seeded; passkeys for', Object.keys(keys).join(', '))
})().catch((e) => { console.error('SEED FAILED', e.message); process.exit(1) })
