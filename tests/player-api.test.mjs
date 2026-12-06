import test from 'node:test'
import assert from 'node:assert/strict'
import login from '../api/auth/google-session.js'
import profile from '../api/auth/profile.js'
import status from '../api/auth/device-status.js'

async function call(handler, method, input) {
  const response = {
    code:200,
    setHeader(){},
    status(code){this.code=code; return this},
    json(data){return {code:this.code,data}}
  }
  return handler({headers:{},method,query:input,body:input},response)
}
test('deployed session handler rejects client-supplied identity without a token', async () => {
  const input = {deviceId:'browser01',uid:'account',emailVerified:true}
  const res = await call(login,'POST',input)
  assert.equal(res.code,401)
  assert.ok(res.data.error)
  assert.equal((await call(profile,'POST',input)).code,401)
  assert.equal((await call(profile,'GET',input)).code,401)
})
test('anonymous requests cannot discover device owners',async () => {
  assert.deepEqual((await call(status,'GET',{deviceId:'browser01'})).data,
    {locked:null,requiresSignIn:true})
  assert.equal((await call(status,'GET',{deviceId:'../invalid'})).code,400)
})
