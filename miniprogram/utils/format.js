'use strict';

const { publicServicePattern, rosterKeys } = require('./indicator-format-keys');
const publicService = new RegExp(publicServicePattern);

function groupThousands(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fallbackFormat(value, fractionDigits) {
  if (typeof value === 'bigint') return groupThousands(String(value));
  const number = Number(value);
  if (Number.isNaN(number)) return 'NaN';
  if (number === Infinity) return '∞';
  if (number === -Infinity) return '-∞';
  const sign = number < 0 || Object.is(number, -0) ? '-' : '';
  const [mantissa, exponent = '0'] = String(Math.abs(number)).split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = whole + fraction;
  const cut = whole.length + Number(exponent) + fractionDigits;
  let rounded = cut > 0 ? digits.slice(0, cut) + '0'.repeat(Math.max(0, cut - digits.length)) : '';
  if (cut >= 0 && digits[cut] >= '5') {
    // Round decimal halves away from zero, including values such as 1.005.
    let carry = rounded.length - 1;
    while (carry >= 0 && rounded[carry] === '9') carry--;
    const prefix = carry < 0 ? '1' : rounded.slice(0, carry) + (Number(rounded[carry]) + 1);
    rounded = prefix + '0'.repeat(rounded.length - carry - 1);
  }
  const fixed = rounded.padStart(fractionDigits + 1, '0');
  const int = groupThousands(fixed.slice(0, -fractionDigits));
  const tail = fixed.slice(-fractionDigits).replace(/0+$/, '');
  return sign + int + (tail ? '.' + tail : '');
}

function numberFormatter(fractionDigits) {
  if (typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function') {
    try {
      return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: fractionDigits }).format;
    } catch (_) {
      // Some runtimes expose Intl with limited locale support.
    }
  }
  return value => fallbackFormat(value, fractionDigits);
}

const formatCount = numberFormatter(1);
const formatDetail = numberFormatter(2);
const formatFull = numberFormatter(4);

function formatTrillionYuan(value) {
  return formatDetail(value / 10000);
}

function formatGrowth(value) {
  return (value > 0 ? '+' : '') + (value * 100).toFixed(2) + '%';
}

function indicatorValue(value, spec, short = false) {
  const { property, unit } = spec;
  if (rosterKeys.indexOf(property) !== -1) return value === 1 ? '列入 2021 年名单' : '其余区县';
  if (value == null) return '暂无数据';
  if (property === 'pop' && value >= 10000) return formatCount(value / 10000) + ' 万人';
  if (short && unit === '千元' && value >= 100000) return formatCount(value / 100000) + ' 亿元';
  if (property === 'gdp' && short && value >= 10000) return formatTrillionYuan(value) + ' 万亿元';
  const format = publicService.test(property) ? formatFull : short && unit !== '岁' ? formatCount : formatDetail;
  return format(value) + (unit ? (unit === '%' ? '%' : ' ' + unit) : '');
}

module.exports = { formatCount, formatDetail, formatFull, formatTrillionYuan, formatGrowth, indicatorValue };
