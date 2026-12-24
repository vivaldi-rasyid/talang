export type Log = (level: 'info' | 'warn' | 'error', message: string, fields?: Record<string, unknown>) => void;

/** One JSON object per line, which is what log services expect. */
export const createLog = (on: boolean): Log => (level, message, fields) => {
  if (on) (level === 'info' ? console.log : console.error)(JSON.stringify({ at: new Date().toISOString(), level, message, ...fields }));
};
