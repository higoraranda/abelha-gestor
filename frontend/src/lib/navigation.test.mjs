import test from 'node:test'
import assert from 'node:assert/strict'
import { NAVIGATION, resolveNavigation } from './navigation.ts'
test('old CRM links resolve without a space and invalid Personal views stay Personal',()=>{
  assert.deepEqual(resolveNavigation(null,'finance'),{space:'crm',view:'finance'})
  assert.deepEqual(resolveNavigation(null,'templates'),{space:'crm',view:'quote-models'})
  assert.deepEqual(resolveNavigation('personal','finance'),{space:'personal',view:'personal-overview'})
  assert.deepEqual(resolveNavigation(null,'personal-projects'),{space:'personal',view:'personal-projects'})
})
test('the calculator is routable and listed in the CRM workspace',()=>{
  assert.equal(NAVIGATION.some(item=>item.id==='quote-models'),true)
  assert.deepEqual(resolveNavigation(null,'quote-models'),{space:'crm',view:'quote-models'})
})

test('old links to discontinued views resolve to the corresponding workspace overview',()=>{
  assert.deepEqual(resolveNavigation(null,'inbox'),{space:'crm',view:'overview'})
  for(const view of ['personal-prices','personal-review']) {
    assert.deepEqual(resolveNavigation(null,view),{space:'personal',view:'personal-overview'})
  }
})
