const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatSize(bytes: number) {
  const unit = bytes < 1000 ? 0 : Math.min(Math.floor(Math.log10(bytes) / 3), UNITS.length - 1);
  const value = bytes / 1000 ** unit;
  return `${unit && value < 100 ? value.toFixed(1).replace(/\.0$/, '') : Math.round(value)} ${UNITS[unit]}`;
}

export const countFiles = (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`;

/** The file being moved once `received` bytes of the whole set have arrived. */
export function currentFile<T extends { size: number }>(files: T[], received: number): T | undefined {
  let end = 0;
  return files.find(file => (end += file.size) > received) ?? files.at(-1);
}

/** Share of all bytes, held just under full until arrival is confirmed. */
export const share = (received: number, total: number) => total ? Math.min(received / total, .99) : 0;
