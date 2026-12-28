const { remainingBusinessDays } = require('./holiday');

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('pt-BR');
const calendarDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });

function cleanText(value) {
  return String(value).replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g, ' ').trim();
}

function periodText(user) {
  return `${date.format(user.start)} a ${date.format(user.end)}`;
}

function itemName(item) {
  return item.name.trim().replaceAll('_', ' ');
}

function printUpdates(results) {
  let failed = 0;
  for (const result of results) {
    const name = cleanText(result.repository.name);
    if (result.error) {
      failed++;
      console.warn(`  ! ${name} · ${cleanText(result.error)}`);
    } else {
      console.log(`  ${name} · ${result.status}`);
    }
  }
  return failed;
}

function printSummary(title, summary, user, settings) {
  console.log(`\n${title}  ·  ${periodText(user)}`);
  const author = [settings.yourName, user.author].filter(Boolean).map(cleanText).join(' · ');
  console.log(author);
  console.log(`${summary.projects.length} repositório(s)  ·  ${summary.fileCount} arquivo(s) pontuado(s)`
    + (summary.others ? `  ·  ${summary.others} sem item do guia` : ''));

  if (summary.groups.length) {
    console.log('\nItem do guia     Qtd.       Pontos   Atividade');
    for (const { item, count } of summary.groups) {
      const points = decimal.format(item.value * count);
      console.log(`${item.code.padEnd(13)} ${String(count).padStart(7)} ${points.padStart(12)}   ${itemName(item)}`);
    }
  }
  const goal = settings.metaPoints > 0 ? `  ·  Meta de ${decimal.format(settings.metaPoints)} pts` : '';
  console.log(`\nTotal  ${decimal.format(summary.points)} pts${goal}`);
}

function printEstimateProgress(user, settings, summary, currentFiles) {
  const previousPoints = Number(user.data.points) || 0;
  const change = summary.points - previousPoints;
  if (change) console.log(`Variação desde a última estimativa  ${change > 0 ? '+' : ''}${decimal.format(change)} pts`);

  const previousFiles = new Set(Array.isArray(user.data.files) ? user.data.files : []);
  const added = [...new Set(currentFiles)].filter(file => !previousFiles.has(file));
  if (added.length) {
    console.log(`\nNovos arquivos pontuados  ${added.length}`);
    for (const file of added.slice(0, 10)) console.log(`  ${cleanText(file)}`);
    if (added.length > 10) console.log(`  Mais ${added.length - 10} arquivo(s)`);
  }

  const remaining = remainingBusinessDays(user, settings);
  console.log(`Dias úteis restantes  ${remaining.count}`);
  if (remaining.holidays.length) {
    const upcoming = remaining.holidays.slice(0, 5).map(day =>
      `${calendarDate.format(day.date)} ${day.name}`).join(' · ');
    console.log(`Calendário de referência  ${upcoming}`);
  }
}

function runCli(main) {
  main(process.argv.slice(2)).then(code => {
    if (code) process.exitCode = code;
  }).catch(error => {
    for (const line of error.message.split('\n')) console.error(`! ${cleanText(line)}`);
    process.exitCode = 1;
  });
}

module.exports = { cleanText, itemName, periodText, printUpdates, printSummary, printEstimateProgress, runCli };
