import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';
import { PlayerProfile } from './data/arenaxData';
import { ProfileBadge } from './utils/badgeLogic';
import { isValidDeviceId, maskEmailForNotice } from './utils/deviceAuthLogic';
import { HallOfFameEntry } from './utils/hallOfFameLogic';
import type {
  SandboxPaymentSettings,
  SandboxTransactionRequest,
} from './utils/sandboxWalletLogic';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const DEVICE_STORAGE_KEY = 'arenax_device_id_v1';
const IDB_DB_NAME = 'arenax_device_lock_db';
const IDB_STORE_NAME = 'device_meta';
const IDB_KEY = 'primary_device_id';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

void testConnection();

function readDeviceIdFromIndexedDb(): Promise<string | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE_NAME)) {
          database.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        try {
          const database = req.result;
          const tx = database.transaction(IDB_STORE_NAME, 'readonly');
          const store = tx.objectStore(IDB_STORE_NAME);
          const getReq = store.get(IDB_KEY);
          getReq.onsuccess = () => {
            const val = typeof getReq.result === 'string' ? getReq.result : null;
            database.close();
            resolve(val && isValidDeviceId(val) ? val : null);
          };
          getReq.onerror = () => {
            database.close();
            resolve(null);
          };
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeDeviceIdToIndexedDb(deviceId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE_NAME)) {
          database.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        try {
          const database = req.result;
          const tx = database.transaction(IDB_STORE_NAME, 'readwrite');
          tx.objectStore(IDB_STORE_NAME).put(deviceId, IDB_KEY);
          tx.oncomplete = () => {
            database.close();
            resolve();
          };
          tx.onerror = () => {
            database.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function generateDeviceToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `axdev_${hex}`;
}

export async function getOrCreatePersistentDeviceId(): Promise<string> {
  let lsId: string | null = null;
  try {
    const raw = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (raw && isValidDeviceId(raw)) {
      lsId = raw;
    }
  } catch {
    // ignore storage restriction
  }

  const idbId = await readDeviceIdFromIndexedDb();
  const canonical = idbId || lsId || generateDeviceToken();

  try {
    if (localStorage.getItem(DEVICE_STORAGE_KEY) !== canonical) {
      localStorage.setItem(DEVICE_STORAGE_KEY, canonical);
    }
  } catch {
    // ignore storage restriction
  }

  if (idbId !== canonical) {
    await writeDeviceIdToIndexedDb(canonical);
  }

  return canonical;
}

export function subscribeToAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogleFirebase() {
  const credential = await signInWithPopup(auth, googleProvider);
  const idToken = await credential.user.getIdToken();
  return {
    user: credential.user,
    idToken,
  };
}

export async function signInWithGoogleRedirectFirebase(): Promise<void> {
  await signInWithRedirect(auth, googleProvider);
}

export async function consumeGoogleRedirectResult(): Promise<{
  user: User;
  idToken: string;
} | null> {
  const result = await getRedirectResult(auth);
  if (!result || !result.user) return null;
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    idToken,
  };
}

export async function signOutFirebase() {
  await signOut(auth);
}

export async function verifyAndBindDeviceInFirestore(
  user: User,
  deviceId: string
): Promise<{ ok: boolean; reason?: string; message?: string }> {
  const bindingPath = `deviceBindings/${deviceId}`;
  try {
    const bindingRef = doc(db, 'deviceBindings', deviceId);
    const snap = await getDocFromServer(bindingRef);
    if (snap.exists()) {
      const data = snap.data() as { ownerUid?: string; emailMasked?: string };
      if (data.ownerUid && data.ownerUid !== user.uid) {
        return {
          ok: false,
          reason: 'DEVICE_BOUND_TO_OTHER_ACCOUNT',
          message: `This device is already permanently linked to ${data.emailMasked || 'another Google account'}.`,
        };
      }
    } else {
      await setDoc(bindingRef, {
        deviceId,
        ownerUid: user.uid,
        emailMasked: maskEmailForNotice(user.email || ''),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const playerPath = `players/${user.uid}`;
    try {
      const playerSnap = await getDocFromServer(doc(db, 'players', user.uid));
      if (playerSnap.exists()) {
        const playerData = playerSnap.data() as { boundDeviceId?: string };
        if (playerData.boundDeviceId && playerData.boundDeviceId !== deviceId) {
          return {
            ok: false,
            reason: 'ACCOUNT_BOUND_TO_OTHER_DEVICE',
            message: 'This Google account is already bound to another device.',
          };
        }
      }
    } catch (playerErr) {
      if (
        playerErr instanceof Error &&
        playerErr.message.toLowerCase().includes('permission')
      ) {
        handleFirestoreError(playerErr, OperationType.GET, playerPath);
      }
    }

    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('missing or insufficient')) {
      return {
        ok: false,
        reason: 'DEVICE_BOUND_TO_OTHER_ACCOUNT',
        message:
          'This device is already locked to a different Google account in ArenaX security rules.',
      };
    }
    return { ok: true };
  }
}

export async function syncPlayerProfileToFirestore(
  user: User,
  deviceId: string,
  profile: PlayerProfile
): Promise<boolean> {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return false;
  const fullPath = `players/${user.uid}`;
  try {
    const playerRef = doc(db, 'players', user.uid);
    const existingSnap = await getDocFromServer(playerRef);
    const cleanSquad = profile.squadName.trim().slice(0, 80);
    const cleanBio = (profile.bio || '').trim().slice(0, 160);
    const basePayload = {
      uid: user.uid,
      ign: profile.ign.trim().slice(0, 60),
      ...(cleanSquad.length >= 2 ? { squadName: cleanSquad } : {}),
      gameUid: profile.uid.trim().slice(0, 60),
      ...(profile.tacticalRole ? { tacticalRole: profile.tacticalRole } : {}),
      ...(cleanBio ? { bio: cleanBio } : {}),
      email: user.email || profile.email || '',
      boundDeviceId: deviceId,
      region: profile.region.trim().slice(0, 60),
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      await setDoc(playerRef, basePayload, { merge: true });
    } else {
      await setDoc(playerRef, {
        ...basePayload,
        verificationStatus: 'pending',
      });
    }
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, fullPath);
    }
    return false;
  }
}

export async function uploadMediaToFirebaseStorage(
  file: File,
  folder: 'banners' | 'results'
): Promise<{ url: string; source: 'firebase_storage' | 'local_preview' }> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
  if (auth.currentUser) {
    try {
      const storageRef = ref(storage, `arenax/${folder}/${Date.now()}_${safeName}`);
      const snap = await uploadBytes(storageRef, file, { contentType: file.type });
      const url = await getDownloadURL(snap.ref);
      return { url, source: 'firebase_storage' };
    } catch {
      // Fallback to data URI upload if Firebase Storage bucket rules are not yet configured in console
    }
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
  return { url: dataUrl, source: 'local_preview' };
}

export async function syncAdminDocumentToFirestore(
  collectionPath: string,
  docId: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  if (!auth.currentUser) return false;
  const fullPath = `${collectionPath}/${docId}`;
  try {
    await setDoc(
      doc(db, collectionPath, docId),
      {
        ...payload,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, fullPath);
    }
    return false;
  }
}

export async function ensureUserWalletInFirestore(user: User): Promise<boolean> {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return false;
  const fullPath = `wallets/${user.uid}`;
  try {
    const walletRef = doc(db, 'wallets', user.uid);
    const snap = await getDocFromServer(walletRef);
    if (!snap.exists()) {
      await setDoc(walletRef, {
        uid: user.uid,
        email: user.email || '',
        balanceInr: 0,
        totalDepositedInr: 0,
        totalSpentInr: 0,
        totalRefundedInr: 0,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, fullPath);
    }
    return false;
  }
}

export async function syncManualMerchantConfigToFirestore(payload: {
  enabled: boolean;
  merchantName: string;
  upiVpa: string;
  accountHolderLegalName: string;
  adultAgeConfirmed: boolean;
  merchantKycVerified: boolean;
  panMasked?: string;
  instructions?: string;
}): Promise<boolean> {
  if (!auth.currentUser) return false;
  const publicPath = 'manualMerchantConfig/public';
  try {
    await setDoc(doc(db, 'manualMerchantConfig', 'public'), {
      enabled: payload.enabled,
      merchantName: payload.merchantName,
      upiVpa: payload.upiVpa,
      accountHolderLegalName: payload.accountHolderLegalName,
      adultAgeConfirmed: payload.adultAgeConfirmed,
      merchantKycVerified: payload.merchantKycVerified,
      instructions: payload.instructions || '',
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, publicPath);
    }
    return false;
  }
}

export async function syncManualPaymentSubmissionToFirestore(payload: {
  id: string;
  tournamentId: string;
  transactionRef: string;
  normalizedRef: string;
  submittedAmountInr: number;
  proofImageUrl: string;
}): Promise<boolean> {
  if (!auth.currentUser) return false;
  const fullPath = `manualPayments/${payload.id}`;
  try {
    await setDoc(doc(db, 'manualPayments', payload.id), {
      id: payload.id,
      ownerUid: auth.currentUser.uid,
      tournamentId: payload.tournamentId,
      transactionRef: payload.transactionRef,
      normalizedRef: payload.normalizedRef,
      submittedAmountInr: Math.round(payload.submittedAmountInr),
      proofImageUrl: payload.proofImageUrl.slice(0, 750000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.CREATE, fullPath);
    }
    return false;
  }
}

export async function fetchPlayerBadgeFromFirestore(playerUid: string): Promise<{
  badge: ProfileBadge | null;
  badgeVerified: boolean;
  badgeGrantedBy?: string;
} | null> {
  if (!auth.currentUser || !playerUid) return null;
  const fullPath = `players/${playerUid}`;
  try {
    const snap = await getDocFromServer(doc(db, 'players', playerUid));
    if (!snap.exists()) return null;
    const data = snap.data() as {
      badge?: ProfileBadge;
      badgeVerified?: boolean;
      badgeGrantedBy?: string;
    };
    return {
      badge:
        data.badge === 'user' || data.badge === 'staff' || data.badge === 'owner'
          ? data.badge
          : null,
      badgeVerified: Boolean(data.badgeVerified),
      badgeGrantedBy: data.badgeGrantedBy,
    };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, fullPath);
    }
    return null;
  }
}

export async function syncPlayerBadgeToFirestore(
  playerUid: string,
  badge: ProfileBadge | null
): Promise<boolean> {
  if (!auth.currentUser || !playerUid) return false;
  const fullPath = `players/${playerUid}`;
  try {
    if (badge === null) {
      await updateDoc(doc(db, 'players', playerUid), {
        badge: deleteField(),
        badgeVerified: false,
        badgeVerifiedAt: deleteField(),
        badgeGrantedBy: deleteField(),
        verificationStatus: 'pending',
        updatedAt: serverTimestamp(),
      });
      return true;
    }
    await setDoc(
      doc(db, 'players', playerUid),
      {
        badge,
        badgeVerified: true,
        badgeVerifiedAt: serverTimestamp(),
        badgeGrantedBy: auth.currentUser.email || '',
        verificationStatus: 'verified',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.UPDATE, fullPath);
    }
    return false;
  }
}

export async function removeAdminRoleFromFirestoreByEmail(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!auth.currentUser || !normalized) return false;
  try {
    const snap = await getDocs(
      query(collection(db, 'admins'), where('email', '==', normalized), limit(5))
    );
    if (snap.empty) return true;
    await Promise.all(
      snap.docs
        .filter((d) => d.id !== auth.currentUser?.uid)
        .map((d) => deleteDoc(doc(db, 'admins', d.id)))
    );
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.DELETE, 'admins');
    }
    return false;
  }
}

