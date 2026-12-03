/**
 * Security Rules Verification Matrix for /profiles/{userId}
 * Covers all 12 "Dirty Dozen" payloads from security_spec.md.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  authUid: string | null;
  emailVerified: boolean;
  targetPath: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read',
    operation: 'get',
    authUid: null,
    emailVerified: false,
    targetPath: '/profiles/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user profile read',
    operation: 'get',
    authUid: 'userB',
    emailVerified: true,
    targetPath: '/profiles/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Collection list scraping',
    operation: 'list',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'UID spoofing on create',
    operation: 'create',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles/userA',
    payload: { uid: 'userB', displayName: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified email write',
    operation: 'create',
    authUid: 'userA',
    emailVerified: false,
    targetPath: '/profiles/userA',
    payload: { uid: 'userA', displayName: 'Driver' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow root field injection',
    operation: 'update',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles/userA',
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow nested map field injection',
    operation: 'update',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles/userA',
    payload: { themeSettings: { injectedField: 'x' } },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable createdAt mutation',
    operation: 'update',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles/userA',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client-forged updatedAt timestamp',
    operation: 'update',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles/userA',
    payload: { updatedAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Path variable ID poisoning',
    operation: 'get',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles/invalid$id..',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized homeWidgets array',
    operation: 'update',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles/userA',
    payload: {
      launcherLayout: {
        homeWidgets: Array.from({ length: 50 }, (_, i) => `w${i}`),
      },
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Out-of-range volume numeric poisoning',
    operation: 'update',
    authUid: 'userA',
    emailVerified: true,
    targetPath: '/profiles/userA',
    payload: {
      audioSettings: {
        volume: 9999,
      },
    },
    expected: 'PERMISSION_DENIED',
  },
];
