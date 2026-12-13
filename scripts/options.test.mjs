import assert from 'node:assert/strict'
import {optionFor,frequencies,terms} from '../src/lib/options.mjs'
const base={price:'12000',downPayment:'2000',rate:'0',months:'12',startDate:'2026-10-17'}
for(const {value} of frequencies){const q=optionFor(base,value);assert.equal(q.principal,10000);assert.equal(q.interest,0);assert.equal(q.totalWithDown,12000);assert.equal(q.count,{semanal:52,bisemanal:26,mensual:12}[value])}
assert.equal(optionFor({...base,rate:''},'mensual'),null)
assert.equal(optionFor({...base,downPayment:'12000'},'mensual'),null)
assert.equal(optionFor({...base,downPayment:'-1'},'mensual'),null)
assert.equal(optionFor({...base,price:'12000.001'},'mensual'),null)
assert.equal(optionFor({...base,months:'1.5'},'mensual'),null)
const q=optionFor({...base,rate:'12'},'mensual');assert.equal(q.payment,888.49);assert.equal(q.total,10661.86);assert.equal(q.totalWithDown,12661.86)
const cents=optionFor({...base,price:'1000.29',downPayment:'200.10'},'mensual');assert.equal(cents.principal,800.19)
assert.deepEqual(terms,[6,12,18,24,36,48,60])
console.log('PASS comparison frequencies, explicit rate, down-payment limits, cents, fractional terms and interest totals')
