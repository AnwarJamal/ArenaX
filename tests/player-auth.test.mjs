import test from 'node:test'
import assert from 'node:assert/strict'
import { planPlayerUpdate } from '../backend/player-state.mjs'
const user = { uid:'account', email:'test@example.org' }
const device = 'browser01'
const run = (binding, player, action='google-session', input={}) =>
  planPlayerUpdate(user,device,binding,player,action,input)
const { newBinding:b, patch:p } = run()
test('both locks are reserved together and a second login writes nothing',()=>{
  assert.equal(b.ownerUid,user.uid)
  assert.equal(p.boundDeviceId,device)
  assert.equal(run(b,p).result.profile,null)
  assert.equal(run(b,p).patch,null)
  assert.equal(run(b,p).newBinding,null)
})
test('refuses both types of mismatch, banned users and unbound profile reads',()=>{
  assert.throws(()=>run({...b,ownerUid:'other'},p),{status:409})
  assert.throws(()=>run(b,{...p,boundDeviceId:'browser02'}),{status:409})
  assert.throws(()=>run(b,{...p,verificationStatus:'banned'}),{status:403})
  assert.throws(()=>run(null,p,'profile'),{status:403})
})
test('validates profile and ignores submitted privileges and email',()=>{
  assert.throws(()=>run(b,p,'save',{uid:'xx'}),{status:400})
  const {patch} = run(b,p,'save',{uid:'123456',ign:'Demo',squadName:'Alpha',badge:'owner',email:'fake'})
  assert.equal(patch.badge,undefined)
  assert.equal(patch.email,user.email)
  assert.equal(run(b,{...p,...patch}).result.profile.uid,'123456')
})
