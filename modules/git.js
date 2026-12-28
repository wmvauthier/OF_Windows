const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

async function mapLimited(items, concurrency, action) {
  const results = new Array(items.length);
  let next = 0;

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await action(items[index]);
    }
  }));
  return results;
}

async function findRepositories(settings) {
  const root = settings.directory;
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch (error) {
    throw new Error(`Não foi possível abrir a pasta de repositórios ${root} (${error.code}).`);
  }

  const candidates = [{ name: path.basename(root), path: root }];
  for (const entry of entries) {
    if (entry.name !== '.git' && (entry.isDirectory() || entry.isSymbolicLink())) {
      candidates.push({ name: entry.name, path: path.join(root, entry.name) });
    }
  }

  const checked = await mapLimited(candidates, settings.concurrency, async repository => {
    try {
      const marker = await fs.stat(path.join(repository.path, '.git'));
      if (marker.isDirectory() || marker.isFile()) {
        return { ...repository, realPath: await fs.realpath(repository.path) };
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
        throw new Error(`Não foi possível verificar o repositório ${repository.name} (${error.code}).`);
      }
    }
    return null;
  });

  const distinct = new Map();
  const names = new Set();
  for (const repository of checked.filter(Boolean).sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))) {
    if (distinct.has(repository.realPath)) continue;
    if (names.has(repository.name)) {
      throw new Error(`Há dois repositórios com o nome ${repository.name}. Use nomes distintos.`);
    }
    distinct.set(repository.realPath, repository);
    names.add(repository.name);
  }
  if (!distinct.size) throw new Error(`Nenhum repositório Git foi encontrado em ${root}.`);
  return [...distinct.values()];
}

async function drain(stream) {
  for await (const chunk of stream) {
    // Consome a saída de comandos que só precisam retornar o código de saída.
  }
}

async function runGit(repository, args, read = drain) {
  const env = {
    ...process.env,
    LC_ALL: 'C',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_TERMINAL_PROMPT: process.env.GIT_TERMINAL_PROMPT ?? '0',
  };
  for (const key of [
    'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE',
  ]) {
    delete env[key];
  }
  const authOptions = args[0] === 'fetch' ? [
    '-c', 'credential.https://github.com.helper=',
    '-c', 'credential.https://github.com.helper=!gh auth git-credential',
  ] : [];
  const child = spawn('git', ['--no-pager', ...authOptions, ...args], {
    cwd: repository.path,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env,
  });

  const status = new Promise(resolve => {
    child.once('error', error => resolve({ error }));
    child.once('close', (code, signal) => resolve({ code, signal }));
  });

  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => {
    stderr += chunk.slice(0, 4096 - stderr.length);
  });

  let output;
  try {
    output = await read(child.stdout);
  } catch (error) {
    child.kill();
    await status;
    throw error;
  }

  const { code, signal, error } = await status;
  if (error?.code === 'ENOENT') throw new Error('Git não está disponível no PATH.');
  if (error) throw error;
  if (code !== 0) {
    const detail = stderr.replace(/\b(?:https?|ssh|git|ftp):\/\/[^\s'"]+/gi, '[URL do remoto]')
      .split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 2).join(' ');
    const context = signal ? `sinal ${signal}` : `código ${code}`;
    throw new Error(`git ${args[0]} (${context})${detail ? ' · ' + detail : ''}`);
  }
  return output;
}

async function* nulFields(stream) {
  stream.setEncoding('utf8');
  let remaining = '';
  for await (const chunk of stream) {
    const data = remaining + chunk;
    let start = 0;
    let delimiter = data.indexOf('\0');
    while (delimiter !== -1) {
      yield data.slice(start, delimiter);
      start = delimiter + 1;
      delimiter = data.indexOf('\0', start);
    }
    remaining = data.slice(start);
  }
  if (remaining) yield remaining;
}

module.exports = { findRepositories, mapLimited, nulFields, runGit };
