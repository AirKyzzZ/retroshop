// Lance le vrai server.js sur une copie jetable du site (server.js, public/) avec
// le jeu de donnees fixe de test/fixtures/data/ : les tests ne lisent ni ne modifient
// le dossier data/ du depot.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 8080;

function portOuvert(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

async function attendreDemarrage(child, logs, port) {
  const limite = Date.now() + 5000;
  while (Date.now() < limite) {
    if (child.exitCode !== null) {
      throw new Error("Le serveur s'est arrete au demarrage :\n" + logs.stderr);
    }
    if (await portOuvert(port)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Le serveur ne repond pas sur le port ' + port);
}

// donnees : { 'compteur.txt': '' } remplace des fichiers de data/ dans la copie
// port : passe au serveur par PORT ; cwd : dossier courant du process (defaut : la copie)
export async function startServer({ env = {}, donnees = {}, port = PORT, cwd } = {}) {
  if (await portOuvert(port)) {
    throw new Error('Le port ' + port + ' est deja utilise : arretez le serveur local avant les tests.');
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megashop-test-'));
  for (const [source, nom] of [
    ['server.js', 'server.js'],
    ['lib', 'lib'],
    ['public', 'public'],
    ['test/fixtures/data', 'data'],
  ]) {
    fs.cpSync(path.join(ROOT, source), path.join(dir, nom), { recursive: true });
  }
  for (const [fichier, contenu] of Object.entries(donnees)) {
    fs.writeFileSync(path.join(dir, 'data', fichier), contenu);
  }

  const logs = { stdout: '', stderr: '' };
  // PORT, DATA_DIR et ADMIN_PASSWORD de la machine ne doivent pas fuiter dans les tests
  const { PORT: _port, DATA_DIR: _data, ...envMachine } = process.env;
  const child = spawn(process.execPath, [path.join(dir, 'server.js')], {
    cwd: cwd || dir,
    env: { ...envMachine, PORT: String(port), ADMIN_PASSWORD: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => {
    logs.stdout += d;
  });
  child.stderr.on('data', (d) => {
    logs.stderr += d;
  });

  const server = { url: 'http://127.0.0.1:' + port, dir, logs, child };
  try {
    await attendreDemarrage(child, logs, port);
  } catch (e) {
    await stopServer(server);
    throw e;
  }
  return server;
}

export async function stopServer(server) {
  if (!server) return;
  const { child, dir } = server;
  if (child.exitCode === null && child.signalCode === null) {
    const fin = once(child, 'exit');
    child.kill();
    await fin;
  }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
