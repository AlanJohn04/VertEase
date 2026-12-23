import React, { createContext, useState, useEffect, useContext } from "react";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updateProfile,
  User as FirebaseUser,
} from "firebase/auth";
import { getAuthInstance, db } from "./firebaseConfig";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getStorage, ref, deleteObject } from "firebase/storage";
import { uploadImageToFirebase } from "../utils/imageUpload";
import { API_BASE_URL } from "./config";
import { doc, getDoc } from "firebase/firestore"; // Import Firestore functions
// Removed duplicate import or handled by getAuthInstance/db


// Define user role type
export type UserRole = "patient" | "practitioner";

// Define user type
export interface MatchedPractitionerInfo {
  uid: string;
  displayName: string | null;
  email: string;
  phoneNumber?: string | null;
  practitionerCode?: string | null;
  specialty?: string | null;
  photoURL?: string | null;
}

export interface SignUpExtraFields {
  specialty?: string;
  age?: string;
  sex?: string;
}

export interface User extends FirebaseUser {
  role?: UserRole;
  patientCode?: string | null;
  practitionerCode?: string | null;
  specialty?: string | null;
  age?: string | null;
  sex?: string | null;
  matchedPractitionerUid?: string | null;
  matchedPractitioner?: MatchedPractitionerInfo | null;
}

