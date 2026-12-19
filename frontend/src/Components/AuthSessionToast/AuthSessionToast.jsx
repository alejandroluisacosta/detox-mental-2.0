import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../Context/AuthContext.jsx";
import { subscribeToast } from "../../lib/toastBus.js";
import "./AuthSessionToast.css";

/**
 * Set to `true` to keep a sample toast visible (no auto-dismiss) for layout/CSS tweaks.
 * Set back to `false` for normal login/logout toasts with timed fade in/out.
 */
const DEBUG_TOAST_PINNED = false;

const FADE_IN_MS = 750;
const HOLD_MS = 1250;
const FADE_OUT_MS = 750;

const DEBUG_PLACEHOLDER = (
  <>
    Sesión iniciada como <strong>ejemplo@correo.com</strong>
  </>
);

/** Avoid duplicate toast in React Strict Mode (effects run twice in dev). */
let lastAuthSuccessUrlKey = null;

export default function AuthSessionToast() {
  const [content, setContent] = useState(
    DEBUG_TOAST_PINNED ? DEBUG_PLACEHOLDER : null,
  );
  const [visible, setVisible] = useState(DEBUG_TOAST_PINNED);
  const [action, setAction] = useState(null);
  const timersRef = useRef([]);
  const actionUsedRef = useRef(false);
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, status } = useAuth();

  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };

  const hideAfter = useCallback((ms) => {
    clearTimers();
    const t1 = setTimeout(() => setVisible(false), ms);
    const t2 = setTimeout(() => {
      setContent(null);
      setAction(null);
    }, ms + FADE_OUT_MS);
    timersRef.current = [t1, t2];
  }, []);

  const showToast = useCallback((next, options = {}) => {
    if (next == null || next === "") return;
    clearTimers();
    setContent(next);
    setAction(options.action ?? null);
    actionUsedRef.current = false;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setVisible(true));
    });
    if (DEBUG_TOAST_PINNED) return;
    hideAfter(options.durationMs ?? FADE_IN_MS + HOLD_MS);
  }, [hideAfter]);

  const runAction = () => {
    if (!action || actionUsedRef.current) return;
    actionUsedRef.current = true;
    hideAfter(0);
    action.onAction();
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    return subscribeToast(showToast);
  }, [showToast]);

  useEffect(() => {
    if (DEBUG_TOAST_PINNED) return;
    if (searchParams.get("auth") !== "success") {
      lastAuthSuccessUrlKey = null;
      return;
    }
    if (status !== "ready" || !user?.email) return;

    const urlKey = `${location.pathname}?${searchParams.toString()}`;
    if (urlKey === lastAuthSuccessUrlKey) return;
    lastAuthSuccessUrlKey = urlKey;

    showToast(
      <>
        Sesión iniciada como <strong>{user.email}</strong>
      </>,
    );
    const next = new URLSearchParams(searchParams);
    next.delete("auth");
    const search = next.toString();
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : "" },
      { replace: true },
    );
  }, [searchParams, location.pathname, user, status, navigate, showToast]);

  if (content == null) return null;

  return (
    <div
      className={`auth-session-toast${visible ? " auth-session-toast--visible" : ""}${
        action ? " auth-session-toast--action" : ""
      }`}
      role="status"
      aria-live="polite"
    >
      {content}
      {action && (
        <button type="button" className="auth-session-toast__action" onClick={runAction}>
          {action.label}
        </button>
      )}
    </div>
  );
}
