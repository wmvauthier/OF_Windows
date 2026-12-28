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

function fixture(t) {
  const home = fs.mkdtempSync(path.join(root, '.teste-of-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const project = path.join(home, 'Fonte da OF');
  fs.mkdirSync(project);

  for (const entry of [
    'config', 'modules', 'generateOF.js', 'estimateOF.js', 'updateRepositories.js',
    'user.example.json', 'SimuladorBase.xlsx',
  ]) {
    fs.cpSync(path.join(root, entry), path.join(project, entry), { recursive: true });
  }
  const repositories = path.join(home, 'Repositórios Git');
  fs.mkdirSync(repositories);
  fs.mkdirSync(path.join(repositories, 'pasta comum'));
  const output = path.join(home, 'saída');
  const userFile = path.join(project, 'user.json');
  const configFile = path.join(project, 'config', 'userConfig.json');
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, 'gitconfig'),
    GIT_AUTHOR_NAME: 'Equipe OF',
    GIT_AUTHOR_EMAIL: 'Dev.Of+42@example.org',
    GIT_COMMITTER_NAME: 'Equipe OF',
    GIT_COMMITTER_EMAIL: 'Dev.Of+42@example.org',
    TZ: 'America/Recife',
  };

  const launch = (script, args = [], extraEnv = {}) => spawnSync(process.execPath, [path.join(project, script), ...args], {
    cwd: home, encoding: 'utf8', env: { ...env, ...extraEnv },
  });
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
      ...readJson(userFile), numeroOF: '2468', chave: 'DEV.OF+42',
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

  return { home, project, repositories, configFile, userFile, output, env, git, commit, configure, prepareRemote, launch };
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

test('generate atualiza o checkout, respeita o período e gera o TXT e a planilha', async t => {
  const f = fixture(t);
  f.configure();
  const { source, repository, java } = f.prepareRemote();
  const beforeTemplate = fs.readFileSync(path.join(f.project, 'SimuladorBase.xlsx'));

  f.commit(source, startDate, 'Primeiro segundo do período', {
    [java]: 'class Servico { int valor; }',
    'web/Visão geral.html': '<p>Olá</p>',
    'src/of.spec.ts': '42;',
    'ops/rever & arquivar.sh': 'echo Arquivar\n',
    'config/regra.yml': 'ativo: true\n',
    'data/arquivo.bin': 'Exemplo',
    '.env.local': 'EXEMPLO=1',
  });
  f.commit(source, midDate, 'Outro autor', { 'outro.js': '0;' }, 'DevXOf42@example.org');

  f.git(source, ['mv', 'src/Antigo.java', 'src/Novo.java']);
  f.commit(source, midDate, 'Renomeia classe', {});
  f.commit(source, endDate, 'Último segundo do período', {
    [java]: 'class Servico { int valor = 42; }',
    'src/processar.py': 'print(42)\n',
  });
  f.commit(source, '2026-06-01T00:00:00-03:00', 'Dia seguinte', { 'depois.ts': '42;' });
  f.git(source, ['push']);

  const user = {
    ...readJson(f.userFile),
    justificativa: 'Revisão "sprint", ação',
    justificativasPorArquivo: { ['Projeto Ágil/' + java]: 'Ajuste do serviço\nIntegração #42' },
    operations: ['Criar operação, etapa 1'],
    repositories: ['Criar "repositório"'],
    tasks: ['Rito de revisão'],
    campoPersonalizado: { manter: true },
  };
  writeJson(f.userFile, user);

  const traceFile = path.join(f.home, 'git-trace.jsonl');
  const stdout = successful(f.launch('generateOF.js', [], { GIT_TRACE2_EVENT: traceFile }));
  assert.match(stdout, /branch atualizado por fast-forward/);
  const commands = fs.readFileSync(traceFile, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    .filter(event => event.event === 'start' && event.argv[1] === '--no-pager')
    .map(event => event.argv[2]);
  assert.deepEqual(commands, ['fetch', 'status', 'merge', 'log']);
  assert.equal(f.git(repository, ['rev-parse', 'HEAD']), f.git(source, ['rev-parse', 'HEAD']));
  assert.match(stdout, /161 pts/);

  const destination = path.join(f.output, 'MAIO-2026', 'of-2468');
  const delivery = fs.readFileSync(path.join(destination, 'of-2468.txt'), 'utf8');
  assert.equal(delivery, [
    '5.10.10', 'Projeto Ágil/src/Meu Serviço%231.java#Ajuste do serviço Integração #42',
    '5.10.20', 'Projeto Ágil/src/Novo.java#Revisão "sprint", ação',
    '5.10.18', 'Projeto Ágil/src/of.spec.ts#Revisão "sprint", ação',
    '5.10.1', 'Projeto Ágil/web/Visão geral.html#Revisão "sprint", ação',
    '5.10.7', 'Projeto Ágil/config/regra.yml#Revisão "sprint", ação',
    '5.15.1', 'Projeto Ágil/ops/rever & arquivar.sh#Revisão "sprint", ação',
    '5.15.3', 'Projeto Ágil/src/processar.py#Revisão "sprint", ação',
    '',
  ].join('\n'));

  const report = fs.readFileSync(path.join(destination, 'relatorio-git.txt'), 'utf8');
  assert.match(report, /R100 {2}5\.10\.20/);
  assert.match(report, /sem item {2}Projeto Ágil\/data\/arquivo\.bin/);
  assert.doesNotMatch(report, /depois|outro\.js|\.env\.local/);

  const Excel = require('exceljs');
  const workbook = new Excel.Workbook();
  await workbook.xlsx.readFile(path.join(destination, 'SimuladorBase2.xlsx'));
  const worksheet = workbook.getWorksheet('Orçamento');
  assert.equal(worksheet.getCell('K4').value, 1);
  assert.match(worksheet.getCell('L4').value, /Projeto Ágil\/src\/Meu Serviço#1\.java#[0-9a-f]+$/);
  assert.equal(worksheet.getCell('B4').value, '5.10.10');
  assert.equal(worksheet.getCell('M4').value, 3.5);
  assert.match(worksheet.getCell('N4').formula, /K4\*M4/);
  assert.equal(worksheet.getCell('N4').result, 3.5);
  assert.equal(worksheet.getCell('N54').result, 161);
  assert.equal(worksheet.getCell('B8').value, '5.10.7');
  assert.ok(workbook.getWorksheet('Banco de Dados'));
  assert.deepEqual(fs.readFileSync(path.join(f.project, 'SimuladorBase.xlsx')), beforeTemplate);
  assert.deepEqual(readJson(f.userFile), user);

  assert.match(successful(f.launch('estimateOF.js')), /161 pts/);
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
  const result = f.launch('generateOF.js', ['--sem-planilha']);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /histórico disponível localmente/);
  assert.equal(readJson(f.userFile).justificativa, '');
  assert.equal(fs.readFileSync(path.join(f.output, 'MAIO-2026', 'of-2468', 'of-2468.txt'), 'utf8'),
    '5.10.5\nProjeto Ágil/script.js#\n');
  assert.equal(fs.readFileSync(path.join(repository, 'nota local.txt'), 'utf8'), 'rascunho');
});

test('gerações simultâneas preservam ambas as entregas e falhas deixam o último pacote íntegro', async t => {
  const f = fixture(t);
  f.configure({ repeatFiles: 'true' });
  const { repository, java } = f.prepareRemote();
  f.commit(repository, startDate, 'Altera uma vez', { [java]: 'class Servico { int a; }' });
  f.commit(repository, midDate, 'Altera novamente', { [java]: 'class Servico { int a; int b; }' });

  const args = [path.join(f.project, 'generateOF.js'), '--sem-atualizar', '--sem-planilha'];
  await Promise.all([
    execute(process.execPath, args, { env: f.env, cwd: f.home }),
    execute(process.execPath, args, { env: f.env, cwd: f.home }),
  ]);
  const month = path.join(f.output, 'MAIO-2026');
  assert.deepEqual(fs.readdirSync(month).sort(), ['of-2468', 'of-2468-2']);
  for (const dir of fs.readdirSync(month)) {
    assert.equal(fs.readFileSync(path.join(month, dir, 'of-2468.txt'), 'utf8'), [
      '5.10.10', 'Projeto Ágil/src/Meu Serviço%231.java#', 'Projeto Ágil/src/Meu Serviço%231.java#', '',
    ].join('\n'));
  }

  writeJson(f.configFile, { ...readJson(f.configFile), baseSheet: 'Inexistente' });
  const failed = f.launch('generateOF.js', ['--sem-atualizar']);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /aba Inexistente/);
  assert.deepEqual(fs.readdirSync(month).sort(), ['of-2468', 'of-2468-2']);
});

test('período invertido é rejeitado antes de iniciar o Git', t => {
  const f = fixture(t);
  f.configure();
  writeJson(f.userFile, { ...readJson(f.userFile), choosenDate: '2026-06-01' });
  const result = f.launch('generateOF.js', ['--sem-planilha']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /choosenDate deve ser anterior ou igual/);
  assert.doesNotMatch(result.stdout, /Atualizando/);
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
