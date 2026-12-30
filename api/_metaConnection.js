// Which token does which job for a brand's Meta connection (the vault in
// api/_metaVault.js): shared by api/instagram/[action].js (sync, proxy) and
// the posting side (api/instagram/post.js, api/_igPostRun.js).
//
// - Instagram Login: its own token on graph.instagram.com.
// - Facebook Login for Business, BISU token (the configuration's choice):
//   that token on graph.facebook.com, for Instagram, the Page and ads.
// - Facebook Login for Business, user token: Instagram and Page work on the
//   Page token (they don't expire), ads on the 60-day user token.
import { graphGet, GraphError, openToken, tokenKey, FB_GRAPH, IG_GRAPH } from "./_metaVault.js";

export function igApi(d, grant, conn, key) {
  if (grant.via === "instagram") return { fetch: d.fetch, base: IG_GRAPH, token: openToken(grant.token, key) };
  if (grant.tokenType !== "system") {
    const ig = (grant.instagram || []).find((x) => x.id === conn.igUserId);
    const page = (grant.pages || []).find((p) => p.id === ig?.pageId && p.token);
    if (page) return { fetch: d.fetch, base: FB_GRAPH, token: openToken(page.token, key) };
  }
  return { fetch: d.fetch, base: FB_GRAPH, token: openToken(grant.token, key) };
}

export function pageApi(d, grant, conn, key) {
  const page = (grant.pages || []).find((p) => p.id === conn.pageId);
  if (page?.token) return { fetch: d.fetch, base: FB_GRAPH, token: openToken(page.token, key) };
  return grant.tokenType === "system" ? { fetch: d.fetch, base: FB_GRAPH, token: openToken(grant.token, key) } : null;
}

export const userTokenDead = (grant, now) => grant.via === "facebook" && grant.tokenType !== "system" && !!grant.tokenExpiresAt && grant.tokenExpiresAt <= now;

// Meta said no for good — the token is dead, or the account is no longer
// among the ones ticked for this login. A hiccup or a rate limit isn't that.
export const lostAccess = (e) => e instanceof GraphError
  && (e.needsReconnect || e.code === 10 || (e.code >= 200 && e.code < 300) || (e.code === 100 && e.subcode === 33));

// Which of these accounts a login can't read any more: ["instagram", "page"].
// A login keeps listing what it saw the day it was made, but ticking fewer
// accounts in a later Meta login takes the others away (live 2026-12-14:
// @quatrokidsclub), so the list alone proves nothing. Instagram is asked
// for what the sync reads first.
export async function lostAccounts(d, grant, { igUserId = "", pageId = "" }, key) {
  const ask = async (kind, open, path, params) => {
    try {
      const api = open();
      if (api) await graphGet(api.fetch, api.base, path, params, api.token);
      return "";
    } catch (e) {
      return lostAccess(e) ? kind : "";
    }
  };
  const lost = await Promise.all([
    igUserId ? ask("instagram", () => igApi(d, grant, { igUserId }, key), `/${igUserId}/media`, { fields: "id", limit: 1 }) : "",
    pageId ? ask("page", () => pageApi(d, grant, { pageId }, key), `/${pageId}`, { fields: "name" }) : "",
  ]);
  return lost.filter(Boolean);
}

async function read(d, path) {
  const snap = await d.db.doc(path).get();
  return snap.exists ? snap.data() : null;
}

// A brand's Instagram account and Facebook Page for posting, tokens opened:
// { via, account?: {igUserId, username, token, base, brandId}, page?: {pageId, name, token, brandId} },
// or null when the brand has no vault connection (the admin's pasted
// tokens are then api/_igPost.js accountFor/facebookFor's job).
export async function postingAccounts(d, brandId) {
  const conn = await read(d, `metaConnections/${brandId}`);
  if (!conn?.grantId || conn.status === "reconnect") return null;
  const grant = await read(d, `metaGrants/${conn.grantId}`);
  if (!grant) return null;
  const key = tokenKey(d.env);
  const out = { via: grant.via };
  if (conn.igUserId) {
    const api = igApi(d, grant, conn, key);
    out.account = { igUserId: conn.igUserId, username: conn.igUsername || "", token: api.token, base: api.base, brandId };
  }
  if (conn.pageId) {
    const api = pageApi(d, grant, conn, key);
    if (api) out.page = { pageId: conn.pageId, name: conn.pageName || "Facebook", token: api.token, brandId };
  }
  return out.account || out.page ? out : null;
}
