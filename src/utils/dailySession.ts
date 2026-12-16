import { useStorage } from "./store/store";
import { toLocalISODate } from "./localDate";

// A signed-in session is good for ONE calendar day: the first time someone opens the CRM on a later
// day, they sign in again. The day is stamped at login (authSlice.loginSuccess), never renewed by a
// token refresh, and is the browser's LOCAL day (so the limit falls at Tashkent midnight). This
// limits the people at the keyboard; it is not a security boundary, since it lives in the browser.
// Making the backend refuse the refresh token after the day is what enforces it.

// Whether the stored session was signed in on an earlier day than today. A browser with no session
// is never expired. A session with no day on record is taken as started today, so a release does
// not sign everybody out mid-work.
export const isSessionExpired = (now: Date = new Date()): boolean => {
  const { accessToken, refreshToken } = useStorage.getTokens();
  if (!accessToken && !refreshToken) return false;
  const today = toLocalISODate(now);
  const signedInOn = useStorage.getLoginDay();
  if (!signedInOn) {
    useStorage.setLoginDay(today);
    return false;
  }
  return signedInOn !== today;
};

// Calls `onExpired` when the page comes back into view (the tab is shown again or
// the window gets focus) and the session is from an earlier day - the way a tab
// left open overnight finds out in the morning. Returns the way to stop watching.
export const watchSessionDay = (onExpired: () => void): (() => void) => {
  const check = () => {
    if (isSessionExpired()) onExpired();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") check();
  };
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
};
