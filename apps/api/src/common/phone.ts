/** Normalises Kenyan local formats to E.164; leaves other international numbers as typed. */
export function normalizePhone(input: string) {
  let value = input.replace(/[\s\-().]/g, '');
  if (/^0\d{9}$/.test(value)) value = `+254${value.slice(1)}`;
  else if (/^254\d{9}$/.test(value)) value = `+${value}`;
  else if (/^[17]\d{8}$/.test(value)) value = `+254${value}`;
  return value;
}

export function maskPhone(phone: string) {
  if (phone.length < 6) return '•••••';
  return `${phone.slice(0, 4)} ••• ••• ${phone.slice(-2)}`;
}
