import test from 'node:test'
import assert from 'node:assert/strict'
import { NAVIGATION, resolveNavigation } from './navigation.ts'
test('old CRM links resolve without a space and invalid Personal views stay Personal',()=>{
  assert.deepEqual(resolveNavigation(null,'finance'),{space:'crm',view:'finance'})
  assert.deepEqual(resolveNavigation(null,'templates'),{space:'crm',view:'quote-models'})
  assert.deepEqual(resolveNavigation('personal','finance'),{space:'personal',view:'personal-overview'})
  assert.deepEqual(resolveNavigation(null,'personal-projects'),{space:'personal',view:'personal-projects'})
})
test('the calculator remains routable without being a main navigation item',()=>{
  assert.equal(NAVIGATION.some(item=>item.id==='quote-models'),false)
  assert.deepEqual(resolveNavigation(null,'quote-models'),{space:'crm',view:'quote-models'})
})
