// Teste de carga do Tutor Chess rodando no GitHub Actions (fora do PC de casa).
// Só leitura, sem login, sem segredos e sem passar pelo porteiro (Pages Functions: /dados, /escolar, /aulas).
// Cada job roda uma parte dos usuários; os degraus começam no mesmo horário em todos os jobs (INICIO, em ms).
// Cada usuário baixa o JS e o CSS do site 1 vez e depois repete pedidos pequenos com 1 a 3 s de espera:
// página inicial, manifest e, no Supabase (chave PÚBLICA, a mesma que vai no site), auth/health, auth/settings
// e a RPC nome_usuario_disponivel (só lê). Para (e falha o job) se: 429, desafio/bloqueio da Cloudflare,
// 403 em massa, 5xx > 2% ou p95 > 2 s nos últimos 20 s.
// Variáveis: INICIO (ms), USUARIOS (lista por degrau, ex. 63,125,188,250), SEGUNDOS (por degrau), PAUSA (s entre degraus), JOB.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import os from 'node:os';

const SITE = 'https://tutorchess.com.br';
const SUPA = 'https://pxbmenbluwltexnvbdvw.supabase.co';
const CHAVE = 'sb_publishable_lg6CVV0eGYRimO7sPpcCWw_nPhZnknN'; // chave publicável (pública, já vai no JS do site)

