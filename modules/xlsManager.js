function historyCell(lines) {
  const max = 32767;
  const notice = 'Consulte o relatório Git para a lista completa.';
  let length = 0;
  for (const [index, line] of lines.entries()) {
    length += line.length + 1;
    if (length > max - notice.length) return [...lines.slice(0, index), notice].join('\n');
  }
  return lines.join('\n');
}

function cacheFormulaResult(cell, result) {
  if (cell.formula) cell.value = { formula: cell.formula, result };
}

async function writeSpreadsheet(destination, config, summary) {
  const Excel = require('exceljs');
  const workbook = new Excel.Workbook();
  await workbook.xlsx.readFile(config.template);
  const worksheet = workbook.getWorksheet(config.sheet);
  if (!worksheet) throw new Error(`A aba ${config.sheet} não existe em ${config.template}.`);

  const columns = [3, 4, 5, 7, 8, 11, 12];
  for (let rowNumber = 4; rowNumber <= 53; rowNumber++) {
    const row = worksheet.getRow(rowNumber);
    for (const column of columns) row.getCell(column).value = null;
    for (const column of ['B', 'F', 'I', 'J', 'M']) cacheFormulaResult(row.getCell(column), '');
    cacheFormulaResult(row.getCell('N'), 0);
  }

  for (const [index, group] of summary.groups.entries()) {
    const row = worksheet.getRow(4 + index);
    const history = group.files.map(file => `${file.path.replace(/[\u0000-\u001F\u007F]/g, ' ')}#${file.commit.hash}`);
    const activities = group.activities.map(value => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' '));
    const values = [...group.item.options, group.count, historyCell([...history, ...activities])];
    for (const [position, column] of columns.entries()) row.getCell(column).value = values[position];
    row.getCell('B').value = group.item.code;
    row.getCell('M').value = group.item.value;
    const rowTotal = row.getCell('N');
    rowTotal.value = {
      formula: rowTotal.formula || ('K' + row.number + '*M' + row.number),
      result: group.item.value * group.count,
    };
  }

  cacheFormulaResult(worksheet.getCell('N54'), summary.points);
  workbook.calcProperties.fullCalcOnLoad = true;
  await workbook.xlsx.writeFile(destination);
}

module.exports = { writeSpreadsheet };
