const { spawn } = require('node:child_process');

const loginDiagnostic = /not logged|not authenticated|no active account|no accounts found|no token|bad credentials|HTTP 401|token[^\r\n]*(?:invalid|expired|revoked|no longer valid)|re-authenticate/i;
const host = 'github.com';

function runGh(args, interactive = false) {
  return new Promise((resolve, reject) => {
    const child = spawn('gh', args, {
      stdio: interactive ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      windowsHide: !interactive,
    });

    let output = '';
    if (!interactive) {
      for (const stream of [child.stdout, child.stderr]) {
        stream.setEncoding('utf8');
        stream.on('data', chunk => { output += chunk.slice(0, 16384 - output.length); });
      }
    }

    child.once('error', error => {
      if (error.code === 'ENOENT') {
        reject(new Error('GitHub CLI (gh) ausente no PATH. Instale o GitHub CLI para verificar a sessão.'));
      } else {
        reject(error);
      }
    });
    child.once('close', code => resolve({ code, output }));
  });
}

async function authStatus() {
  const args = ['auth', 'status', '--hostname', host];
  const active = await runGh([...args, '--active']);
  if (active.code !== 0 && /unknown flag: --active/i.test(active.output)) {
    return runGh(args);
  }
  return active;
}

async function verifyGitHubSession() {
  let status = await authStatus();
  if (status.code !== 0) {
    if (status.code !== 4 && !loginDiagnostic.test(status.output)) {
      throw new Error('Não foi possível verificar a sessão do GitHub. Confira a conexão e execute gh auth status para diagnosticar.');
    }

    console.log('A sessão do GitHub precisa de autenticação. Conclua o login no navegador.');
    const login = await runGh(['auth', 'login', '--hostname', host, '--web'], true);
    if (login.code !== 0) throw new Error('O login do GitHub foi interrompido ou falhou.');
    status = await authStatus();
    if (status.code !== 0) throw new Error('O GitHub CLI ainda informa um problema na sessão. Confira com gh auth status.');
  }

  console.log('GitHub · sessão ativa');
}

module.exports = { verifyGitHubSession };
