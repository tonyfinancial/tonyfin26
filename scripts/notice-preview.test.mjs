import assert from 'node:assert/strict'
import {noticePreview} from '../src/lib/notice-preview.mjs'
const f={id:'demo',status:'activo',terms_version:2,repayment_schedule:[{due:'2026-01-01',amount:100},{due:'2026-02-01',amount:100}]}
assert.deepEqual(noticePreview({financings:[],payments:[]},'2026-02-05'),[])
assert.deepEqual(noticePreview({financings:[f],payments:[{financing_id:'demo',amount:125,paid_at:'2026-01-20',payment_status:'pagado'},{financing_id:'demo',amount:75,paid_at:'2026-02-02',payment_status:'pendiente'}]},'2026-02-05'),[{overdue:75,daysLate:4}])
assert.throws(()=>noticePreview({financings:[f],payments:[{financing_id:'demo',amount:100,paid_at:'2026-01-02',payment_status:null}]},'2026-02-05'),/requiere revisión/)
assert.throws(()=>noticePreview({financings:[{...f,terms_version:1}],payments:[]},'2026-02-05'),/requiere revisión/)
assert.throws(()=>noticePreview({financings:[f,f],payments:[]},'2026-02-05'),/requiere revisión/)
console.log('PASS: vista previa y datos que requieren revisión')
