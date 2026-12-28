const path = require('node:path').posix;
const { points } = require('./pointsList.json');

const items = points.filter(item => item.code);
const byCode = new Map(items.map(item => [item.code, item]));
const sourceCodes = new Map();
const types = [
  [['.java'], '5.10.9', '5.10.10'],
  [['.js', '.jsx', '.ts', '.tsx'], '5.10.5', '5.10.6'],
  [['.html', '.xhtml'], '5.10.1', '5.10.2'],
  [['.css', '.scss'], '5.10.3', '5.10.4'],
  [['.xml', '.yaml', '.yml', '.properties', '.json', '.iml', '.ipynb'], '5.10.7', '5.10.8'],
  [['.sh', '.bash', '.ps1', '.psm1', '.bat', '.cmd'], '5.15.1', '5.15.2'],
  [['.sql', '.sqlite'], '4.7.5', '4.7.5'],
  [['.py'], '5.15.3', '5.15.4'],
];
for (const [extensions, added, modified] of types) {
  for (const extension of extensions) sourceCodes.set(extension, { A: added, M: modified });
}

const ignoredNames = new Set([
  'node_modules', 'www', 'target', 'venv', '.venv', '__pycache__',
  'jacoco', 'coverage', 'wrapper', '.gitignore', '.gitkeep', 'mvnw', 'mvnw.cmd',
  '.classpath', '.project', '.settings', '.dockerignore', '.bbdev', '.idea',
  'webcontent', 'package-lock.json', '.vscode', '.editorconfig', '.ds_store',
]);
const ignoredExtensions = new Set(['.md', '.csv']);
const testExtensions = new Set(['.java', '.js', '.jsx', '.ts', '.tsx', '.py']);

function isIgnored(filename) {
  return ignoredExtensions.has(path.extname(filename).toLowerCase())
    || filename.toLowerCase().split('/').some(part => ignoredNames.has(part) || /^\.env(?:\.|$)/.test(part));
}

function isTestFile(filename, extension) {
  const base = path.basename(filename).slice(0, -extension.length);
  return /(?:^|\/)(?:tests?|__tests__)(?:\/|$)/i.test(filename)
    || /(?:^|[._-])(?:test|tests|spec)(?:$|[._-])/i.test(base)
    || (extension === '.java' && /(?:^Test[A-Z]|Test(?:s|Case)?$)/.test(base));
}

function classify(filename, status) {
  const extension = path.extname(filename).toLowerCase();
  if ((status === 'D' || status === 'R') && extension === '.java') return byCode.get('5.10.20');
  if (status !== 'A' && status !== 'M') return undefined;
  if (testExtensions.has(extension) && isTestFile(filename, extension)) return byCode.get('5.10.18');

  const base = path.basename(filename).toLowerCase();
  const configFile = /(?:^|\.)(?:dockerfile|jenkinsfile)(?:\.|$)/.test(base) || /\.ya?ml\.minimal$/.test(base);
  const key = configFile ? '.yaml' : extension;
  return byCode.get(sourceCodes.get(key)?.[status]);
}

function manualActivities(user) {
  return new Map([
    ['5.17.6', user.tasks],
    ['5.17.7', user.tasks],
    ['5.17.8', user.tasks],
    ['5.23.15', user.operations],
    ['5.19.4', user.repositories],
  ]);
}

module.exports = { items, classify, isIgnored, manualActivities };
