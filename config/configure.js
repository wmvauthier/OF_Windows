const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const { runCli } = require('../modules/terminalReport');

async function configure(args) {
  if (args.includes('--help')) {
    console.log('npm run configurar\nCria os arquivos locais de configuração a partir dos exemplos.');
    return;
  }
  if (args.length) throw new Error(`Opção desconhecida ${args[0]}`);

  const root = path.resolve(__dirname, '..');
  const files = [
    ['config/userConfig.example.json', 'config/userConfig.json'],
    ['user.example.json', 'user.json'],
  ];
  for (const [source, target] of files) {
    try {
      await fs.copyFile(path.join(root, source), path.join(root, target), constants.COPYFILE_EXCL);
      console.log(`Criado · ${target}`);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      console.log(`Já existe · ${target}`);
    }
  }
  console.log('Preencha os dois arquivos antes de rodar npm run generate.');
}

if (require.main === module) runCli(configure);
