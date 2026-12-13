// backend/player-auth.mjs
import { initializeServerApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore, doc, runTransaction, serverTimestamp } from "firebase/firestore/lite";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "gen-lang-client-0388568423",
  appId: "1:1098055786039:web:eb6dbb94a650ddf1b0e9b2",
  apiKey: "AIzaSyCqNrc0ya2XTytdVQpSs8Mjwp5USpTK5L4",
  authDomain: "gen-lang-client-0388568423.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-f6f004fb-5a8f-4bbf-ab4d-ec0dd892cc5f",
  storageBucket: "gen-lang-client-0388568423.firebasestorage.app",
  messagingSenderId: "1098055786039",
  measurementId: "",
  oAuthClientId: "1098055786039-83bk4hhm7jp0uo33fdv6ko1qh2f1v11m.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/utils/deviceAuthLogic.ts
function isValidDeviceId(deviceId) {
  const clean = String(deviceId || "").trim();
  return clean.length >= 8 && clean.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(clean);
}
function maskEmailForNotice(email) {
  const clean = String(email || "").trim().toLowerCase();
  const atIndex = clean.indexOf("@");
  if (atIndex <= 0) return "verified Google account";
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}${"*".repeat(Math.min(5, local.length - 2))}${local[local.length - 1]}@${domain}`;
}

// src/utils/profileLogic.ts
var TACTICAL_ROLES = [
  "Rusher",
  "IGL",
  "Sniper",
  "Support",
  "All-Rounder"
];
var SERVER_REGIONS = [
  "South Asia (IST)",
  "SEA (SGT)",
  "MENA (GST)",
  "Europe (CET)"
];
function normalizeTacticalRole(value) {
  const trimmed = String(value || "").trim();
  const match = TACTICAL_ROLES.find(
    (role) => role.toLowerCase() === trimmed.toLowerCase()
  );
  return match || "Rusher";
}
function normalizeServerRegion(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return SERVER_REGIONS[0];
  return trimmed.slice(0, 60);
}
function validatePlayerProfileInput(input) {
  const ign = String(input.ign || "").trim();
  const squadName = String(input.squadName || "").trim();
  const uid = String(input.uid || "").trim();
  const region = normalizeServerRegion(input.region);
  const tacticalRole = normalizeTacticalRole(input.tacticalRole);
  const bio = String(input.bio || "").trim();
  if (ign.length < 2 || ign.length > 32) {
    return {
      valid: false,
      error: "Player IGN must be between 2 and 32 characters."
    };
  }
  if (squadName.length < 2 || squadName.length > 40) {
    return {
      valid: false,
      error: "Primary Squad Name must be between 2 and 40 characters."
    };
  }
  if (!/^[a-zA-Z0-9_-]{5,20}$/.test(uid)) {
    return {
      valid: false,
      error: "Free Fire MAX UID must be 5\u201320 alphanumeric characters."
    };
  }
  if (bio.length > 160) {
    return {
      valid: false,
      error: "Player bio must be 160 characters or fewer."
    };
  }
  return {
    valid: true,
    sanitized: {
      ign,
      squadName,
      uid,
      region,
      tacticalRole,
      bio
    }
  };
}

// backend/player-state.mjs
var AuthError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
function planPlayerUpdate({ uid, email }, deviceId, binding, player, action, input) {
  if (binding && binding.ownerUid !== uid || player && player.uid !== uid || player?.boundDeviceId && player.boundDeviceId !== deviceId) {
    throw new AuthError(409, "This account or device is already linked. Use the original browser and Google account.");
  }
  if (["banned", "suspended"].includes(player?.verificationStatus)) {
    throw new AuthError(403, "This player account is restricted.");
  }
  if (action !== "google-session" && (!binding || player?.boundDeviceId !== deviceId)) {
    throw new AuthError(403, "Sign in from your linked browser before accessing your profile.");
  }
  const emailMasked = maskEmailForNotice(email);
  const newBinding = binding ? null : { deviceId, ownerUid: uid, emailMasked };
  let patch = null;
  if (!player) {
    patch = { uid, email, boundDeviceId: deviceId, ign: "--", gameUid: "--", verificationStatus: "pending" };
  } else if (!player.boundDeviceId) {
    patch = { boundDeviceId: deviceId };
  }
  if (action === "save") {
    const result = validatePlayerProfileInput(input);
    if (!result.valid) throw new AuthError(400, result.error);
    const { uid: gameUid, ...fields } = result.sanitized;
    patch = { ...fields, email, gameUid };
  }
  const saved = { ...player, ...patch };
  const badgeInfo = {
    badge: saved.badge ?? null,
    badgeVerified: saved.badgeVerified === true,
    badgeGrantedBy: saved.badgeGrantedBy,
    badgeVerifiedAt: saved.badgeVerifiedAt?.toDate?.().toISOString()
  };
  const profile = saved.gameUid && saved.gameUid !== "--" ? {
    googleUid: uid,
    email,
    emailVerified: true,
    deviceId,
    uid: saved.gameUid,
    ign: saved.ign,
    squadName: saved.squadName ?? "",
    bio: saved.bio ?? "",
    tacticalRole: saved.tacticalRole ?? "Rusher",
    region: saved.region ?? "South Asia (IST)",
    updatedAt: patch ? (/* @__PURE__ */ new Date()).toISOString() : saved.updatedAt?.toDate?.().toISOString(),
    ...badgeInfo
  } : null;
  return { newBinding, patch, result: {
    locked: true,
    boundUid: uid,
    boundEmailMasked: emailMasked,
    profile,
    badgeInfo,
    firestoreSynced: true
  } };
}

// backend/player-auth.mjs
var routes = { "device-status": ["GET"], "google-session": ["POST"], profile: ["GET", "POST"] };
function playerAuth(route) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "private, no-store");
    if (!routes[route].includes(req.method)) {
      res.setHeader("Allow", routes[route].join(", "));
      return res.status(405).json({ error: "Method not allowed." });
    }
    try {
      const input = req.method === "GET" ? req.query : req.body;
      const deviceId = input?.deviceId;
      if (typeof deviceId !== "string" || deviceId !== deviceId.trim() || !isValidDeviceId(deviceId))
        throw new AuthError(400, "Invalid browser device ID.");
      if (route === "device-status") return res.json({ locked: null, requiresSignIn: true });
      const token = route === "google-session" ? input.idToken : /^Bearer (\S+)$/i.exec(req.headers.authorization ?? "")?.[1];
      if (typeof token !== "string" || token.length > 8192 || token.split(".").length !== 3)
        throw new AuthError(401, "A Firebase sign-in token is required.");
      const app = initializeServerApp(firebase_applet_config_default, { authIdToken: token, releaseOnDeref: req });
      const auth = getAuth(app);
      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user || !user.email || !user.emailVerified || user.isAnonymous)
        throw new AuthError(401, "Sign in again with a verified Google account.");
      const info = await user.getIdTokenResult();
      if (info.token !== token || info.signInProvider !== "google.com" || info.claims.aud !== firebase_applet_config_default.projectId || info.claims.sub !== user.uid || info.claims.iss !== "https://securetoken.google.com/" + firebase_applet_config_default.projectId || info.claims.email_verified !== true || info.claims.email !== user.email || !(Number(info.claims.exp) > Date.now() / 1e3) || input.googleUid && input.googleUid !== user.uid || route === "google-session" && input.uid && input.uid !== user.uid)
        throw new AuthError(401, "Invalid Google session. Sign in again.");
      const db = getFirestore(app, firebase_applet_config_default.firestoreDatabaseId);
      const device = doc(db, "deviceBindings", deviceId);
      const player = doc(db, "players", user.uid);
      const action = route === "profile" && req.method === "POST" ? "save" : route;
      const result = await runTransaction(db, async (tx) => {
        const binding = await tx.get(device);
        const account = await tx.get(player);
        const plan = planPlayerUpdate(user, deviceId, binding.data(), account.data(), action, input);
        if (plan.newBinding) tx.set(device, {
          ...plan.newBinding,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        if (plan.patch) tx.set(player, { ...plan.patch, updatedAt: serverTimestamp() }, { merge: true });
        return plan.result;
      });
      return res.json(result);
    } catch (err) {
      if (err instanceof AuthError) return res.status(err.status).json({ error: err.message });
      if (err?.code === "permission-denied") return res.status(403).json({
        error: "Firestore denied access. Check the linked account and the deployed ArenaX rules."
      });
      if (String(err?.code).startsWith("auth/") || err?.code === "unauthenticated")
        return res.status(401).json({ error: "Google session expired or invalid. Sign in again." });
      return res.status(503).json({ error: "ArenaX could not verify the player record. Please try again." });
    }
  };
}
export {
  playerAuth
};
