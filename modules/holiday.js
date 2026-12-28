const dayMs = 86400000;

function utcDay(year, month, day) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getTime() / dayMs;
}

function localDay(date) {
  return utcDay(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function weekday(day) {
  return new Date(day * dayMs).getUTCDay();
}

function businessDays(start, end) {
  if (start > end) return 0;
  const length = end - start + 1;
  let count = Math.floor(length / 7) * 5;
  for (let offset = 0; offset < length % 7; offset++) {
    const day = weekday(start + offset);
    if (day > 0 && day < 6) count++;
  }
  return count;
}

function easterDay(year) {
  const century = Math.floor(year / 100);
  const goldenNumber = year % 19;
  const correction = Math.floor((century - 17) / 25);
  let epact = (century - Math.floor(century / 4) - Math.floor((century - correction) / 3) + 19 * goldenNumber + 15) % 30;
  epact -= Math.floor(epact / 28) * (1 - Math.floor(epact / 28) * Math.floor(29 / (epact + 1)) * Math.floor((21 - goldenNumber) / 11));
  const sunday = (year + Math.floor(year / 4) + epact + 2 - century + Math.floor(century / 4)) % 7;
  const dateIndex = epact - sunday;
  const month = 3 + Math.floor((dateIndex + 40) / 44);
  return utcDay(year, month, dateIndex + 28 - 31 * Math.floor(month / 4));
}

function holidays(year, settings) {
  const days = new Map([[utcDay(year, 1, 1), 'Ano Novo']]);
  if (settings.yourCountry !== 'BR') return days;

  const easter = easterDay(year);
  days.set(easter - 48, 'Carnaval');
  days.set(easter - 47, 'Carnaval');
  days.set(easter - 2, 'Paixão de Cristo');
  days.set(easter, 'Páscoa');
  days.set(easter + 60, 'Corpus Christi');

  const dates = [
    [4, 21, 'Tiradentes'], [5, 1, 'Dia do Trabalho'],
    [9, 7, 'Independência do Brasil'], [10, 12, 'Nossa Senhora Aparecida'],
    [11, 2, 'Finados'], [11, 15, 'Proclamação da República'], [12, 25, 'Natal'],
  ];
  if (settings.yourState === 'PE') {
    dates.push([3, 6, 'Data Magna de Pernambuco'], [6, 24, 'São João']);
    if (settings.yourCity.toLowerCase() === 'recife') {
      dates.push([7, 16, 'Nossa Senhora do Carmo'], [12, 8, 'Nossa Senhora da Conceição']);
    }
  }
  for (const [month, day, name] of dates) days.set(utcDay(year, month, day), name);
  return days;
}

function remainingBusinessDays(user, settings, now = new Date()) {
  const from = Math.max(localDay(user.start), localDay(now));
  const to = localDay(user.end);
  if (from > to) return { count: 0, holidays: [] };

  let count = businessDays(from, to);
  const upcoming = [];
  const firstYear = new Date(from * dayMs).getUTCFullYear();
  for (let year = firstYear; year <= user.end.getFullYear(); year++) {
    for (const [day, name] of holidays(year, settings)) {
      const weekdayIndex = weekday(day);
      if (day < from || day > to || weekdayIndex === 0 || weekdayIndex === 6) continue;
      count--;
      upcoming.push({ date: new Date(day * dayMs), name });
    }
  }

  upcoming.sort((left, right) => left.date - right.date);
  return { count, holidays: upcoming };
}

module.exports = { remainingBusinessDays };
