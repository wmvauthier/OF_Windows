const fs = require('node:fs/promises');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');

async function readJson(file) {
  let source;
  try {
    source = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Arquivo ${path.relative(projectRoot, file)} ausente. Execute npm run configurar.`);
    }
    throw error;
  }

  let data;
  try {
    data = JSON.parse(source.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`O JSON em ${path.relative(projectRoot, file)} é inválido.`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${path.relative(projectRoot, file)} deve conter um objeto JSON.`);
  }
  return { file, source, data };
}

function textField(value, field, fallback = '') {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string') throw new Error(`${field} deve ser um texto.`);
  return value;
}

function dateField(value, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Informe ${field} no formato AAAA-MM-DD em user.json.`);
  }
  const date = new Date(`${value}T00:00:00`);
  const [year, month, day] = value.split('-').map(Number);
  if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) {
    throw new Error(`${field} contém uma data inválida.`);
  }
  return date;
}

function activitiesField(value, field) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some(entry => typeof entry !== 'string' && !Number.isFinite(entry))) {
    throw new Error(`${field} deve ser uma lista de textos ou números em user.json.`);
  }
  return value.map(entry => String(entry).trim()).filter(Boolean);
}

async function loadSettings() {
  const { data } = await readJson(path.join(projectRoot, 'config', 'userConfig.json'));
  const configuredDirectory = textField(data.directory, 'directory').trim();
  if (!configuredDirectory) throw new Error('Informe directory em config/userConfig.json.');

  const concurrency = data.concurrency ?? 4;
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) {
    throw new Error('concurrency deve ser um número inteiro entre 1 e 16.');
  }

  const repeatFiles = data.repeatFiles ?? false;
  if (![true, false, 'true', 'false'].includes(repeatFiles)) {
    throw new Error('repeatFiles deve ser true ou false.');
  }

  const metaPoints = Number(data.metaPoints);
  return {
    ...data,
    directory: path.resolve(projectRoot, configuredDirectory),
    directoryOF: path.resolve(projectRoot, textField(data.directoryOF, 'directoryOF').trim() || '.'),
    yourName: textField(data.yourName, 'yourName').trim(),
    yourKey: textField(data.yourKey, 'yourKey').trim(),
    yourCountry: textField(data.yourCountry, 'yourCountry', 'BR').trim().toUpperCase(),
    yourState: textField(data.yourState, 'yourState').trim().toUpperCase(),
    yourCity: textField(data.yourCity, 'yourCity').trim(),
    metaPoints: Number.isFinite(metaPoints) ? metaPoints : 0,
    repeatFiles: repeatFiles === true || repeatFiles === 'true',
    concurrency,
  };
}

async function loadUser(settings, { requireNumber = false } = {}) {
  const snapshot = await readJson(path.join(projectRoot, 'user.json'));
  const { data } = snapshot;
  const start = dateField(data.choosenDate, 'choosenDate');
  const end = dateField(data.otherDate, 'otherDate');
  if (start > end) throw new Error('choosenDate deve ser anterior ou igual a otherDate.');
  end.setHours(23, 59, 59, 999);

  const author = settings.yourKey || textField(data.chave, 'chave').trim();
  if (!author || /[\r\n\0]/.test(author)) {
    throw new Error('Informe a chave ou o e-mail do autor em yourKey ou em chave.');
  }

  const numeroOF = typeof data.numeroOF === 'number' || typeof data.numeroOF === 'string'
    ? String(data.numeroOF).trim()
    : '';

  if (requireNumber && (!/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,79}$/u.test(numeroOF) || numeroOF.endsWith('.'))) {
    throw new Error('Informe numeroOF em user.json usando letras, números, ponto, hífen ou sublinhado.');
  }

  const justificativa = textField(data.justificativa, 'justificativa');
  const justificativasPorArquivo = data.justificativasPorArquivo ?? {};
  if (typeof justificativasPorArquivo !== 'object' || Array.isArray(justificativasPorArquivo)
    || Object.values(justificativasPorArquivo).some(value => typeof value !== 'string')) {
    throw new Error('justificativasPorArquivo deve associar cada caminho a um texto.');
  }

  return {
    ...snapshot,
    author,
    numeroOF,
    start,
    end,
    justificativa,
    justificativasPorArquivo,
    operations: activitiesField(data.operations, 'operations'),
    repositories: activitiesField(data.repositories, 'repositories'),
    tasks: activitiesField(data.tasks, 'tasks'),
  };
}

function spreadsheetSettings(settings) {
  const template = path.resolve(projectRoot, textField(settings.baseXLS, 'baseXLS').trim() || 'SimuladorBase.xlsx');
  const sheet = textField(settings.baseSheet, 'baseSheet').trim() || 'Orçamento';
  const name = textField(settings.hermesXLS, 'hermesXLS').trim() || 'SimuladorBase2.xlsx';
  if (!/^[^<>:"/\\|?*\u0000-\u001F]+\.xlsx$/i.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name)) {
    throw new Error('hermesXLS deve ser um nome de arquivo .xlsx válido.');
  }
  return { template, sheet, name };
}

async function saveUserState(user, changes = {}) {
  const data = { ...user.data, justificativa: user.justificativa, ...changes };
  const formatted = JSON.stringify(data, null, 2) + '\n';
  if (formatted === user.source) return;

  const staging = await fs.mkdtemp(path.join(projectRoot, '.of-config-'));
  try {
    const staged = path.join(staging, 'user.json');
    const { mode } = await fs.stat(user.file);
    await fs.writeFile(staged, formatted, { encoding: 'utf8', mode: mode & 0o777 });
    if (await fs.readFile(user.file, 'utf8') !== user.source) {
      throw new Error('user.json foi alterado durante a execução. Execute o comando novamente para aplicar as mudanças.');
    }
    await fs.rename(staged, user.file);
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}

module.exports = { loadSettings, loadUser, saveUserState, spreadsheetSettings };
