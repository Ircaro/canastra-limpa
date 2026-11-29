import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

const ZONE = { TZ: 'America/Sao_Paulo' };

function git(command: string): string {
  return execSync(`git ${command}`, { env: { ...process.env, ...ZONE }, stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000 }).toString().trim();
}

function today(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE.TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}${pick('month')}${pick('day')}`;
}

function appVersion(): string {
  try {
    if (git('rev-parse --is-shallow-repository') === 'true') git('fetch --unshallow --quiet');
    const days = git('log --first-parent --format=%cd --date=format-local:%Y%m%d HEAD').split('\n');
    const day = days[0];
    const count = days.filter((item) => item === day).length;
    return `${day}${String(count).padStart(2, '0')}`;
  } catch {
    return `${today()}01`;
  }
}

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion()),
  },
  server: {
    proxy: {
      '/ws': { target: 'ws://localhost:8090', ws: true },
      '/api': 'http://localhost:8090',
    },
  },
});