if (!isMainThread) {
  const { usuarios, inicio, fim, js, css } = workerData;
  const sb = { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE };
  const UA = { 'User-Agent': 'tutorchess-teste-carga' };
  const PEQUENOS = [
    { nome: 'pagina inicial', url: SITE + '/' },
    { nome: 'manifest', url: SITE + '/manifest.webmanifest' },
    { nome: 'supabase auth/health', url: SUPA + '/auth/v1/health', headers: sb },
    { nome: 'supabase auth/settings', url: SUPA + '/auth/v1/settings', headers: sb },
    { nome: 'supabase rpc', url: SUPA + '/rest/v1/rpc/nome_usuario_disponivel', metodo: 'POST', headers: { ...sb, 'Content-Type': 'application/json' }, rpc: true },
  ];
  // SO_CLOUDFLARE=1: não chama o Supabase (para medir só o site sem pesar no banco dos alunos)
  if (process.env.SO_CLOUDFLARE === '1') PEQUENOS.splice(0, PEQUENOS.length, ...PEQUENOS.filter((x) => !x.nome.startsWith('supabase')));
  let lote = []; let parar = false;
  parentPort.on('message', (m) => { if (m === 'parar') parar = true; });
  const envio = setInterval(() => { if (lote.length) { parentPort.postMessage(lote); lote = []; } }, 1000);
  const dorme = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
  async function pedir(a) {
    const t0 = performance.now(); let codigo, bytes = 0, desafio = 0;
    try {
      const r = await fetch(a.url, { method: a.metodo || 'GET', headers: { ...UA, ...(a.headers ?? {}) }, body: a.rpc ? JSON.stringify({ nome: 'robo' + Math.floor(Math.random() * 1e6) }) : undefined, signal: AbortSignal.timeout(15000) });
      bytes = (await r.arrayBuffer()).byteLength; codigo = r.status;
      if (r.headers.get('cf-mitigated')) desafio = 1; // a Cloudflare desafiou/bloqueou o robô
    } catch { codigo = 'rede'; }
    lote.push([a.nome, Math.round(performance.now() - t0), codigo, bytes, desafio]);
  }
  async function usuario(k) {
    await dorme(inicio - Date.now() + (k / usuarios) * 20000); // entram aos poucos nos primeiros 20 s
    await pedir({ nome: 'JS principal (1x)', url: `${SITE}/${js}` });
    await pedir({ nome: 'CSS (1x)', url: `${SITE}/${css}` });
    let i = Math.floor(Math.random() * PEQUENOS.length);
    while (Date.now() < fim && !parar) { await dorme(1000 + Math.random() * 2000); if (Date.now() >= fim || parar) break; await pedir(PEQUENOS[i++ % PEQUENOS.length]); }
  }
  await Promise.all(Array.from({ length: usuarios }, (_, k) => usuario(k)));
  clearInterval(envio); parentPort.postMessage(lote); parentPort.postMessage('fim');
} else {
  const JOB = process.env.JOB || '1';
  const INICIO = Number(process.env.INICIO || Date.now() + 5000);
  const USUARIOS = (process.env.USUARIOS || '63,125,188,250').split(',').map(Number);
  const SEGUNDOS = Number(process.env.SEGUNDOS || 180), PAUSA = Number(process.env.PAUSA || 20);
  const NUCLEOS = os.cpus().length;
  const html = await (await fetch(SITE + '/')).text();
  const js = html.match(/src="\.\/(assets\/index-[^"]+\.js)"/)?.[1];
  const css = html.match(/href="\.\/(assets\/style-[^"]+\.css)"/)?.[1];
  const pct = (l, q) => { if (!l.length) return 0; const o = Float64Array.from(l).sort(); return o[Math.min(o.length - 1, Math.ceil(q * o.length) - 1)]; };
  const tempoCpu = () => os.cpus().reduce((a, c) => { const t = c.times; a.o += t.user + t.nice + t.sys + t.irq; a.t += t.user + t.nice + t.sys + t.irq + t.idle; return a; }, { o: 0, t: 0 });
  const saida = { job: JOB, nucleos: NUCLEOS, js, degraus: [], parou: null };
  let parar = '';
  for (let d = 0; d < USUARIOS.length && !parar; d++) {
    const n = USUARIOS[d];
    const inicio = INICIO + d * (SEGUNDOS + PAUSA) * 1000, fim = inicio + SEGUNDOS * 1000;
    console.log(`job ${JOB}: degrau ${d + 1} com ${n} usuários, começa em ${new Date(inicio).toISOString()}`);
    const hist = {}, recentes = [], codigos = {}, porAcao = {}; let total = 0, bytes = 0, erros = 0, desafios = 0, soma = 0;
    const workers = Array.from({ length: NUCLEOS }, (_, w) => new Worker(new URL(import.meta.url), { workerData: { usuarios: Math.floor(n / NUCLEOS) + (w < n % NUCLEOS ? 1 : 0), inicio, fim, js, css } }));
    const pararTodos = (motivo) => { parar ||= motivo; workers.forEach((x) => x.postMessage('parar')); };
    const acabou = workers.map((wk) => new Promise((res) => wk.on('message', (m) => {
      if (m === 'fim') return res();
      const agora = Date.now();
      for (const [acao, ms, cod, b, des] of m) {
        total++; soma += ms; bytes += b; hist[ms] = (hist[ms] ?? 0) + 1; recentes.push([agora, ms]); codigos[cod] = (codigos[cod] ?? 0) + 1;
        if (cod === 'rede' || cod >= 400) erros++;
        const pa = (porAcao[acao] ??= { destino: acao.startsWith('supabase') ? 'Supabase' : 'Cloudflare', pedidos: 0, erros: 0, codigos: {}, hist: {} });
        pa.pedidos++; pa.hist[ms] = (pa.hist[ms] ?? 0) + 1; pa.codigos[cod] = (pa.codigos[cod] ?? 0) + 1; if (cod === 'rede' || cod >= 400) pa.erros++;
        if (des) desafios++;
        if (cod === 429) pararTodos(`429 em ${acao}`);
      }
      if (desafios) pararTodos(`a Cloudflare desafiou/bloqueou o robô (${desafios} pedidos com cf-mitigated)`);
      const c403 = codigos[403] ?? 0; if (c403 >= 10 && c403 / total > 0.05) pararTodos(`403 em massa (${c403})`);
      const c5 = Object.entries(codigos).filter(([k]) => Number(k) >= 500).reduce((s, [, v]) => s + v, 0);
      if (total >= 200 && c5 / total > 0.02) pararTodos(`5xx acima de 2% (${c5} de ${total})`);
    })));
    let c0 = tempoCpu(), b0 = 0; const cpu = [], banda = [];
    await new Promise((r) => setTimeout(r, Math.max(0, inicio - Date.now())));
    const vigia = setInterval(() => {
      const c1 = tempoCpu(); cpu.push(Math.round((100 * (c1.o - c0.o)) / Math.max(1, c1.t - c0.t))); c0 = c1;
      banda.push(Math.round(((bytes - b0) * 8) / 5 / 1000)); b0 = bytes;
      const corte = Date.now() - 20000; while (recentes.length && recentes[0][0] < corte) recentes.shift();
      const p = recentes.length >= 200 ? pct(recentes.map((x) => x[1]), 0.95) : 0;
      if (p > 2000) pararTodos(`p95 acima de 2 s (${p} ms nos últimos 20 s)`);
      console.log(`  job ${JOB} | ${total} pedidos | ${erros} erros | p95 recente ${p} ms | CPU do runner ${cpu.at(-1)}% | ${banda.at(-1)} kbit/s`);
    }, 5000);
    await Promise.all(acabou); clearInterval(vigia); await Promise.all(workers.map((x) => x.terminate()));
    const lista = Object.entries(hist).flatMap(([ms, q]) => Array(q).fill(Number(ms)));
    saida.degraus.push({ degrau: d + 1, usuarios: n, segundos: SEGUNDOS, pedidos: total, mediaMs: Math.round(soma / (total || 1)), p95Ms: pct(lista, 0.95), p99Ms: pct(lista, 0.99), erros, desafios, codigos, hist, porAcao,
      cpuRunnerMedia: Math.round(cpu.reduce((s, x) => s + x, 0) / (cpu.length || 1)), cpuRunnerMax: Math.max(0, ...cpu), bandaMediaMbit: +(banda.reduce((s, x) => s + x, 0) / (banda.length || 1) / 1000).toFixed(2), parouAqui: parar || null });
    const { hist: _h, porAcao: _p, ...resumo } = saida.degraus.at(-1);
    console.log(JSON.stringify(resumo));
  }
  saida.parou = parar || null;
  writeFileSync(`carga-job-${JOB}.json`, JSON.stringify(saida));
  if (parar) { console.log(`PAROU: ${parar}`); process.exit(1); }
  process.exit(0);
}
