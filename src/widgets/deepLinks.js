import { formatDateKey } from '../lib/dateUtils.js';
import { MEAL_SLOTS } from '../lib/plannerEngine.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_OR_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

export function normalizeMealSlot(raw) {
  if (!raw) return null;
  const lower = String(raw).trim().toLowerCase();
  const match = MEAL_SLOTS.find((s) => s.toLowerCase() === lower);
  return match || null;
}

export function isValidCalendarDate(dateStr) {
  if (!DATE_RE.test(String(dateStr || ''))) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const check = new Date(y, m - 1, d);
  return check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d;
}

/**
 * Parse and validate an incoming deep link (kittybites://... or https://kitty-bites.vercel.app/...).
 * Returns null if the URL is invalid or unrecognized.
 */
export function parseDeepLink(rawUrl, fallbackDate = formatDateKey(new Date())) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const isCustomScheme = parsed.protocol === 'kittybites:';
  const isHttp = parsed.protocol === 'https:' || parsed.protocol === 'http:';
  if (!isCustomScheme && !isHttp) return null;

  // For custom scheme kittybites://diary?meal=lunch, host is "diary" and pathname is "" or "/..."
  const routeSegment = isCustomScheme
    ? (parsed.hostname || parsed.pathname.replace(/^\/+/, '')).toLowerCase()
    : parsed.pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();

  const params = parsed.searchParams;
  const rawDate = params.get('date');
  const date = isValidCalendarDate(rawDate) ? rawDate : fallbackDate;
  const mealSlot = normalizeMealSlot(params.get('meal') || params.get('slot'));
  const openModalFlag = params.get('openModal') === '1' || params.get('action') === 'log';
  const rawPlanId = params.get('consumePlanId');
  const consumePlanId = rawPlanId && UUID_OR_ID_RE.test(rawPlanId) ? rawPlanId : null;

  // Supabase auth callback deep link (email confirmation / password reset)
  if (routeSegment === 'auth-callback' || parsed.hash.includes('access_token=') || params.has('code')) {
    const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    return {
      type: 'auth_callback',
      code: params.get('code') || null,
      accessToken: hashParams.get('access_token') || null,
      refreshToken: hashParams.get('refresh_token') || null,
      authType: hashParams.get('type') || params.get('type') || null
    };
  }

  switch (routeSegment) {
    case '':
    case 'home':
    case 'nutrition':
      return {
        type: 'navigate',
        page: 'Home',
        date: fallbackDate,
        mealSlot: null,
        openModal: false,
        consumePlanId: null
      };

    case 'diary':
      return {
        type: openModalFlag ? 'open_log_modal' : 'navigate',
        page: 'Diary',
        date,
        mealSlot: mealSlot || (openModalFlag ? 'Breakfast' : null),
        openModal: openModalFlag,
        consumePlanId: null
      };

    case 'planner':
      if (consumePlanId) {
        return {
          type: 'consume_plan',
          page: 'Planner',
          date,
          mealSlot,
          openModal: false,
          consumePlanId
        };
      }
      return {
        type: 'navigate',
        page: 'Planner',
        date,
        mealSlot,
        openModal: false,
        consumePlanId: null
      };

    case 'history':
      return {
        type: 'navigate',
        page: 'Diary',
        subtab: 'reports',
        date,
        mealSlot: null,
        openModal: false,
        consumePlanId: null
      };

    case 'kitty':
      return {
        type: 'navigate',
        page: 'Kitty',
        date: fallbackDate,
        mealSlot: null,
        openModal: false,
        consumePlanId: null
      };

    case 'wellness':
      return {
        type: 'navigate',
        page: 'Wellness',
        date,
        mealSlot: null,
        openModal: false,
        consumePlanId: null
      };

    default:
      return null;
  }
}
