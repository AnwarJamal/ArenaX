import { maskEmailForNotice } from '../src/utils/deviceAuthLogic.ts'
import { validatePlayerProfileInput } from '../src/utils/profileLogic.ts'

export class AuthError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// "--" cannot pass game UID validation. It reserves a pending account while
// the player completes signup, without treating a partial profile as complete.
export function planPlayerUpdate({ uid, email }, deviceId, binding, player, action, input) {
  if ((binding && binding.ownerUid !== uid) ||
      (player && player.uid !== uid) ||
      (player?.boundDeviceId && player.boundDeviceId !== deviceId)) {
    throw new AuthError(409, 'This account or device is already linked. Use the original browser and Google account.')
  }
  if (['banned', 'suspended'].includes(player?.verificationStatus)) {
    throw new AuthError(403, 'This player account is restricted.')
  }
  if (action !== 'google-session' && (!binding || player?.boundDeviceId !== deviceId)) {
    throw new AuthError(403, 'Sign in from your linked browser before accessing your profile.')
  }
  const emailMasked = maskEmailForNotice(email)
  const newBinding = binding ? null : { deviceId, ownerUid: uid, emailMasked }
  let patch = null
  if (!player) {
    patch = { uid, email, boundDeviceId: deviceId, ign: '--', gameUid: '--', verificationStatus: 'pending' }
  } else if (!player.boundDeviceId) {
    patch = { boundDeviceId: deviceId }
  }
  if (action === 'save') {
    const result = validatePlayerProfileInput(input)
    if (!result.valid) throw new AuthError(400, result.error)
    const { uid: gameUid, ...fields } = result.sanitized
    patch = { ...fields, email, gameUid }
  }
  const saved = { ...player, ...patch }
  const badgeInfo = {
    badge: saved.badge ?? null, badgeVerified: saved.badgeVerified === true,
    badgeGrantedBy: saved.badgeGrantedBy,
    badgeVerifiedAt: saved.badgeVerifiedAt?.toDate?.().toISOString()
  }
  const profile = saved.gameUid && saved.gameUid !== '--' ? {
    googleUid: uid, email, emailVerified: true, deviceId, uid: saved.gameUid,
    ign: saved.ign, squadName: saved.squadName ?? '', bio: saved.bio ?? '',
    tacticalRole: saved.tacticalRole ?? 'Rusher', region: saved.region ?? 'South Asia (IST)',
    updatedAt: patch ? new Date().toISOString() : saved.updatedAt?.toDate?.().toISOString(),
    ...badgeInfo
  } : null
  return { newBinding, patch, result: {
    locked: true, boundUid: uid, boundEmailMasked: emailMasked, profile, badgeInfo, firestoreSynced: true
  } }
}