export async function fetchCompletedTournamentsFromFirestore(): Promise<HallOfFameEntry[]> {
  const tournamentsPath = 'tournaments';
  const resultsPath = 'leaderboardResults';
  try {
    const [tourSnap, resSnap] = await Promise.all([
      getDocs(
        query(collection(db, tournamentsPath), where('published', '==', true), limit(50))
      ),
      getDocs(
        query(collection(db, resultsPath), where('published', '==', true), limit(50))
      ),
    ]);

    const screenshotByTournament = new Map<string, string>();
    resSnap.forEach((docSnap) => {
      const data = docSnap.data() as { tournamentId?: string; screenshotUrl?: string };
      if (data.tournamentId && data.screenshotUrl) {
        screenshotByTournament.set(data.tournamentId, data.screenshotUrl);
      }
    });

    const entries: HallOfFameEntry[] = [];
    tourSnap.forEach((docSnap) => {
      const data = docSnap.data() as {
        id?: string;
        title?: string;
        format?: string;
        status?: string;
        mapOrFormat?: string;
        scheduleLabel?: string;
        prizePool?: string;
        bannerUrl?: string;
        registeredSlots?: number;
        winnerSquad?: string;
        updatedAt?: { toDate?: () => Date } | string;
      };
      if (data.status !== 'completed' || !data.winnerSquad) return;

      const tId = data.id || docSnap.id;
      const completedAt =
        typeof data.updatedAt === 'string'
          ? data.updatedAt
          : data.updatedAt && typeof data.updatedAt.toDate === 'function'
          ? data.updatedAt.toDate().toISOString()
          : new Date().toISOString();

      entries.push({
        id: `hof-${tId}`,
        tournamentId: tId,
        tournamentTitle: data.title || 'Completed Tournament',
        gameLabel: `FREE FIRE MAX · ${(data.format || 'Squad').toUpperCase()}`,
        format: data.format || 'Squad',
        mapOrFormat: data.mapOrFormat || 'Bermuda',
        completedAt,
        scheduleLabel: data.scheduleLabel || 'Completed',
        sponsorReward: data.prizePool || 'Sponsored Trophy',
        bannerUrl: data.bannerUrl || '/src/assets/images/game_freefire_max_1796130387529.jpg',
        resultScreenshotUrl: screenshotByTournament.get(tId),
        championSquad: data.winnerSquad,
        totalPts: 0,
        kills: 0,
        placementPts: 0,
        participantsCount: Number(data.registeredSlots || 0),
        standings: [],
      });
    });

    return entries;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.LIST, tournamentsPath);
    }
    return [];
  }
}

