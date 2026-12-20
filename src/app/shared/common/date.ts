export function isSameCalendarDate(value: unknown, reference = new Date()): boolean {
  if (typeof value !== 'string' || value.trim() === '') {
    return false;
  }

  const dateText = value.trim();
  const slashDate = dateText.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  let year: number;
  let month: number;
  let day: number;

  if (slashDate) {
    day = Number(slashDate[1]);
    month = Number(slashDate[2]) - 1;
    year = Number(slashDate[3]);
  } else {
    const parsedDate = new Date(dateText);
    if (Number.isNaN(parsedDate.getTime())) {
      return false;
    }

    year = parsedDate.getFullYear();
    month = parsedDate.getMonth();
    day = parsedDate.getDate();
  }

  return reference.getFullYear() === year &&
    reference.getMonth() === month &&
    reference.getDate() === day;
}
