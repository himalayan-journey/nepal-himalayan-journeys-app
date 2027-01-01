import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCDCWYD7hsYVEgr-TjB9-wG7W6FKzCUfIQ',
  authDomain: 'nepal-himalayan-journeys.firebaseapp.com',
  projectId: 'nepal-himalayan-journeys',
  storageBucket: 'nepal-himalayan-journeys.firebasestorage.app',
  messagingSenderId: '211233337401',
  appId: '1:211233337401:web:d69dac37192ea7c601dde8',
  measurementId: 'G-K45ZGYL788',
  firestoreDatabaseId: '(default)',
} as const;

function resolveValidValue(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === 'undefined' ||
    trimmed === 'null' ||
    trimmed.startsWith('[') ||
    trimmed.includes('MY_')
  ) {
    return fallback;
  }
  return trimmed;
}

function resolveValidApiKey(raw: unknown, fallback: string): string {
  const candidate = resolveValidValue(raw, fallback);
  return candidate.startsWith('AIza') ? candidate : fallback;
}

const resolvedFirebaseConfig = {
  apiKey: resolveValidApiKey(
    import.meta.env.VITE_FIREBASE_API_KEY ?? firebaseAppletConfig.apiKey,
    DEFAULT_FIREBASE_CONFIG.apiKey,
  ),
  authDomain: resolveValidValue(
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? firebaseAppletConfig.authDomain,
    DEFAULT_FIREBASE_CONFIG.authDomain,
  ),
  projectId: resolveValidValue(
    import.meta.env.VITE_FIREBASE_PROJECT_ID ?? firebaseAppletConfig.projectId,
    DEFAULT_FIREBASE_CONFIG.projectId,
  ),
  storageBucket: resolveValidValue(
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? firebaseAppletConfig.storageBucket,
    DEFAULT_FIREBASE_CONFIG.storageBucket,
  ),
  messagingSenderId: resolveValidValue(
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? firebaseAppletConfig.messagingSenderId,
    DEFAULT_FIREBASE_CONFIG.messagingSenderId,
  ),
  appId: resolveValidValue(
    import.meta.env.VITE_FIREBASE_APP_ID ?? firebaseAppletConfig.appId,
    DEFAULT_FIREBASE_CONFIG.appId,
  ),
  measurementId: resolveValidValue(
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ?? firebaseAppletConfig.measurementId,
    DEFAULT_FIREBASE_CONFIG.measurementId,
  ),
};

const rawDatabaseId = resolveValidValue(
  import.meta.env.VITE_FIREBASE_DATABASE_ID ?? firebaseAppletConfig.firestoreDatabaseId,
  DEFAULT_FIREBASE_CONFIG.firestoreDatabaseId,
);
const customDatabaseId = rawDatabaseId !== '(default)' ? rawDatabaseId : undefined;

const app = getApps().length > 0 ? getApp() : initializeApp(resolvedFirebaseConfig);
console.log('[Firebase Init]', {
  projectId: app.options.projectId,
  apiKeyPrefix: app.options.apiKey?.slice(0, 10),
  apiKeyLength: app.options.apiKey?.length,
  authDomain: app.options.authDomain,
});

function createFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      { experimentalAutoDetectLongPolling: true },
      customDatabaseId,
    );
  } catch {
    return customDatabaseId ? getFirestore(app, customDatabaseId) : getFirestore(app);
  }
}

export const db = createFirestoreClient();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const firebaseProjectId = resolvedFirebaseConfig.projectId;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'ttfinance.app@gmail.com';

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
  path: string | null,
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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
