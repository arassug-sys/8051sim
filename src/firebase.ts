import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// Blueprint-synchronized validation constants
export const PROGRAM_CONSTRAINTS = {
  ID_REGEX: /^[a-zA-Z0-9_\-]+$/,
  FILENAME_REGEX: /^[a-zA-Z0-9_.\-]+$/,
  MAX_ID_LEN: 64,
  MAX_FILENAME_LEN: 64,
  MAX_SOURCE_LEN: 32000,
  MAX_LAB_ID_LEN: 32,
  MAX_DISPLAY_NAME_LEN: 100,
} as const;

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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function sanitizeProgramId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, PROGRAM_CONSTRAINTS.MAX_ID_LEN);
  return cleaned || `prog_${Date.now()}`;
}

export function sanitizeFilename(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_.\-]/g, '_').slice(0, PROGRAM_CONSTRAINTS.MAX_FILENAME_LEN);
  return cleaned || 'untitled.asm';
}

export function sanitizeLabId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, PROGRAM_CONSTRAINTS.MAX_LAB_ID_LEN);
  return cleaned || 'custom';
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(cred.user);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || '8051 Developer')
    .trim()
    .slice(0, PROGRAM_CONSTRAINTS.MAX_DISPLAY_NAME_LEN) || '8051 Developer';

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.displayName !== displayName) {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CloudSavedProgram {
  id: string;
  ownerId: string;
  filename: string;
  source: string;
  labId: string;
  updatedAt: string;
}

function formatFirestoreTimestamp(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function subscribeUserPrograms(
  uid: string,
  onData: (programs: CloudSavedProgram[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colPath = `users/${uid}/programs`;
  const q = query(
    collection(db, 'users', uid, 'programs'),
    where('ownerId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CloudSavedProgram[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          ownerId: String(data.ownerId ?? uid),
          filename: String(data.filename ?? 'untitled.asm'),
          source: String(data.source ?? ''),
          labId: String(data.labId ?? 'custom'),
          updatedAt: formatFirestoreTimestamp(data.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function saveProgramToFirestore(
  uid: string,
  params: {
    programId?: string;
    filename: string;
    source: string;
    labId: string;
  }
): Promise<string> {
  const safeFilename = sanitizeFilename(params.filename);
  const safeId = sanitizeProgramId(params.programId || `prog_${safeFilename.replace(/\./g, '_')}`);
  const safeSource = (params.source || '; Empty').slice(0, PROGRAM_CONSTRAINTS.MAX_SOURCE_LEN);
  const safeLabId = sanitizeLabId(params.labId);
  const docPath = `users/${uid}/programs/${safeId}`;
  const docRef = doc(db, 'users', uid, 'programs', safeId);

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        filename: safeFilename,
        source: safeSource,
        labId: safeLabId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        id: safeId,
        ownerId: uid,
        filename: safeFilename,
        source: safeSource,
        labId: safeLabId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteProgramFromFirestore(uid: string, programId: string): Promise<void> {
  const safeId = sanitizeProgramId(programId);
  const docPath = `users/${uid}/programs/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'programs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
