// Le formulaire de commande porte un jeton a usage unique (#35) : on le lit sur la page
// /?page=commande avant chaque POST, comme le ferait le navigateur.
export async function jetonCommande(url) {
  const html = await (await fetch(url + '/?page=commande')).text();
  const trouve = html.match(/NAME=jeton VALUE="([0-9a-f]+)"/);
  if (!trouve) throw new Error('Jeton absent du formulaire de commande');
  return trouve[1];
}

export async function commander(url, cookie) {
  return fetch(url + '/?page=valider', {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie },
    body: new URLSearchParams({
      nom: 'Client Test',
      email: 'client@exemple.fr',
      adresse: '1 rue du Test',
      cp: '59000',
      ville: 'Lille',
      jeton: await jetonCommande(url),
    }),
  });
}
