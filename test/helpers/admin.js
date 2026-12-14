// Connexion et actions d'administration (POST + session + jeton CSRF)
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

export async function connexionAdmin(server, mdp) {
  const res = await fetch(server.url + '/?page=admin', {
    method: 'POST',
    redirect: 'manual',
    headers: FORM,
    body: new URLSearchParams({ pass: mdp }).toString(),
  });
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) {
    return null;
  }
  const cookie = setCookie.split(';')[0];
  const html = await pageAdmin(server, cookie);
  return { cookie, csrf: html.match(/NAME=csrf VALUE=([0-9a-f]+)/)[1], html };
}

export async function pageAdmin(server, cookie) {
  const res = await fetch(server.url + '/?page=admin', { headers: cookie ? { Cookie: cookie } : {} });
  // pages servies en UTF-8 (#38)
  return Buffer.from(await res.arrayBuffer()).toString('utf8');
}

export async function actionAdmin(server, session, champs) {
  const res = await fetch(server.url + '/?page=admin', {
    method: 'POST',
    redirect: 'manual',
    headers: { ...FORM, Cookie: session.cookie },
    body: new URLSearchParams({ csrf: session.csrf, ...champs }).toString(),
  });
  return { status: res.status, html: await pageAdmin(server, session.cookie) };
}
