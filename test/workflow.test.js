const assert = require('node:assert/strict');
const { execFile, execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');

const root = path.resolve(__dirname, '..');
const execute = promisify(execFile);
const startDate = '2026-05-01T00:00:00-03:00';
const midDate = '2026-05-14T10:30:00-03:00';
const endDate = '2026-05-31T23:59:59-03:00';

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function installGhStub() {
  const childProcess = require('node:child_process');
  const spawn = childProcess.spawn;
  function ghCommand() {
    const fs = require('node:fs');
    const args = process.argv.slice(1);
    const log = process.env.OF_TEST_AUTH_LOG;
    const mode = process.env.OF_TEST_AUTH_MODE;
    const session = log + '.active';
    fs.appendFileSync(log, JSON.stringify(args) + '\n');
    if (args[1] === 'status') {
      if (mode === 'legacy' && args.includes('--active')) {
        console.error('unknown flag: --active');
        process.exitCode = 1;
      } else if (mode === 'network') {
        console.error('could not reach api.github.com');
        process.exitCode = 1;
      } else if (mode === 'login' && !fs.existsSync(session)) {
        process.exitCode = 4;
      } else if (mode === 'cancelled') {
        console.error('You are not logged into any GitHub hosts. To log in, run: gh auth login');
        process.exitCode = 1;
      }
    } else if (args[1] === 'login' && mode !== 'cancelled') {
      fs.writeFileSync(session, '');
    } else {
      process.exitCode = 1;
    }
  }

  childProcess.spawn = (command, args, options) => command === 'gh'
    ? spawn(process.execPath, ['-e', '(' + ghCommand.toString() + ')()', '--', ...args], options)
    : spawn(command, args, options);
}

function fixture(t) {
  const home = fs.mkdtempSync(path.join(root, '.teste-of-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const project = path.join(home, 'Fonte da OF');
  fs.mkdirSync(project);

  for (const entry of [
    'config', 'modules', 'generateOF.js', 'estimateOF.js', 'updateRepositories.js',
    'user.example.json',
  ]) {
    fs.cpSync(path.join(root, entry), path.join(project, entry), { recursive: true });
  }
  const repositories = path.join(home, 'Repositórios Git');
  fs.mkdirSync(repositories);
  fs.mkdirSync(path.join(repositories, 'pasta comum'));
  const output = path.join(home, 'saída');
  const userFile = path.join(project, 'user.json');
  const configFile = path.join(project, 'config', 'userConfig.json');
  const ghStub = path.join(home, 'simulador-gh.cjs');
  const authLog = path.join(home, 'gh.jsonl');
  fs.writeFileSync(ghStub, '(' + installGhStub.toString() + ')();\n');
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, 'gitconfig'),
    GIT_AUTHOR_NAME: 'Equipe OF',
    GIT_AUTHOR_EMAIL: 'Dev.Of+42@example.org',
    GIT_COMMITTER_NAME: 'Equipe OF',
    GIT_COMMITTER_EMAIL: 'Dev.Of+42@example.org',
    TZ: 'America/Recife',
    OF_TEST_AUTH_LOG: authLog,
    OF_TEST_AUTH_MODE: 'active',
  };

  const launchArgs = (script, args = []) => ['--require', ghStub, path.join(project, script), ...args];
  const launch = (script, args = [], extraEnv = {}) => spawnSync(process.execPath, launchArgs(script, args), {
    cwd: home, encoding: 'utf8', env: { ...env, ...extraEnv },
  });
  const authCommands = () => fs.existsSync(authLog)
    ? fs.readFileSync(authLog, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    : [];
  const git = (cwd, args, extraEnv = {}) => execFileSync('git', args, {
    cwd, env: { ...env, ...extraEnv }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

  function commit(cwd, date, message, changes, email = env.GIT_AUTHOR_EMAIL) {
    for (const [filename, content] of Object.entries(changes)) {
      const file = path.join(cwd, filename);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
    }
    git(cwd, ['add', '-A']);
    git(cwd, ['commit', '-m', message], {
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
      GIT_AUTHOR_EMAIL: email,
    });
  }

  function configure(overrides = {}) {
    assert.equal(launch('config/configure.js').status, 0);
    writeJson(configFile, { ...readJson(configFile), directory: repositories, directoryOF: output, ...overrides });
    writeJson(userFile, {
      ...readJson(userFile), numeroOF: '2468', autorGit: 'DEV.OF+42',
      choosenDate: '2026-05-01', otherDate: '2026-05-31',
    });
  }

  function prepareRemote() {
    const upstream = path.join(home, 'Origem OF.git');
    git(home, ['init', '-b', 'main', '--bare', upstream]);
    const source = path.join(home, 'Origem de trabalho');
    git(home, ['clone', upstream, source]);
    const java = 'src/Meu Serviço#1.java';
    commit(source, '2026-04-30T23:59:59-03:00', 'Versão anterior', {
      [java]: 'class Servico {}',
      'src/Antigo.java': 'class Antigo { int calcular() { return 10; } }\n',
    });
    git(source, ['push', '-u', 'origin', 'main']);

    const repository = path.join(repositories, 'Projeto Ágil');
    git(home, ['clone', upstream, repository]);
    return { source, repository, java };
  }

  return { home, repositories, configFile, userFile, output, env, git, commit, configure, prepareRemote, launch, launchArgs, authCommands };
}

function successful(result) {
  assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message);
  return result.stdout;
}

test('configuração inicial inclui justificativa e preserva arquivos existentes', t => {
  const f = fixture(t);
  assert.match(successful(f.launch('config/configure.js')), /Criado · user\.json/);
  assert.equal(readJson(f.userFile).justificativa, '');
  writeJson(f.userFile, { justificativa: 'Justificativa já definida' });
  assert.match(successful(f.launch('config/configure.js')), /Já existe · user\.json/);
  assert.equal(readJson(f.userFile).justificativa, 'Justificativa já definida');
});

test('generate reutiliza a sessão, atualiza o checkout e gera os textos da OF', t => {
  const f = fixture(t);
  f.configure();
  const { source, repository, java } = f.prepareRemote();
  f.git(repository, ['config', 'core.abbrev', '10']);

  f.commit(source, startDate, 'Primeiro segundo do período', {
    [java]: 'class Servico { int valor; }',
    'web/Visão geral.html': '<p>Olá</p>',
    'src/of.spec.ts': '42;',
    'ops/rever & arquivar; rotina.sh': 'echo Arquivar\n',
    'config/regra.yml': 'ativo: true\n',
    'data/arquivo.bin': 'Exemplo',
    '.env.local': 'EXEMPLO=1',
  });
  const startCommit = f.git(source, ['rev-parse', 'HEAD']);
  f.commit(source, midDate, 'Outro autor', { 'outro.js': '0;' }, 'DevXOf42@example.org');

  f.git(source, ['mv', 'src/Antigo.java', 'src/Novo.java']);
  f.commit(source, midDate, 'Renomeia classe', {});
  const renameCommit = f.git(source, ['rev-parse', 'HEAD']);
  f.commit(source, endDate, 'Último segundo do período', {
    [java]: 'class Servico { int valor = 42; }',
    'src/processar.py': 'print(42)\n',
  });
  const finalCommit = f.git(source, ['rev-parse', 'HEAD']);
  f.commit(source, '2026-06-01T00:00:00-03:00', 'Dia seguinte', { 'depois.ts': '42;' });
  f.git(source, ['push']);

  const user = {
    ...readJson(f.userFile),
    justificativa: 'Revisão "sprint", ação',
    justificativasPorArquivo: { ['Projeto Ágil/' + java]: 'Ajuste do serviço\nIntegração #42; etapa 1' },
    operations: ['Criar operação, etapa 1'],
    repositories: ['Criar "repositório"'],
    tasks: ['Rito de revisão'],
    campoPersonalizado: { manter: true },
  };
  writeJson(f.userFile, user);

  const traceFile = path.join(f.home, 'git-trace.jsonl');
  const stdout = successful(f.launch('generateOF.js', [], { GIT_TRACE2_EVENT: traceFile }));
  assert.match(stdout, /GitHub · sessão ativa/);
  assert.match(stdout, /Projeto Ágil +main +Atualizado/);
  assert.match(stdout, /5 commits por fast-forward/);
  assert.match(stdout, /Atualizados 1 · Em dia 0 · Observações 0 · Falhas 0/);
  assert.deepEqual(f.authCommands(), [['auth', 'status', '--hostname', 'github.com', '--active']]);
  const commands = fs.readFileSync(traceFile, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    .filter(event => event.event === 'start' && event.argv[1] === '--no-pager')
    .map(event => event.argv.slice(2));
  assert.deepEqual(commands.map(args => args[0] === '-c' ? args[4] : args[0]), ['fetch', 'status', 'merge', 'log']);
  assert.ok(commands[0].includes('credential.https://github.com.helper=!gh auth git-credential'));
  assert.equal(f.git(repository, ['rev-parse', 'HEAD']), f.git(source, ['rev-parse', 'HEAD']));
  assert.match(stdout, /161 pts/);
  assert.match(stdout, /relatorio-git\.txt\r?\n\r?\n$/);

  const destination = path.join(f.output, 'MAIO-2026', 'of-2468');
  const delivery = fs.readFileSync(path.join(destination, 'of-2468.txt'), 'utf8');
  const firstHash = f.git(repository, ['rev-parse', '--short', startCommit]);
  const renameHash = f.git(repository, ['rev-parse', '--short', renameCommit]);
  const finalHash = f.git(repository, ['rev-parse', '--short', finalCommit]);
  assert.match(finalHash, /^[a-f0-9]{10}$/);
  assert.equal(delivery, [
    '5.10.10', `Projeto Ágil/src/Meu Serviço%231.java#${finalHash};Ajuste do serviço Integração #42; etapa 1`,
    '5.10.20', `Projeto Ágil/src/Novo.java#${renameHash};${user.justificativa}`,
    '5.10.18', `Projeto Ágil/src/of.spec.ts#${firstHash};${user.justificativa}`,
    '5.10.1', `Projeto Ágil/web/Visão geral.html#${firstHash};${user.justificativa}`,
    '5.10.7', `Projeto Ágil/config/regra.yml#${firstHash};${user.justificativa}`,
    '5.15.1', `Projeto Ágil/ops/rever & arquivar%3B rotina.sh#${firstHash};${user.justificativa}`,
    '5.15.3', `Projeto Ágil/src/processar.py#${finalHash};${user.justificativa}`,
    '',
  ].join('\n'));

  const report = fs.readFileSync(path.join(destination, 'relatorio-git.txt'), 'utf8');
  assert.match(report, /R100 {2}5\.10\.20/);
  assert.match(report, /sem item {2}Projeto Ágil\/data\/arquivo\.bin/);
  assert.doesNotMatch(report, /depois|outro\.js|\.env\.local/);

  assert.match(report, /Projeto Ágil · main · Atualizado/);
  assert.deepEqual(fs.readdirSync(destination).sort(), ['of-2468.txt', 'relatorio-git.txt']);
  assert.deepEqual(readJson(f.userFile), user);

  assert.match(successful(f.launch('estimateOF.js')), /161 pts/);
  assert.deepEqual(f.authCommands(), [
    ['auth', 'status', '--hostname', 'github.com', '--active'],
    ['auth', 'status', '--hostname', 'github.com', '--active'],
  ]);
  const saved = readJson(f.userFile);
  assert.equal(saved.points, '161');
  assert.equal(saved.files.length, 7);
  assert.deepEqual(saved.operations, user.operations);
  assert.deepEqual(saved.justificativasPorArquivo, user.justificativasPorArquivo);
  assert.deepEqual(saved.campoPersonalizado, user.campoPersonalizado);
});

test('atualizar preserva a árvore suja e generate usa as referências locais em caso de falha', t => {
  const f = fixture(t);
  f.configure();
  const { source, repository } = f.prepareRemote();
  const previous = f.git(repository, ['rev-parse', 'HEAD']);
  f.commit(source, midDate, 'Arquivo do remoto', { 'script.js': '42;' });
  f.git(source, ['push']);
  fs.writeFileSync(path.join(repository, 'nota local.txt'), 'rascunho');

  assert.match(successful(f.launch('updateRepositories.js')), /mudanças locais preservadas/);
  assert.equal(f.git(repository, ['rev-parse', 'HEAD']), previous);
  assert.equal(f.git(repository, ['rev-parse', 'origin/main']), f.git(source, ['rev-parse', 'HEAD']));

  const user = readJson(f.userFile);
  delete user.justificativa;
  writeJson(f.userFile, user);
  f.git(repository, ['remote', 'set-url', 'origin', path.join(f.home, 'origem indisponível.git')]);
  const result = f.launch('generateOF.js');

  assert.equal(result.status, 1);
  assert.match(result.stderr, /histórico disponível localmente/);
  assert.match(result.stdout, /Projeto Ágil +— +Falha/);
  assert.match(result.stdout, /Falhas 1/);
  assert.equal(readJson(f.userFile).justificativa, '');
  const hash = f.git(repository, ['rev-parse', '--short', 'origin/main']);
  assert.equal(fs.readFileSync(path.join(f.output, 'MAIO-2026', 'of-2468', 'of-2468.txt'), 'utf8'),
    `5.10.5\nProjeto Ágil/script.js#${hash};\n`);
  assert.equal(fs.readFileSync(path.join(repository, 'nota local.txt'), 'utf8'), 'rascunho');
});

test('gerações simultâneas preservam ambas as entregas e falhas deixam o último pacote íntegro', async t => {
  const f = fixture(t);
  f.configure({ repeatFiles: 'true' });
  const { repository, java } = f.prepareRemote();
  f.commit(repository, startDate, 'Altera uma vez', { [java]: 'class Servico { int a; }' });
  const firstHash = f.git(repository, ['rev-parse', '--short', 'HEAD']);
  f.commit(repository, midDate, 'Altera novamente', { [java]: 'class Servico { int a; int b; }' });

  const latestHash = f.git(repository, ['rev-parse', '--short', 'HEAD']);
  const args = f.launchArgs('generateOF.js', ['--sem-atualizar']);
  await Promise.all([
    execute(process.execPath, args, { env: f.env, cwd: f.home }),
    execute(process.execPath, args, { env: f.env, cwd: f.home }),
  ]);
  const month = path.join(f.output, 'MAIO-2026');
  assert.deepEqual(fs.readdirSync(month).sort(), ['of-2468', 'of-2468-2']);
  for (const dir of fs.readdirSync(month)) {
    assert.equal(fs.readFileSync(path.join(month, dir, 'of-2468.txt'), 'utf8'), [
      '5.10.10',
      `Projeto Ágil/src/Meu Serviço%231.java#${latestHash};`,
      `Projeto Ágil/src/Meu Serviço%231.java#${firstHash};`,
      '',
    ].join('\n'));
  }

  const broken = path.join(f.repositories, 'Checkout incompleto');
  fs.mkdirSync(broken);
  fs.writeFileSync(path.join(broken, '.git'), 'gitdir: ausente\n');
  const failed = f.launch('generateOF.js', ['--sem-atualizar']);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /análise do histórico Git ficou incompleta/);
  assert.deepEqual(f.authCommands(), []);
  assert.deepEqual(fs.readdirSync(month).sort(), ['of-2468', 'of-2468-2']);
});

test('período invertido é rejeitado antes de iniciar o Git', t => {
  const f = fixture(t);
  f.configure();
  writeJson(f.userFile, { ...readJson(f.userFile), choosenDate: '2026-06-01' });
  const result = f.launch('generateOF.js');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /choosenDate deve ser anterior ou igual/);
  assert.deepEqual(f.authCommands(), []);
  assert.doesNotMatch(result.stdout, /Atualização dos repositórios/);
});

test('o calendário desconta cada feriado útil uma vez ao atravessar o ano', () => {
  const { remainingBusinessDays } = require('../modules/holiday');
  const user = { start: new Date(2026, 11, 24), end: new Date(2027, 0, 4) };
  const now = new Date(2026, 11, 24);
  const settings = { yourCountry: 'BR', yourState: '', yourCity: '' };
  const remaining = remainingBusinessDays(user, settings, now);
  assert.equal(remaining.count, 6);
  assert.deepEqual(remaining.holidays.map(day => day.name), ['Natal', 'Ano Novo']);
});

test('estimate abre o login do GitHub e verifica a nova sessão antes de calcular', t => {
  const f = fixture(t);
  f.configure();
  f.prepareRemote();
  const result = f.launch('estimateOF.js', [], { OF_TEST_AUTH_MODE: 'login' });
  assert.match(successful(result), /Conclua o login no navegador.*GitHub · sessão ativa.*Estimativa de OF/s);
  assert.deepEqual(f.authCommands(), [
    ['auth', 'status', '--hostname', 'github.com', '--active'],
    ['auth', 'login', '--hostname', 'github.com', '--web'],
    ['auth', 'status', '--hostname', 'github.com', '--active'],
  ]);
});

test('generate interrompe antes de atualizar se o login for cancelado', t => {
  const f = fixture(t);
  f.configure();
  f.prepareRemote();
  const result = f.launch('generateOF.js', [], { OF_TEST_AUTH_MODE: 'cancelled' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /O login do GitHub foi interrompido ou falhou/);
  assert.deepEqual(f.authCommands(), [
    ['auth', 'status', '--hostname', 'github.com', '--active'],
    ['auth', 'login', '--hostname', 'github.com', '--web'],
  ]);
  assert.doesNotMatch(result.stdout, /Atualização dos repositórios/);
  assert.equal(fs.existsSync(f.output), false);
});

test('estimate continua compatível com versões do gh anteriores a --active', t => {
  const f = fixture(t);
  f.configure();
  f.prepareRemote();
  const user = readJson(f.userFile);
  delete user.autorGit;
  writeJson(f.userFile, { ...user, chave: 'DEV.OF+42' });
  assert.match(successful(f.launch('estimateOF.js', [], { OF_TEST_AUTH_MODE: 'legacy' })), /GitHub · sessão ativa/);
  assert.deepEqual(f.authCommands(), [
    ['auth', 'status', '--hostname', 'github.com', '--active'],
    ['auth', 'status', '--hostname', 'github.com'],
  ]);
});

test('estimate offline usa as referências locais quando o GitHub está inacessível', t => {
  const f = fixture(t);
  f.configure();
  f.prepareRemote();
  const env = { OF_TEST_AUTH_MODE: 'network' };
  const failed = f.launch('estimateOF.js', [], env);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Não foi possível verificar a sessão/);
  assert.match(successful(f.launch('estimateOF.js', ['--offline'], env)), /Estimativa de OF/);
  assert.deepEqual(f.authCommands(), [
    ['auth', 'status', '--hostname', 'github.com', '--active'],
  ]);
});

test('atualizador resume repositórios em dia e preserva branches divergentes', t => {
  const f = fixture(t);
  f.configure({ concurrency: 2 });
  const { source, repository } = f.prepareRemote();
  f.commit(repository, midDate, 'Commit local', { 'local.js': 'true;' });
  const localCommit = f.git(repository, ['rev-parse', 'HEAD']);
  f.commit(source, midDate, 'Commit remoto', { 'remoto.js': 'true;' });
  f.git(source, ['push']);
  const upstream = f.git(source, ['remote', 'get-url', 'origin']);
  f.git(f.home, ['clone', upstream, path.join(f.repositories, 'Projeto em dia')]);

  const output = successful(f.launch('updateRepositories.js'));
  assert.match(output, /2 repositórios · 2 em paralelo/);
  assert.match(output, /Projeto Ágil +main +Branches divergentes/);
  assert.match(output, /1 commit à frente · 1 commit atrás/);
  assert.match(output, /Projeto em dia +main +Em dia/);
  assert.match(output, /Atualizados 0 · Em dia 1 · Observações 1 · Falhas 0/);
  assert.equal(f.git(repository, ['rev-parse', 'HEAD']), localCommit);
  assert.equal(f.git(repository, ['rev-parse', 'origin/main']), f.git(source, ['rev-parse', 'HEAD']));
});