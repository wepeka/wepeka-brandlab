// Thin wrapper over Firebase Authentication. Originally one shared login
// for the whole internal team; account creation now happens exclusively on
// wepeka.com (Community signup, mirrored into Firebase, or the SSO custom
// token minted by /brandlab/connect) — this file only signs people into
// Firebase Auth users that already exist, it never creates new ones.
import { gaEvent } from "./analytics.js";
import { auth, flushPendingWrites, wipeLocalFirestore } from "./firebase.js";
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
  GoogleAuthProvider, signInWithPopup, getAdditionalUserInfo, signInWithCustomToken,
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { t } from "./i18n.js";
import { claimInvites } from "./team.js";

// Firebase Auth error code -> i18n key for a message worth showing a user.
const AUTH_ERROR_KEYS = {
  "auth/wrong-password": "auth.err.wrongCredentials",
  "auth/invalid-credential": "auth.err.wrongCredentials",
  "auth/user-not-found": "auth.err.wrongCredentials",
  "auth/invalid-email": "auth.err.invalidEmail",
  "auth/missing-email": "auth.err.invalidEmail",
  "auth/too-many-requests": "auth.err.tooMany",
  "auth/user-disabled": "auth.err.disabled",
  "auth/network-request-failed": "auth.err.network",
  "auth/popup-closed-by-user": "auth.err.popupClosed",
  "auth/cancelled-popup-request": "auth.err.popupClosed",
  "auth/popup-blocked": "auth.err.popupBlocked",
};
// Not a Firebase code — our own marker for loginWithGoogle() rejecting a
// Google account that has no matching Brandlab account yet (see below).
export const NEW_GOOGLE_ACCOUNT = "brandlab/new-google-account";
// Localized message for a Firebase Auth error. Unknown codes fall back to
// `fallbackKey` with the raw code appended, so support can still tell what
// went wrong without showing Firebase's English text.
export function authErrorMessage(err, fallbackKey = "auth.err.generic") {
  const key = AUTH_ERROR_KEYS[err?.code];
  if (key) return t(key);
  return err?.code ? `${t(fallbackKey)} (${err.code})` : t(fallbackKey);
}

// Fires once immediately with the current auth state, then again on every
// sign-in/sign-out — main.js drives its whole boot sequence off this.
export function onAuthChange(fn) {
  return onAuthStateChanged(auth, fn);
}
export function getUserEmail() {
  return auth.currentUser?.email || "";
}
// The name on the account, for the topbar's account menu ("" when unknown).
export function getUserName() {
  return (auth.currentUser?.displayName || "").trim();
}
// "Rani" for a greeting: the first word of the display name, else the
// email's name part (same rule as the welcome bumper in main.js).
export function getUserFirstName() {
  const u = auth.currentUser;
  return (u?.displayName || u?.email?.split("@")[0] || "").trim().split(/\s+/)[0] || "";
}
export async function login(email, password) {
  await signInWithEmailAndPassword(auth, email, password);
  gaEvent("login", { method: "email" });
}
// Signing in with a token minted by wepeka.com for the same person (see
// js/site-links.js). Firebase verifies the signature against the Brandlab
// project's own service account, so only the site can issue these.
export async function loginWithWepekaToken(token) {
  await signInWithCustomToken(auth, token);
}

const googleProvider = new GoogleAuthProvider();
// Google sign-in normally creates a brand-new Firebase user the first time
// a given Google account is seen — that would let anyone skip wepeka.com
// registration entirely by just picking "Log in with Google" here. So: if
// the popup just created a new user, undo it and reject with
// NEW_GOOGLE_ACCOUNT instead of letting it through. Existing accounts
// (created via wepeka.com SSO, or a Google sign-in from before this check
// existed) are unaffected.
// `allowNew` — only the team invite page (js/views/invite.js) passes it: a
// person invited to someone's team may make their account right there, and
// that page deletes the new user again if the invite turns out not to be
// theirs. Every other sign-in keeps the rule above.
export async function loginWithGoogle({ allowNew = false } = {}) {
  const result = await signInWithPopup(auth, googleProvider);
  // A new Google account is kept only when a brand owner invited this
  // email (Kerja Tim): signing in here accepts the invite, as its link would.
  if (getAdditionalUserInfo(result)?.isNewUser && !allowNew && !(await claimInvites(result.user)).joined) {
    // Delete, not just sign out — a bare signOut would leave an orphan
    // Firebase user permanently squatting this email with no matching
    // account, forever. That would break wepeka.com's own sign-up for the
    // same address later (getUserByEmail finds this dead user instead of
    // creating the real one) and any later Google sign-in attempt here.
    await result.user.delete();
    const err = new Error("New Google account, no matching Brandlab account");
    err.code = NEW_GOOGLE_ACCOUNT;
    throw err;
  }
  gaEvent("login", { method: "google" });
  return { user: result.user, isNew: !!getAdditionalUserInfo(result)?.isNewUser };
}
export async function logout() {
  // Queued edits get a moment to reach the server while this person is
  // still signed in — after signOut they could only wait in the cache that
  // is about to be wiped.
  await flushPendingWrites();
  await signOut(auth);
  // This tab's scratch state — unsaved Copy Studio drafts, the last brand
  // opened, tour hand-offs — belonged to whoever was signed in, never to
  // the next person on this tab (audit S-25). Only this app uses this
  // origin's sessionStorage, so all of it goes.
  try {
    sessionStorage.clear();
  } catch {
    /* storage off: nothing to clear */
  }
  // Same for the Firestore cache on disk (brands, content, chats): wiped
  // before anyone else can sign in here. The Firestore client is unusable
  // afterwards — every caller reloads the page (js/layout.js, settings, and
  // main.js's boot(null) for the locked/pricing screens and other tabs).
  await wipeLocalFirestore();
}
// Brandlab mails the link itself (api/auth-email.js, from a wepeka.com
// address); Firebase's own email is only the fallback while that can't
// (no email key, an error), since it tends to land in Spam.
export async function resetPassword(email) {
  try {
    const res = await fetch("/api/auth-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (res.ok) return;
    if (res.status === 429) throw Object.assign(new Error("too many requests"), { code: "auth/too-many-requests" });
  } catch (err) {
    if (err?.code === "auth/too-many-requests") throw err;
  }
  return sendPasswordResetEmail(auth, email);
}
