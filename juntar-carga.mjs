// Junta os resultados dos jobs de carga numa tabela (vai para o resumo da execução no GitHub).
import { readdirSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const pasta = process.argv[2] || '.';
const arquivos = readdirSync(pasta, { recursive: true }).filter((f) => /carga-job-.*\.json$/.test(f));
const jobs = arquivos.map((f) => JSON.parse(readFileSync(path.join(pasta, f), 'utf8')));
const porDegrau = {};
for (const j of jobs) for (const d of j.degraus) {
  const g = (porDegrau[d.degrau] ??= { usuarios: 0, segundos: d.segundos, pedidos: 0, soma: 0, erros: 0, desafios: 0, codigos: {}, hist: {}, cpuMax: 0, cpuMedia: [], banda: 0, parou: [] });
  g.usuarios += d.usuarios; g.pedidos += d.pedidos; g.soma += d.mediaMs * d.pedidos; g.erros += d.erros; g.desafios += d.desafios; g.banda += d.bandaMediaMbit;
  for (const [k, v] of Object.entries(d.codigos)) g.codigos[k] = (g.codigos[k] ?? 0) + v;
  for (const [k, v] of Object.entries(d.hist)) g.hist[k] = (g.hist[k] ?? 0) + v;
  g.cpuMax = Math.max(g.cpuMax, d.cpuRunnerMax); g.cpuMedia.push(d.cpuRunnerMedia);
  if (d.parouAqui) g.parou.push(`job ${j.job}: ${d.parouAqui}`);
  for (const [acao, a] of Object.entries(d.porAcao ?? {})) for (const chave of [acao, a.destino]) {
    const x = ((g.acoes ??= {})[chave] ??= { destino: chave === a.destino, pedidos: 0, erros: 0, codigos: {}, hist: {} });
    x.pedidos += a.pedidos; x.erros += a.erros;
    for (const [k, v] of Object.entries(a.codigos)) x.codigos[k] = (x.codigos[k] ?? 0) + v;
    for (const [k, v] of Object.entries(a.hist)) x.hist[k] = (x.hist[k] ?? 0) + v;
  }
}
const pct = (hist, q) => { const tot = Object.values(hist).reduce((s, v) => s + v, 0); let acc = 0; for (const k of Object.keys(hist).map(Number).sort((a, b) => a - b)) { acc += hist[k]; if (acc >= q * tot) return k; } return 0; };
let md = `## Carga no Tutor Chess (${jobs.length} jobs no GitHub Actions)\n\nSó leitura, sem login, sem porteiro. Paradas: 429, desafio da Cloudflare, 403 em massa, 5xx > 2%, p95 > 2 s.\n\n`;
md += '| Usuários | Pedidos | Por segundo | Média | p95 | p99 | Erros | Códigos | CPU dos runners (média/máx.) | Banda total | Parou |\n|---|---|---|---|---|---|---|---|---|---|---|\n';
const linhas = [];
for (const [d, g] of Object.entries(porDegrau).sort((a, b) => a[0] - b[0])) {
  const l = { usuarios: g.usuarios, pedidos: g.pedidos, porSegundo: +(g.pedidos / g.segundos).toFixed(1), mediaMs: Math.round(g.soma / (g.pedidos || 1)), p95Ms: pct(g.hist, 0.95), p99Ms: pct(g.hist, 0.99), erros: g.erros, codigos: g.codigos,
    cpuMedia: Math.round(g.cpuMedia.reduce((s, x) => s + x, 0) / g.cpuMedia.length), cpuMax: g.cpuMax, bandaMbit: +g.banda.toFixed(1), parou: g.parou.join('; ') };
  linhas.push(l);
  md += `| ${l.usuarios} | ${l.pedidos} | ${l.porSegundo} | ${l.mediaMs} ms | ${l.p95Ms} ms | ${l.p99Ms} ms | ${l.erros} | ${JSON.stringify(l.codigos)} | ${l.cpuMedia}% / ${l.cpuMax}% | ${l.bandaMbit} Mbit/s | ${l.parou || 'não'} |\n`;
}
const porDestino = [];
md += '\n### Por destino (Cloudflare = página e arquivos; Supabase = auth e REST/RPC)\n\n| Usuários | Destino ou pedido | Pedidos | p50 | p95 | p99 | Erros | Códigos |\n|---|---|---|---|---|---|---|---|\n';
for (const [d, g] of Object.entries(porDegrau).sort((a, b) => a[0] - b[0])) {
  const ordem = Object.entries(g.acoes ?? {}).sort((a, b) => (b[1].destino - a[1].destino) || a[0].localeCompare(b[0]));
  for (const [nome, x] of ordem) {
    const l = { usuarios: g.usuarios, nome, destino: x.destino, pedidos: x.pedidos, p50Ms: pct(x.hist, 0.5), p95Ms: pct(x.hist, 0.95), p99Ms: pct(x.hist, 0.99), erros: x.erros, codigos: x.codigos };
    porDestino.push(l);
    md += `| ${l.usuarios} | ${x.destino ? '**' + nome + '**' : nome} | ${l.pedidos} | ${l.p50Ms} ms | ${l.p95Ms} ms | ${l.p99Ms} ms | ${l.erros} | ${JSON.stringify(l.codigos)} |\n`;
  }
}
console.log(md);
writeFileSync('resumo-carga.json', JSON.stringify({ linhas, porDestino, jobs: jobs.map((j) => ({ job: j.job, parou: j.parou, degraus: j.degraus.map(({ hist, porAcao, ...r }) => r) })) }, null, 2));
writeFileSync('resumo-carga.md', md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