export async function syncMatchWinnerToFirestore(params: {
  tournament: {
    id: string;
    title: string;
    format: 'Solo' | 'Duo' | 'Squad' | '5v5';
    status: 'draft' | 'upcoming' | 'live' | 'completed' | 'cancelled';
    published: boolean;
    entryFeeInr: number;
    maxSlots: number;
    registeredSlots: number;
    mapOrFormat?: string;
    scheduleLabel?: string;
    sponsorReward?: string;
    bannerUrl?: string;
    winnerSquad?: string;
  };
  match: {
    id: string;
    roundName: string;
    groupName: string;
    status: 'upcoming' | 'live' | 'completed' | 'cancelled';
    roomId?: string;
    passcode?: string;
    verifiedParticipantsOnly: boolean;
    winnerName?: string;
    winnerFormat?: 'Solo' | 'Duo' | 'Squad' | '5v5';
    runnerUpName?: string;
    winnerScoreline?: string;
  };
}): Promise<boolean> {
  if (!auth.currentUser) return false;
  const uid = auth.currentUser.uid;
  const tourPath = `tournaments/${params.tournament.id}`;
  const matchPath = `tournaments/${params.tournament.id}/matches/${params.match.id}`;
  try {
    const tourRef = doc(db, 'tournaments', params.tournament.id);
    const tourSnap = await getDocFromServer(tourRef);
    const baseTour = {
      id: params.tournament.id,
      title: params.tournament.title.slice(0, 120),
      gameId: 'free-fire-max',
      format: params.tournament.format,
      status: params.tournament.status,
      published: params.tournament.published,
      entryFeeInr: Math.max(0, Math.round(params.tournament.entryFeeInr)),
      maxSlots: Math.max(2, Math.round(params.tournament.maxSlots)),
      registeredSlots: Math.max(0, Math.round(params.tournament.registeredSlots)),
      ...(params.tournament.mapOrFormat
        ? { mapOrFormat: params.tournament.mapOrFormat.slice(0, 120) }
        : {}),
      ...(params.tournament.scheduleLabel
        ? { scheduleLabel: params.tournament.scheduleLabel.slice(0, 80) }
        : {}),
      ...(params.tournament.sponsorReward
        ? { prizePool: params.tournament.sponsorReward.slice(0, 120) }
        : {}),
      ...(params.tournament.bannerUrl
        ? { bannerUrl: params.tournament.bannerUrl.slice(0, 500) }
        : {}),
      ...(params.tournament.winnerSquad
        ? { winnerSquad: params.tournament.winnerSquad.slice(0, 80) }
        : {}),
      updatedAt: serverTimestamp(),
    };
    if (!tourSnap.exists()) {
      await setDoc(tourRef, {
        ...baseTour,
        createdByUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(tourRef, baseTour, { merge: true });
    }

    const matchRef = doc(db, 'tournaments', params.tournament.id, 'matches', params.match.id);
    await setDoc(matchRef, {
      id: params.match.id,
      tournamentId: params.tournament.id,
      roundName: params.match.roundName.slice(0, 80),
      groupName: params.match.groupName.slice(0, 40),
      status: params.match.status,
      ...(params.match.roomId ? { roomId: params.match.roomId.slice(0, 40) } : {}),
      ...(params.match.passcode ? { passcode: params.match.passcode.slice(0, 40) } : {}),
      verifiedParticipantsOnly: params.match.verifiedParticipantsOnly,
      ...(params.match.winnerName
        ? { winnerName: params.match.winnerName.slice(0, 80) }
        : {}),
      ...(params.match.winnerFormat ? { winnerFormat: params.match.winnerFormat } : {}),
      ...(params.match.runnerUpName
        ? { runnerUpName: params.match.runnerUpName.slice(0, 80) }
        : {}),
      ...(params.match.winnerScoreline
        ? { winnerScoreline: params.match.winnerScoreline.slice(0, 60) }
        : {}),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, `${tourPath} / ${matchPath}`);
    }
    return false;
  }
}

export async function ensureSandboxWalletInFirestore(user: User): Promise<boolean> {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return false;
  const fullPath = `sandboxWallets/${user.uid}`;
  try {
    const walletRef = doc(db, 'sandboxWallets', user.uid);
    const snap = await getDocFromServer(walletRef);
    if (!snap.exists()) {
      await setDoc(walletRef, {
        uid: user.uid,
        email: user.email || '',
        displayName: (user.displayName || 'ArenaX Player').slice(0, 80),
        demoBalance: 0,
        demoRewardsBalance: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, fullPath);
    }
    return false;
  }
}

export async function submitSandboxRequestToFirestore(
  req: SandboxTransactionRequest
): Promise<boolean> {
  if (!auth.currentUser || auth.currentUser.uid !== req.userUid) return false;
  const fullPath = `sandboxRequests/${req.id}`;
  try {
    await setDoc(doc(db, 'sandboxRequests', req.id), {
      id: req.id,
      txId: req.txId,
      kind: req.kind,
      userUid: req.userUid,
      ...(req.userEmail ? { userEmail: req.userEmail.slice(0, 180) } : {}),
      ...(req.userName ? { userName: req.userName.slice(0, 80) } : {}),
      amount: Math.round(req.amount),
      reference: req.reference.slice(0, 60),
      ...(req.screenshotUrl ? { screenshotUrl: req.screenshotUrl.slice(0, 750000) } : {}),
      ...(req.screenshotLabel ? { screenshotLabel: req.screenshotLabel.slice(0, 120) } : {}),
      ...(req.note ? { note: req.note.slice(0, 240) } : {}),
      status: 'pending',
      adminVerificationStatus: 'awaiting_review',
      ...(req.adminRemark ? { adminRemark: req.adminRemark.slice(0, 300) } : {}),
      balanceBefore: Math.max(0, Math.round(req.balanceBefore)),
      isSimulated: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.CREATE, fullPath);
    }
    return false;
  }
}

export async function cancelSandboxRequestInFirestore(
  requestId: string,
  remark = 'Cancelled by player before review.'
): Promise<boolean> {
  if (!auth.currentUser || !requestId) return false;
  const fullPath = `sandboxRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'sandboxRequests', requestId), {
      status: 'cancelled',
      adminVerificationStatus: 'cancelled_by_user',
      adminRemark: remark.slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.UPDATE, fullPath);
    }
    return false;
  }
}

export async function decideSandboxRequestInFirestore(params: {
  updatedRequest: SandboxTransactionRequest;
  nextDemoBalance: number;
  nextDemoRewardsBalance: number;
}): Promise<boolean> {
  if (!auth.currentUser) return false;
  const { updatedRequest, nextDemoBalance, nextDemoRewardsBalance } = params;
  const fullPath = `sandboxRequests/${updatedRequest.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'sandboxRequests', updatedRequest.id);
      const walletRef = doc(db, 'sandboxWallets', updatedRequest.userUid);
      const reqSnap = await tx.get(reqRef);
      const walletSnap = await tx.get(walletRef);

      if (reqSnap.exists()) {
        tx.update(reqRef, {
          status: updatedRequest.status,
          adminVerificationStatus: updatedRequest.adminVerificationStatus,
          adminRemark: (updatedRequest.adminRemark || '').slice(0, 300),
          reviewedBy: (updatedRequest.reviewedBy || auth.currentUser?.email || '').slice(0, 180),
          reviewedAt: updatedRequest.reviewedAt || new Date().toISOString(),
          balanceBefore: Math.max(0, Math.round(updatedRequest.balanceBefore)),
          balanceAfter: Math.max(
            0,
            Math.round(updatedRequest.balanceAfter ?? updatedRequest.balanceBefore)
          ),
          updatedAt: serverTimestamp(),
        });
      }

      if (updatedRequest.status === 'approved') {
        if (!walletSnap.exists()) {
          tx.set(walletRef, {
            uid: updatedRequest.userUid,
            email: updatedRequest.userEmail || '',
            displayName: (updatedRequest.userName || 'ArenaX Player').slice(0, 80),
            demoBalance: Math.max(0, Math.round(nextDemoBalance)),
            demoRewardsBalance: Math.max(0, Math.round(nextDemoRewardsBalance)),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(walletRef, {
            demoBalance: Math.max(0, Math.round(nextDemoBalance)),
            demoRewardsBalance: Math.max(0, Math.round(nextDemoRewardsBalance)),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, fullPath);
    }
    return false;
  }
}

export async function syncSandboxSettingsToFirestore(
  settings: SandboxPaymentSettings
): Promise<boolean> {
  if (!auth.currentUser) return false;
  const fullPath = 'sandboxConfig/public';
  try {
    await setDoc(doc(db, 'sandboxConfig', 'public'), {
      sandboxMode: true,
      realMoneyDisabled: true,
      paidTournamentsDisabled: true,
      cashWithdrawalsDisabled: true,
      paymentGatewayDisabled: true,
      depositsEnabled: Boolean(settings.depositsEnabled),
      withdrawalsEnabled: Boolean(settings.withdrawalsEnabled),
      minDepositCredits: Math.max(1, Math.round(settings.minDepositCredits)),
      maxDepositCredits: Math.max(1, Math.round(settings.maxDepositCredits)),
      minWithdrawalCredits: Math.max(1, Math.round(settings.minWithdrawalCredits)),
      maxWithdrawalCredits: Math.max(1, Math.round(settings.maxWithdrawalCredits)),
      depositRewardBonusPercent: Math.min(
        50,
        Math.max(0, Math.round(settings.depositRewardBonusPercent))
      ),
      preventDuplicatePendingWithdrawals: Boolean(settings.preventDuplicatePendingWithdrawals),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, fullPath);
    }
    return false;
  }
}

export async function fetchPlayerSandboxStateFromFirestore(userUid: string): Promise<{
  demoBalance: number;
  demoRewardsBalance: number;
  requestCount: number;
} | null> {
  if (!auth.currentUser || auth.currentUser.uid !== userUid) return null;
  const fullPath = `sandboxWallets/${userUid}`;
  try {
    const [walletSnap, reqSnap] = await Promise.all([
      getDocFromServer(doc(db, 'sandboxWallets', userUid)),
      getDocs(
        query(collection(db, 'sandboxRequests'), where('userUid', '==', userUid), limit(50))
      ),
    ]);
    const wData = walletSnap.exists()
      ? (walletSnap.data() as { demoBalance?: number; demoRewardsBalance?: number })
      : null;
    return {
      demoBalance: Number(wData?.demoBalance || 0),
      demoRewardsBalance: Number(wData?.demoRewardsBalance || 0),
      requestCount: reqSnap.size,
    };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, fullPath);
    }
    return null;
  }
}

export async function resetTournamentsInFirestore(): Promise<{
  synced: boolean;
  deletedTournaments: number;
  deletedMatches: number;
  deletedResults: number;
}> {
  if (!auth.currentUser) {
    return { synced: false, deletedTournaments: 0, deletedMatches: 0, deletedResults: 0 };
  }
  let deletedTournaments = 0;
  let deletedMatches = 0;
  let deletedResults = 0;

  try {
    const tSnap = await getDocs(query(collection(db, 'tournaments'), limit(100)));
    for (const tDoc of tSnap.docs) {
      const mSnap = await getDocs(
        query(collection(db, 'tournaments', tDoc.id, 'matches'), limit(100))
      );
      for (const mDoc of mSnap.docs) {
        await deleteDoc(doc(db, 'tournaments', tDoc.id, 'matches', mDoc.id));
        deletedMatches += 1;
      }
      await deleteDoc(doc(db, 'tournaments', tDoc.id));
      deletedTournaments += 1;
    }

    const rSnap = await getDocs(query(collection(db, 'leaderboardResults'), limit(100)));
    for (const rDoc of rSnap.docs) {
      await deleteDoc(doc(db, 'leaderboardResults', rDoc.id));
      deletedResults += 1;
    }

    return { synced: true, deletedTournaments, deletedMatches, deletedResults };
  } catch (err) {
    console.warn('Firestore tournament reset skipped or partial:', err);
    return { synced: false, deletedTournaments, deletedMatches, deletedResults };
  }
}

