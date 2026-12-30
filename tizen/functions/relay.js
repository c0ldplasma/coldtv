// Fetches what some TVs can't get themselves. Twitch only lets its own website read the list of qualities, and refuses
// live playlists to pages without a web address, such as an installed app. And TVs from 2018 don't trust the certificate
// of the service for the chat's history. The video never comes this way.
//
// Runs at the update address as a Cloudflare Pages function, and in build.mjs for testing.

const allowed = /^(usher\.ttvnw\.net|[a-z0-9-]+\.playlist\.ttvnw\.net|recent-messages\.robotty\.de)$/;

export async function onRequestGet({ request }) {
  const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
  let target;
  try {
    target = new URL(new URL(request.url).searchParams.get("url"));
  } catch {
    return new Response("Bad address", { status: 400, headers });
  }
  // Nothing else, so that nobody can use it to reach other servers.
  if (target.protocol !== "https:" || target.port !== "" || !allowed.test(target.hostname)) {
    return new Response("Not allowed", { status: 403, headers });
  }
  const answer = await fetch(target.href, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
  return new Response(await answer.text(), { status: answer.status, headers });
}
