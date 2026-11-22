/**
 * Pattern-based species insights from detection history.
 * Powers the "When to Expect" card on species pages and chat predictions.
 */

import { getDatabase } from '../db.js';
import { isSpeciesPlausible } from './speciesFilter.js';

export function getSpeciesInsights(scientificName) {
  if (!isSpeciesPlausible(scientificName)) {
    return null;
  }

  const db = getDatabase();

  const speciesInfo = db.prepare(`
    SELECT Com_Name as commonName
    FROM detections
    WHERE Sci_Name = ? AND shown(Date, Sci_Name)
    LIMIT 1
  `).get(scientificName);

  const commonName = speciesInfo?.commonName || scientificName;

  const monthlyData = db.prepare(`
    SELECT CAST(SUBSTR(Date, 6, 2) AS INTEGER) as month, COUNT(*) as count
    FROM detections WHERE Sci_Name = ? AND shown(Date, Sci_Name)
    GROUP BY month ORDER BY count DESC
  `).all(scientificName);

  const hourlyData = db.prepare(`
    SELECT CAST(SUBSTR(Time, 1, 2) AS INTEGER) as hour, COUNT(*) as count
    FROM detections WHERE Sci_Name = ? AND shown(Date, Sci_Name)
    GROUP BY hour ORDER BY count DESC
  `).all(scientificName);

  const detectionDates = db.prepare(`
    SELECT DISTINCT Date as date FROM detections WHERE Sci_Name = ? AND shown(Date, Sci_Name) ORDER BY Date ASC
  `).all(scientificName);

  const detectionsForWeather = db.prepare(`
    SELECT Date as date, CAST(SUBSTR(Time, 1, 2) AS INTEGER) as hour, COUNT(*) as count
    FROM detections
    WHERE Sci_Name = ? AND shown(Date, Sci_Name) AND Date >= date(local_date(), '-90 days')
    GROUP BY Date, hour
  `).all(scientificName);

  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  const seasons = {
    Spring: [3, 4, 5],
    Summer: [6, 7, 8],
    Autumn: [9, 10, 11],
    Winter: [12, 1, 2],
  };

  let peakSeason = null;
  if (monthlyData.length > 0) {
    const peakMonth = monthlyData[0].month;
    const peakMonthName = monthNames[peakMonth - 1];
    let seasonName = 'year-round';
    for (const [season, months] of Object.entries(seasons)) {
      if (months.includes(peakMonth)) {
        seasonName = season;
        break;
      }
    }
    peakSeason = {
      season: seasonName,
      peakMonth: peakMonthName,
      topMonths: monthlyData.slice(0, 2).map(m => monthNames[m.month - 1]),
    };
  }

  let peakTimeOfDay = null;
  if (hourlyData.length > 0) {
    const hourCounts = Array(24).fill(0);
    hourlyData.forEach(h => { hourCounts[h.hour] = h.count; });

    let maxWindow = 0;
    let peakStartHour = 0;
    for (let i = 0; i < 24; i++) {
      const windowSum = hourCounts[i] + hourCounts[(i + 1) % 24];
      if (windowSum > maxWindow) {
        maxWindow = windowSum;
        peakStartHour = i;
      }
    }

    const endHour = (peakStartHour + 1) % 24;
    let period = 'overnight';
    if (peakStartHour >= 5 && peakStartHour < 12) period = 'morning';
    else if (peakStartHour >= 12 && peakStartHour < 17) period = 'afternoon';
    else if (peakStartHour >= 17 && peakStartHour < 21) period = 'evening';

    const formatHour = (h) => {
      if (h === 0) return '12am';
      if (h === 12) return '12pm';
      return h > 12 ? `${h - 12}pm` : `${h}am`;
    };

    peakTimeOfDay = {
      period,
      startHour: peakStartHour,
      endHour: endHour + 1,
      label: `${formatHour(peakStartHour)} - ${formatHour(endHour + 1)}`,
    };
  }

  let visitFrequency = null;
  if (detectionDates.length >= 3) {
    const gaps = [];
    for (let i = 1; i < detectionDates.length; i++) {
      const prev = new Date(detectionDates[i - 1].date);
      const curr = new Date(detectionDates[i].date);
      const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
      if (diffDays > 0 && diffDays <= 30) gaps.push(diffDays);
    }

    if (gaps.length >= 3) {
      const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      let pattern;
      if (avgGap <= 1.5) pattern = 'daily';
      else if (avgGap <= 2.5) pattern = 'every couple of days';
      else if (avgGap <= 4) pattern = 'every few days';
      else if (avgGap <= 7) pattern = 'weekly';
      else pattern = 'occasionally';

      visitFrequency = {
        avgDaysBetween: Math.round(avgGap * 10) / 10,
        pattern,
      };
    }
  }

  let weatherPreference = null;
  if (detectionsForWeather.length >= 5) {
    const coldMonths = [11, 12, 1, 2];
    const warmMonths = [5, 6, 7, 8];
    let coldCount = 0;
    let warmCount = 0;
    monthlyData.forEach(m => {
      if (coldMonths.includes(m.month)) coldCount += m.count;
      if (warmMonths.includes(m.month)) warmCount += m.count;
    });

    if (coldCount > 0 || warmCount > 0) {
      const total = coldCount + warmCount;
      const coldRatio = coldCount / total;
      if (coldRatio > 0.6) {
        weatherPreference = { temperature: 'cold', description: 'cooler conditions' };
      } else if (coldRatio < 0.4) {
        weatherPreference = { temperature: 'warm', description: 'warmer conditions' };
      }
    }
  }

  const parts = [];

  let seasonPart = null;
  if (peakSeason) {
    seasonPart = peakSeason.season !== 'year-round'
      ? `most often in ${peakSeason.season}, especially ${peakSeason.peakMonth}`
      : `year-round, with peaks in ${peakSeason.topMonths.join(' and ')}`;
  }

  let timePart = null;
  if (peakTimeOfDay) {
    const periodText = peakTimeOfDay.period === 'morning' ? 'in the mornings'
      : peakTimeOfDay.period === 'afternoon' ? 'during the afternoon'
        : peakTimeOfDay.period === 'evening' ? 'in the evenings' : 'at night';
    timePart = `typically ${periodText} between ${peakTimeOfDay.label}`;
  }

  let weatherPart = null;
  if (weatherPreference) {
    weatherPart = `tends to be more active in ${weatherPreference.description}`;
  }

  let frequencyPart = null;
  if (visitFrequency) {
    if (visitFrequency.pattern === 'daily') frequencyPart = 'visits almost every day';
    else if (visitFrequency.pattern === 'every couple of days') frequencyPart = 'tends to return every couple of days';
    else if (visitFrequency.pattern === 'every few days') frequencyPart = 'usually appears every few days';
    else if (visitFrequency.pattern === 'weekly') frequencyPart = 'typically visits about once a week';
  }

  if (seasonPart || timePart) {
    let mainSentence = `You can expect to see ${commonName}`;
    if (seasonPart && timePart) mainSentence += ` ${seasonPart}, ${timePart}`;
    else if (seasonPart) mainSentence += ` ${seasonPart}`;
    else if (timePart) mainSentence += `, ${timePart}`;
    mainSentence += '.';
    parts.push(mainSentence);
  }

  const secondaryParts = [];
  if (weatherPart) secondaryParts.push(weatherPart);
  if (frequencyPart) secondaryParts.push(frequencyPart);
  if (secondaryParts.length > 0) {
    parts.push(`This bird ${secondaryParts.join(' and ')}.`);
  }

  const insightText = parts.length > 0 ? parts.join(' ') : null;

  return {
    commonName,
    scientificName,
    peakSeason,
    peakTimeOfDay,
    visitFrequency,
    weatherPreference,
    insightText,
    dataPoints: {
      totalDetections: detectionDates.length,
      monthsWithData: monthlyData.length,
      hoursWithData: hourlyData.length,
    },
  };
}
