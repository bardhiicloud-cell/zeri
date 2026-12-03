import { auth } from './firebase';
import { isGuestFirebaseUser } from './guestSession';
import { fetchWithTimeout, isJsonResponse } from './timeouts';

export interface PublicSubmitResult {
  ok: boolean;
  status: number;
  /** Stored reference, present only when the server confirmed the write. */
  reference: string | null;
  id?: string | null;
  trackingId?: string | null;
  error: string | null;
  fields: Record<string, string>;
  aiVerification?: {
    score?: number;
    verdict?: string;
    flags?: string[];
    degraded?: boolean;
  } | null;
}

/**
 * POST to a public server endpoint (contact, ideas, feedback, poll proposals).
 *
 * Success means the server answered 2xx with `ok: true`, nothing else. A network
 * failure, a 4xx/5xx or a malformed reply all come back as `ok: false` with a
 * message the page can show, so no caller can announce a send that did not happen.
 * A signed-in visitor's token is attached when one exists so the server can record
 * the real author; it never waits for a session that is not there.
 */
export async function postPublic(
  path: string,
  body: Record<string, unknown>,
  options?: { includeGuestAuth?: boolean },
): Promise<PublicSubmitResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const user = auth.currentUser;
      if (user && (options?.includeGuestAuth || !isGuestFirebaseUser(user))) {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      }
    } catch {
      // Anonymous submission is fine.
    }
    const res = await fetchWithTimeout(path, { method: 'POST', headers, body: JSON.stringify(body) }, 40000);
    // A static host without the /api forward answers 200 with HTML: that is not a stored submission.
    const data = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
    if (res.ok && data?.ok === true) {
      return {
        ok: true,
        status: res.status,
        reference: data.reference ?? data.trackingId ?? null,
        id: typeof data.id === 'string' ? data.id : null,
        trackingId: typeof data.trackingId === 'string' ? data.trackingId : (typeof data.reference === 'string' ? data.reference : null),
        error: null,
        fields: {},
        aiVerification: data.aiVerification && typeof data.aiVerification === 'object' ? data.aiVerification : null,
      };
    }
    return {
      ok: false,
      status: res.status,
      reference: null,
      id: null,
      trackingId: null,
      error: typeof data?.error === 'string' ? data.error : 'Dërgimi dështoi. Provoni përsëri.',
      fields: data?.fields && typeof data.fields === 'object' ? data.fields : {},
      aiVerification: null,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      reference: null,
      id: null,
      trackingId: null,
      error: 'Nuk u arrit lidhja me serverin. Kontrolloni internetin dhe provoni përsëri.',
      fields: {},
      aiVerification: null,
    };
  }
}
