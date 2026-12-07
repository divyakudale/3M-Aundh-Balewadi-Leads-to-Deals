import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { ensureDefaultSettings } from '../lib/defaults';
import { canManageUsersAndSettings } from '../lib/permissions';
import type { AppLanguage, UserProfile } from '../types/crm';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setLanguage: (lang: AppLanguage) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        const isBootstrapAdmin =
          Boolean(user.email) &&
          user.email!.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
          user.emailVerified;

        if (snap.exists()) {
          const data = snap.data() as Omit<UserProfile, 'uid'>;
          if (!data.active || (isBootstrapAdmin && data.role !== 'admin')) {
            if (isBootstrapAdmin) {
              await updateDoc(userRef, { active: true, role: 'admin' });
              await setDoc(doc(db, 'team', user.uid), {
                name: data.name || user.displayName || 'Studio Admin',
                role: 'admin',
                active: true,
              });
              setProfile({ uid: user.uid, ...data, active: true, role: 'admin' });
              void ensureDefaultSettings();
            } else {
              await signOut(auth);
              setProfile(null);
              setAuthError(
                user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
                  ? 'Admin account is deactivated. Click "Continue with Google" to reactivate and sign in.'
                  : 'Your account is currently deactivated. Contact the studio Admin or Owner.'
              );
              setAuthReady(true);
              return;
            }
          } else {
            setProfile({ uid: user.uid, ...data });
            if (canManageUsersAndSettings(data.role)) {
              void ensureDefaultSettings();
            }
          }
        } else if (isBootstrapAdmin && user.email) {
          const newProfile: Omit<UserProfile, 'uid'> = {
            name: user.displayName || 'Studio Admin',
            email: user.email.toLowerCase(),
            role: 'admin',
            active: true,
            language: 'en',
            createdAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          await setDoc(doc(db, 'team', user.uid), {
            name: newProfile.name,
            role: 'admin',
            active: true,
          });
          await ensureDefaultSettings();
          setProfile({ uid: user.uid, ...newProfile });
        } else if (user.email && user.emailVerified) {
          const inviteEmail = user.email.toLowerCase();
          const inviteSnap = await getDoc(doc(db, 'staffInvites', inviteEmail));
          if (inviteSnap.exists() && inviteSnap.data().active === true) {
            const inv = inviteSnap.data();
            const invPhone = typeof inv.phone === 'string' ? inv.phone : '';
            const claimedProfile: Omit<UserProfile, 'uid'> = {
              name: String(inv.name || user.displayName || inviteEmail.split('@')[0]),
              email: inviteEmail,
              ...(invPhone ? { phone: invPhone } : {}),
              role: inv.role,
              active: true,
              language: 'en',
              createdAt: serverTimestamp(),
            };
            await setDoc(userRef, claimedProfile);
            await setDoc(doc(db, 'team', user.uid), {
              name: claimedProfile.name,
              ...(invPhone ? { phone: invPhone } : {}),
              role: claimedProfile.role,
              active: true,
            });
            setProfile({ uid: user.uid, ...claimedProfile });
          } else {
            await signOut(auth);
            setProfile(null);
            setAuthError(
              `No active invite or account found for ${inviteEmail}. Ask the Studio Admin or Owner to invite this email under Settings → Team.`
            );
          }
        } else {
          await signOut(auth);
          setProfile(null);
          setAuthError(
            'No active staff profile found for this account. Accounts must be invited or created by the Studio Admin or Owner.'
          );
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        } catch (wrapped) {
          setAuthError(wrapped instanceof Error ? wrapped.message : 'Authentication check failed');
        }
      } finally {
        setAuthReady(true);
      }
    });

    return unsub;
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
  };

  const setLanguage = async (lang: AppLanguage) => {
    if (!profile) return;
    try {
      await updateDoc(doc(db, 'users', profile.uid), { language: lang });
      setProfile({ ...profile, language: lang });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        authError,
        signInWithGoogle,
        signInWithEmail,
        logout,
        setLanguage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