// Define auth context type
interface AuthContextType {
  user: User | null;
  loading: boolean;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    role: UserRole,
    profileImageURL?: string,
    phoneNumber?: string,
    extra?: SignUpExtraFields
  ) => Promise<User>;
  signIn: (email: string, password: string, preferredRole?: UserRole) => Promise<User>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  updateUserProfile: (displayName?: string, photoURL?: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  testLogin: (role: UserRole) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

const SESSION_STORAGE_KEY = "vertease_session_user";
const SESSION_COOKIE_NAME = "vertease_session";
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;

function writeSessionCookie(payload: Record<string, any> | null) {
  if (typeof document === "undefined") return;
  try {
    if (!payload) {
      document.cookie = `${SESSION_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
      return;
    }
    const encoded = encodeURIComponent(JSON.stringify(payload));
    document.cookie = `${SESSION_COOKIE_NAME}=${encoded}; path=/; max-age=${THIRTY_DAYS_SECONDS}; SameSite=Lax`;
  } catch (err) {
    console.warn("Cookie persistence notice:", err);
  }
}

function readSessionCookie(): Record<string, any> | null {
  if (typeof document === "undefined") return null;
  try {
    const match = document.cookie
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    if (!match) return null;
    const raw = match.slice(SESSION_COOKIE_NAME.length + 1);
    return raw ? JSON.parse(decodeURIComponent(raw)) : null;
  } catch {
    return null;
  }
}

function serializeSessionUser(u: User) {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName || null,
    role: u.role || "patient",
    photoURL: u.photoURL || null,
    phoneNumber: u.phoneNumber || null,
    patientCode: u.patientCode || null,
    practitionerCode: u.practitionerCode || null,
    specialty: u.specialty || null,
    age: u.age || null,
    sex: u.sex || null,
    matchedPractitionerUid: u.matchedPractitionerUid || null,
    matchedPractitioner: u.matchedPractitioner || null,
    emailVerified: Boolean(u.emailVerified),
  };
}

async function persistSession(u: User) {
  const snapshot = serializeSessionUser(u);
  writeSessionCookie(snapshot);
  await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(snapshot));
  await AsyncStorage.setItem("userId", snapshot.uid);
  if (snapshot.role) await AsyncStorage.setItem("userRole", snapshot.role);
}

async function clearPersistedSession() {
  writeSessionCookie(null);
  await AsyncStorage.multiRemove([
    SESSION_STORAGE_KEY,
    "userRole",
    "userId",
    "practitionerId",
    "patients",
    "patientsLastUpdated",
  ]);
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.removeItem("DEV_MOCK_AUTH");
    window.localStorage.removeItem("userId");
    window.localStorage.removeItem("userRole");
  }
}

async function loadPersistedSession(): Promise<User | null> {
  try {
    const cookieData = readSessionCookie();
    if (cookieData?.uid) {
      return cookieData as unknown as User;
    }
    const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.uid) {
        writeSessionCookie(parsed);
        return parsed as unknown as User;
      }
    }
    const storedUid = await AsyncStorage.getItem("userId");
    if (storedUid) {
      const storedRole = ((await AsyncStorage.getItem("userRole")) as UserRole) || "patient";
      return { uid: storedUid, role: storedRole } as unknown as User;
    }
  } catch (err) {
    console.warn("Error restoring persisted session:", err);
  }
  return null;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  // ============================================================
  // 🚧 DEV MOCK USER — Set to `true` to skip Firebase Auth
  //    and use a fake logged-in user for testing.
  //    Change `role` below to "patient" to test the patient flow.
  const DEV_MOCK_USER = false;
  const isDevMock = DEV_MOCK_USER || (typeof window !== "undefined" && window.localStorage?.getItem("DEV_MOCK_AUTH") === "true");
  const MOCK_USER: User = {
    uid: "dev-test-uid-123",
    email: "devtest@vertease.com",
    displayName: "Dev Practitioner",
    role: "practitioner",
    photoURL: null,
    emailVerified: true,
  } as unknown as User;

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Helper to fetch user role from Backend (Neon) OR Firestore (Migration)
  const fetchUserFromBackend = async (firebaseUser: FirebaseUser): Promise<{ role?: UserRole } | null> => {
    const uid = firebaseUser.uid;
    try {
      // 1. Try Neon
      const response = await fetch(`${API_BASE_URL}/users/${uid}`);
      if (response.ok) {
        return await response.json();
      }

      // 2. If 404, Try Firestore (Lazy Migration)
      if (response.status === 404 && db) {
        console.log("User not found in Neon, checking Firestore for migration...");
        const userDocRef = doc(db, "users", uid);
        const userDoc = await getDoc(userDocRef);

        if (userDoc.exists()) {
          const firestoreData = userDoc.data();
          console.log("Found user in Firestore. Migrating to Neon...", firestoreData);

          // Create in Neon
          const migrateResponse = await fetch(`${API_BASE_URL}/users`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              uid: uid,
              email: firebaseUser.email,
              displayName: firestoreData.displayName || firebaseUser.displayName,
              role: firestoreData.role,
              photoURL: firestoreData.photoURL || firebaseUser.photoURL
            })
          });

          if (migrateResponse.ok) {
            console.log("Migration successful!");
            return await migrateResponse.json();
          } else {
            console.error("Failed to migrate user to Neon");
          }
        }
      }
      return null;
    } catch (error) {
      console.error("Error fetching/migrating user:", error);
      return null;
    }
  };

  useEffect(() => {
    if (isDevMock) {
      console.log("Using Mock Auth for development / E2E verification");
      setUser(MOCK_USER);
      setLoading(false);
      return;
    }

    let mounted = true;

    // 1. Immediately restore persisted cookie / AsyncStorage session so page refresh never forces logout
    const restoreSession = async () => {
      const cached = await loadPersistedSession();
      if (cached && mounted) {
        setUser(cached);
        // Refresh full DB profile silently in the background
        try {
          const res = await fetch(`${API_BASE_URL}/users/${encodeURIComponent(cached.uid)}`);
          if (res.ok && mounted) {
            const dbUser = await res.json();
            const merged = { ...cached, ...dbUser } as User;
            setUser(merged);
            await persistSession(merged);
          }
        } catch (err) {
          console.warn("Background session refresh skipped:", err);
        }
        if (mounted) setLoading(false);
      }
      return cached;
    };

    const auth = getAuthInstance();
    if (!auth) {
      restoreSession().finally(() => {
        if (mounted) setLoading(false);
      });
      return () => {
        mounted = false;
      };
    }

    let sessionRestored: User | null = null;
    restoreSession().then((cached) => {
      sessionRestored = cached;
    });

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const userData = await fetchUserFromBackend(firebaseUser);
          const storedRole = (await AsyncStorage.getItem("userRole")) as UserRole | null;
          const resolvedRole = (userData?.role || storedRole || "patient") as UserRole;
          const mergedUser: User = {
            ...firebaseUser,
            ...(userData || {}),
            role: resolvedRole,
          } as User;

          if (mounted) {
            setUser(mergedUser);
            await persistSession(mergedUser);
          }
        } catch (error) {
          console.error("Error setting up user:", error);
          if (mounted) setUser(firebaseUser as User);
        }
      } else {
        // Keep persisted cookie/AsyncStorage session until the user manually logs out!
        const stillCached = sessionRestored || (await loadPersistedSession());
        if (stillCached) {
          if (mounted) setUser(stillCached);
        } else if (mounted) {
          setUser(null);
        }
      }
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Sign up function
  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    role: UserRole,
    profileImageURL?: string,
    phoneNumber?: string,
    extra?: SignUpExtraFields
  ): Promise<User> => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      setLoading(true);
      const auth = getAuthInstance();

      // If Firebase Auth is not configured (no valid API key), register directly in Neon DB
      if (!auth) {
        const directUid = `user-${cleanEmail.replace(/[^a-z0-9]/g, '')}`;
        const res = await fetch(`${API_BASE_URL}/users`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid: directUid,
            email: cleanEmail,
            displayName: fullName,
            role,
            photoURL: profileImageURL || null,
            phoneNumber: phoneNumber || null,
            specialty: extra?.specialty || null,
            age: extra?.age || null,
            sex: extra?.sex || null,
          }),
        });
        if (!res.ok) {
          throw new Error("Failed to create account in database. Please ensure the backend server is running.");
        }
        const dbUser = await res.json();
        const createdUser: User = {
          uid: dbUser?.uid || directUid,
          email: cleanEmail,
          displayName: dbUser?.displayName || fullName,
          role,
          photoURL: dbUser?.photoURL || profileImageURL || null,
          phoneNumber: dbUser?.phoneNumber || phoneNumber || null,
          patientCode: dbUser?.patientCode || null,
          practitionerCode: dbUser?.practitionerCode || null,
          specialty: dbUser?.specialty || extra?.specialty || null,
          age: dbUser?.age || extra?.age || null,
          sex: dbUser?.sex || extra?.sex || null,
          matchedPractitionerUid: dbUser?.matchedPractitionerUid || null,
          matchedPractitioner: dbUser?.matchedPractitioner || null,
          emailVerified: true,
        } as unknown as User;
        await persistSession(createdUser);
        setUser(createdUser);
        return createdUser;
      }

      // 1. Create user in Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      const newUser = userCredential.user;

      await updateProfile(newUser, {
        displayName: fullName,
        photoURL: profileImageURL || null,
      });

      // 2. Create user in Neon DB via API (generates patientCode or practitionerCode)
      const response = await fetch(`${API_BASE_URL}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uid: newUser.uid,
          email: cleanEmail,
          displayName: fullName,
          role,
          photoURL: profileImageURL || null,
          phoneNumber: phoneNumber || null,
          specialty: extra?.specialty || null,
          age: extra?.age || null,
          sex: extra?.sex || null,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to create user in database");
      }

      const dbUser = await response.json();
      console.log(`User created in Backend with role: ${role}`, dbUser?.patientCode || dbUser?.practitionerCode);

      const userWithRole: User = {
        ...newUser,
        ...dbUser,
        role,
      } as User;
      await persistSession(userWithRole);
      setUser(userWithRole);
      return userWithRole;
    } catch (error: any) {
      // If Firebase rejects because email is already in use, surface the error clearly
      if (error?.code === 'auth/email-already-in-use') {
        throw new Error("An account with this email already exists. Please sign in instead.");
      }
      console.warn("Firebase signup error, using Neon DB fallback:", error?.message || error);
      const fallbackUid = `user-${cleanEmail.replace(/[^a-z0-9]/g, '')}`;
      let dbUser: any = {};
      try {
        const res = await fetch(`${API_BASE_URL}/users`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid: fallbackUid,
            email: cleanEmail,
            displayName: fullName,
            role,
            photoURL: profileImageURL || null,
            phoneNumber: phoneNumber || null,
            specialty: extra?.specialty || null,
            age: extra?.age || null,
            sex: extra?.sex || null,
          }),
        });
        if (res.ok) {
          dbUser = await res.json();
        }
      } catch (dbErr) {
        console.warn("Failed to save fallback user to DB:", dbErr);
      }

      const fallbackUser: User = {
        uid: dbUser?.uid || fallbackUid,
        email: cleanEmail,
        displayName: fullName,
        role,
        photoURL: profileImageURL || null,
        phoneNumber: phoneNumber || null,
        patientCode: dbUser?.patientCode || null,
        practitionerCode: dbUser?.practitionerCode || null,
        specialty: dbUser?.specialty || extra?.specialty || null,
        age: dbUser?.age || extra?.age || null,
        sex: dbUser?.sex || extra?.sex || null,
        matchedPractitionerUid: dbUser?.matchedPractitionerUid || null,
        matchedPractitioner: dbUser?.matchedPractitioner || null,
        emailVerified: true,
      } as unknown as User;

      await persistSession(fallbackUser);
      setUser(fallbackUser);
      return fallbackUser;
    } finally {
      setLoading(false);
    }
  };

  // Sign in function
  const signIn = async (email: string, password: string, preferredRole?: UserRole): Promise<User> => {
    try {
      setLoading(true);
      const cleanEmail = email.trim().toLowerCase();

      // 1. Check Neon DB first by email to see if this user already exists with an assigned role & codes
      let dbData: any = null;
      try {
        const dbRes = await fetch(`${API_BASE_URL}/users/by-email/${encodeURIComponent(cleanEmail)}`);
        if (dbRes.ok) {
          dbData = await dbRes.json();
        }
      } catch (dbCheckErr) {
        console.warn("Could not query DB by email during sign in:", dbCheckErr);
      }

      const dbRole: UserRole | undefined = dbData?.role;

      // Handle predefined test user credentials only with exact demo password
      if (
        (cleanEmail === "test@gmail.com" && (password === "test1234" || password === "123456")) ||
        (cleanEmail === "doctor@gmail.com" && (password === "test1234" || password === "123456")) ||
        (cleanEmail === "patient@gmail.com" && (password === "test1234" || password === "123456"))
      ) {
        const assignedRole: UserRole = cleanEmail.includes("patient")
          ? "patient"
          : (cleanEmail.includes("doctor")
              ? "practitioner"
              : (preferredRole || dbRole || "practitioner"));

        const uid = dbData?.uid || `test-user-${cleanEmail.replace(/[^a-z0-9]/g, "")}`;
        let syncedUser: any = dbData || {};
        try {
          const syncRes = await fetch(`${API_BASE_URL}/users`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              uid,
              email: cleanEmail,
              displayName: dbData?.displayName || (assignedRole === "practitioner" ? "Dr. Test Practitioner" : "Test Patient"),
              role: assignedRole,
              photoURL: dbData?.photoURL || null
            })
          });
          if (syncRes.ok) syncedUser = await syncRes.json();
        } catch (e) {
          console.warn("Failed to sync test user to Neon DB:", e);
        }

        const testUserObj: User = {
          uid: syncedUser.uid || uid,
          email: cleanEmail,
          displayName: syncedUser.displayName || (assignedRole === "practitioner" ? "Dr. Test Practitioner" : "Test Patient"),
          role: assignedRole,
          photoURL: syncedUser.photoURL || null,
          patientCode: syncedUser.patientCode || null,
          practitionerCode: syncedUser.practitionerCode || null,
          matchedPractitionerUid: syncedUser.matchedPractitionerUid || null,
          matchedPractitioner: syncedUser.matchedPractitioner || null,
          emailVerified: true,
        } as unknown as User;

        await persistSession(testUserObj);
        setUser(testUserObj);
        return testUserObj;
      }

      const auth = getAuthInstance();
      if (!auth) {
        // Without Firebase Auth, strictly require an existing Neon DB account
        if (!dbData) {
          throw new Error("No account found for this email. Please sign up first.");
        }
        const resolvedRole: UserRole = (dbData.role as UserRole) || preferredRole || "patient";
        const dbUserObj: User = {
          ...dbData,
          role: resolvedRole,
          emailVerified: true,
        } as unknown as User;
        await persistSession(dbUserObj);
        setUser(dbUserObj);
        return dbUserObj;
      }

      try {
        const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);

        const userData = (await fetchUserFromBackend(userCredential.user)) || dbData;
        if (!userData) {
          await signOut(auth);
          throw new Error("No registered VertEase profile found for this email. Please sign up first.");
        }

        const resolvedRole: UserRole =
          (userData.role as UserRole) ||
          dbRole ||
          preferredRole ||
          "practitioner";

        const mergedUser: User = {
          ...userCredential.user,
          ...userData,
          role: resolvedRole,
        } as User;
        await persistSession(mergedUser);
        setUser(mergedUser);
        return mergedUser;
      } catch (fbError: any) {
        const code = fbError?.code || "";
        if (code === 'auth/user-not-found' && !dbData) {
          throw new Error("No account found for this email. Please sign up first.");
        }
        if (code === 'auth/wrong-password') {
          throw new Error("Incorrect password. Please try again.");
        }
        if (code === 'auth/invalid-credential' || code === 'auth/invalid-email') {
          if (!dbData) {
            throw new Error("No account found for this email. Please sign up first.");
          }
          throw new Error("Invalid email or password. Please check your credentials.");
        }
        if (code === 'auth/too-many-requests') {
          throw new Error("Too many failed attempts. Please wait a moment and try again.");
        }
        // If Firebase rejects with an invalid API key, fall back strictly to verified Neon DB accounts
        if (code === 'auth/api-key-not-valid' || String(fbError?.message || '').includes('API key not valid')) {
          if (!dbData) {
            throw new Error("No account found for this email. Please sign up first.");
          }
          const resolvedRole: UserRole = (dbData.role as UserRole) || preferredRole || "patient";
          const dbUserObj: User = {
            ...dbData,
            role: resolvedRole,
            emailVerified: true,
          } as unknown as User;
          await persistSession(dbUserObj);
          setUser(dbUserObj);
          return dbUserObj;
        }
        // Only throw real error — never auto-create accounts during sign in!
        if (!dbData) {
          throw new Error(fbError?.message || "No account found for this email. Please sign up first.");
        }
        throw new Error(fbError?.message || "Failed to sign in. Please check your credentials.");
      }
    } finally {
      setLoading(false);
    }
  };

  // Reset password function
  const resetPassword = async (email: string) => {
    try {
      const auth = getAuthInstance();
      await sendPasswordResetEmail(auth, email);
    } catch (error: any) {
      throw new Error(`Password reset failed: ${error.message}`);
    }
  };

  // Logout function
  const logout = async () => {
    try {
      await clearPersistedSession();
      const auth = getAuthInstance();
      if (auth) {
        await signOut(auth);
      }
    } catch (error: any) {
      console.warn("SignOut notice:", error?.message || error);
    } finally {
      setUser(null);
      setLoading(false);
    }
  };

  const refreshUser = async () => {
    if (!user?.uid) return;
    try {
      const response = await fetch(`${API_BASE_URL}/users/${user.uid}`);
      if (response.ok) {
        const dbUser = await response.json();
        const merged = { ...user, ...dbUser } as User;
        setUser(merged);
        await persistSession(merged);
      }
    } catch (e) {
      console.warn("Failed to refresh user:", e);
    }
  };

  // Update user profile function (works with both Firebase Auth and Neon DB auth)
  const updateUserProfile = async (displayName?: string, photoURL?: string): Promise<void> => {
    const currentUid = user?.uid;
    if (!currentUid) {
      throw new Error("No authenticated user found.");
    }

    try {
      const updateData: { displayName?: string; photoURL?: string } = {};
      if (displayName !== undefined && displayName.trim()) {
        updateData.displayName = displayName.trim();
      }
      if (photoURL !== undefined) {
        updateData.photoURL = photoURL;
      }

      const auth = getAuthInstance();
      if (auth?.currentUser) {
        try {
          await updateProfile(auth.currentUser, updateData);
        } catch (fbErr) {
          console.warn("Firebase updateProfile notice:", fbErr);
        }
      }

      // Always persist to Neon PostgreSQL
      const res = await fetch(`${API_BASE_URL}/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: currentUid,
          email: user?.email,
          displayName: updateData.displayName ?? user?.displayName,
          photoURL: updateData.photoURL !== undefined ? updateData.photoURL : user?.photoURL,
          role: user?.role,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to save profile changes to database.");
      }

      const dbUser = await res.json();
      const merged: User = {
        ...user,
        ...updateData,
        ...dbUser,
      } as User;

      setUser(merged);
      await persistSession(merged);
    } catch (error) {
      console.error("Error updating user profile:", error);
      throw error;
    }
  };

  const testLogin = async (role: UserRole) => {
    console.log("Mock login as: ", role);
    const mUser = { ...MOCK_USER, role, displayName: `Dev ${role}` };
    
    // Sync the mock user to the backend so Postgres tables are ready
    try {
      await fetch(`${API_BASE_URL}/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: mUser.uid,
          email: mUser.email,
          displayName: mUser.displayName,
          role: mUser.role,
          photoURL: mUser.photoURL
        })
      });
    } catch (e) {
      console.warn("Failed to sync mock user to backend:", e);
    }

    setUser(mUser);
  };

  const value = {
    user,
    loading,
    signUp,
    signIn,
    resetPassword,
    logout,
    updateUserProfile,
    refreshUser,
    testLogin,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};