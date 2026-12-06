import { initializeServerApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore, doc, runTransaction, serverTimestamp } from 'firebase/firestore/lite'
import config from '../firebase-applet-config.json' with { type: 'json' }
import { isValidDeviceId } from '../src/utils/deviceAuthLogic.ts'
import { AuthError, planPlayerUpdate } from './player-state.mjs'

const routes = { 'device-status': ['GET'], 'google-session': ['POST'], profile: ['GET','POST'] }

export function playerAuth(route) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store')
    if (!routes[route].includes(req.method)) {
      res.setHeader('Allow', routes[route].join(', '))
      return res.status(405).json({error:'Method not allowed.'})
    }
    try {
      const input = req.method === 'GET' ? req.query : req.body
      const deviceId = input?.deviceId
      if (typeof deviceId !== 'string' || deviceId !== deviceId.trim() || !isValidDeviceId(deviceId))
        throw new AuthError(400, 'Invalid browser device ID.')
      // Never disclose an account, or whether it exists, to a signed-out visitor.
      if (route === 'device-status') return res.json({locked:null, requiresSignIn:true})
      const token = route === 'google-session' ? input.idToken :
        /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1]
      if (typeof token !== 'string' || token.length > 8192 || token.split('.').length !== 3)
        throw new AuthError(401, 'A Firebase sign-in token is required.')

      // Firebase restores the user using accounts:lookup. Firestore enforces
      // the project's rules with this same token. No admin credentials are used.
      const app = initializeServerApp(config, {authIdToken: token, releaseOnDeref: req})
      const auth = getAuth(app)
      await auth.authStateReady()
      const user = auth.currentUser
      if (!user || !user.email || !user.emailVerified || user.isAnonymous)
        throw new AuthError(401, 'Sign in again with a verified Google account.')
      const info = await user.getIdTokenResult()
      if (info.token !== token || info.signInProvider !== 'google.com' ||
          info.claims.aud !== config.projectId || info.claims.sub !== user.uid ||
          info.claims.iss !== 'https://securetoken.google.com/' + config.projectId ||
          info.claims.email_verified !== true || info.claims.email !== user.email ||
          !(Number(info.claims.exp) > Date.now() / 1000) ||
          (input.googleUid && input.googleUid !== user.uid) ||
          (route === 'google-session' && input.uid && input.uid !== user.uid))
        throw new AuthError(401, 'Invalid Google session. Sign in again.')

      const db = getFirestore(app, config.firestoreDatabaseId)
      const device = doc(db, 'deviceBindings', deviceId)
      const player = doc(db, 'players', user.uid)
      const action = route === 'profile' && req.method === 'POST' ? 'save' : route
      const result = await runTransaction(db, async tx => {
        const binding = await tx.get(device)
        const account = await tx.get(player)
        const plan = planPlayerUpdate(user, deviceId, binding.data(), account.data(), action, input)
        if (plan.newBinding) tx.set(device, {
          ...plan.newBinding, createdAt:serverTimestamp(), updatedAt:serverTimestamp()
        })
        if (plan.patch) tx.set(player, {...plan.patch, updatedAt:serverTimestamp()}, {merge:true})
        return plan.result
      })
      return res.json(result)
    } catch (err) {
      if (err instanceof AuthError) return res.status(err.status).json({error:err.message})
      if (err?.code === 'permission-denied') return res.status(403).json({
        error:'Firestore denied access. Check the linked account and the deployed ArenaX rules.'
      })
      if (String(err?.code).startsWith('auth/') || err?.code === 'unauthenticated')
        return res.status(401).json({error:'Google session expired or invalid. Sign in again.'})
      return res.status(503).json({error:'ArenaX could not verify the player record. Please try again.'})
    }
  }
}
