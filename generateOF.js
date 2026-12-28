const { findRepositories } = require('./modules/git');
const { verifyGitHubSession } = require('./modules/githubAuth');
const { analyzeRepositories } = require('./modules/analysis');
const { loadSettings, loadUser, saveUserState } = require('./modules/settings');
const { writeReports } = require('./modules/reports');
const { printActivity, printGeneratedFiles, printSummary, printWarning, runCli } = require('./modules/terminalReport');
const { updateRepositories } = require('./updateRepositories');

async function main(args) {
  if (args.includes('--help')) {
    console.log([
      'npm run generate [-- --sem-atualizar]',
      '',
      'Verifica a sessão do GitHub, atualiza os repositórios e gera o TXT da OF e o relatório Git.',
      '  --sem-atualizar   Usa o histórico local sem acesso ao GitHub.',
    ].join('\n'));
    return;
  }
  const invalid = args.find(arg => arg !== '--sem-atualizar');
  if (invalid) throw new Error(`Opção desconhecida ${invalid}`);

  const settings = await loadSettings();
  const user = await loadUser(settings, { requireNumber: true });
  const offline = args.includes('--sem-atualizar');
  if (!offline) await verifyGitHubSession();

  const repositories = await findRepositories(settings);
  if (typeof user.data.justificativa !== 'string') await saveUserState(user);

  let updates = [];
  let failed = 0;
  if (!offline) {
    ({ updates, failed } = await updateRepositories(repositories, settings.concurrency));
    if (failed) printWarning('O histórico disponível localmente será usado nos repositórios com falha de atualização.');
  }

  printActivity(`Analisando o histórico Git para a OF ${user.numeroOF}…`);
  const summary = await analyzeRepositories(repositories, settings, user);
  const files = await writeReports(summary, user, settings, updates);
  printSummary(`OF ${user.numeroOF}`, summary, user, settings);
  printGeneratedFiles(files);
  if (!summary.fileCount) printActivity('O TXT da OF está vazio porque nenhum arquivo recebeu um item do guia.');
  return failed ? 1 : 0;
}

if (require.main === module) runCli(main);
