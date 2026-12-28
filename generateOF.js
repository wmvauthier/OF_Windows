const fs = require('node:fs/promises');
const { findRepositories } = require('./modules/git');
const { analyzeRepositories } = require('./modules/analysis');
const { loadSettings, loadUser, saveUserState, spreadsheetSettings } = require('./modules/settings');
const { writeReports } = require('./modules/reports');
const { cleanText, printSummary, printUpdates, runCli } = require('./modules/terminalReport');
const { updateRepositories } = require('./updateRepositories');

async function main(args) {
  if (args.includes('--help')) {
    console.log([
      'npm run generate [-- --sem-atualizar --sem-planilha]',
      '',
      'Atualiza os repositórios e gera o TXT da OF, o relatório Git e a planilha.',
      '  --sem-atualizar   Usa as referências Git que já estão disponíveis localmente.',
      '  --sem-planilha    Gera o TXT da OF e o relatório Git.',
    ].join('\n'));
    return;
  }
  const invalid = args.find(arg => arg !== '--sem-atualizar' && arg !== '--sem-planilha');
  if (invalid) throw new Error(`Opção desconhecida ${invalid}`);

  const settings = await loadSettings();
  const user = await loadUser(settings, { requireNumber: true });
  const spreadsheet = args.includes('--sem-planilha') ? null : spreadsheetSettings(settings);
  if (spreadsheet) {
    try {
      await fs.access(spreadsheet.template);
    } catch (error) {
      throw new Error(`Não foi possível abrir a planilha-base ${spreadsheet.template} (${error.code}).`);
    }
  }

  const repositories = await findRepositories(settings);
  if (typeof user.data.justificativa !== 'string') await saveUserState(user);

  let updates = [];
  let updateFailures = 0;
  if (!args.includes('--sem-atualizar')) {
    console.log(`Atualizando ${repositories.length} repositório(s) Git…`);
    updates = await updateRepositories(repositories, settings.concurrency);
    updateFailures = printUpdates(updates);
    if (updateFailures) console.warn('O histórico disponível localmente será usado nos repositórios com falha de atualização.');
  }

  console.log(`\nAnalisando o histórico Git para a OF ${user.numeroOF}…`);
  const summary = await analyzeRepositories(repositories, settings, user);
  const files = await writeReports(summary, user, settings, updates, spreadsheet);
  printSummary(`OF ${user.numeroOF}`, summary, user, settings);
  console.log('\nArquivos gerados');
  for (const file of files) console.log(`  ${cleanText(file)}`);
  if (!summary.fileCount) console.log('O TXT da OF está vazio porque nenhum arquivo recebeu um item do guia.');
  return updateFailures ? 1 : 0;
}

if (require.main === module) runCli(main);
