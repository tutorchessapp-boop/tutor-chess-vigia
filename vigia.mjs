// Vigia do Tutor Chess: abre o site num Chrome de verdade, como um aluno.
// Se não abrir (2 tentativas), procura a versão anterior que abre e volta para ela no Cloudflare.
// O job só "falha" (e o GitHub manda e-mail) quando algo novo acontece: queda, volta de versão ou retorno.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const SITE = process.env.SITE || 'https://tutorchess.com.br/';
const DOMINIO = new URL(SITE).hostname;
const { CF_TOKEN, CF_CONTA } = process.env;
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const resumo = [];
const log = (t) => { console.log(t); resumo.push(t); };

const estado = fs.existsSync('estado.json') ? JSON.parse(fs.readFileSync('estado.json', 'utf8')) : {};
const salvar = () => fs.writeFileSync('estado.json', JSON.stringify(estado, null, 2));

async function abre(url) {
  const browser = await puppeteer.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const erros = [];
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true });
    page.on('pageerror', (e) => erros.push(String(e.message || e).slice(0, 200)));
    const resp = await page.goto(url + (url.includes('?') ? '&' : '?') + 'vigia=' + Date.now(),
      { waitUntil: 'domcontentloaded', timeout: 45000 });
    if (!resp || resp.status() >= 400) return { ok: false, motivo: `resposta HTTP ${resp ? resp.status() : 'nenhuma'}` };
    try {
      // O app desenha tudo dentro de #app; tela branca = #app vazio.
      await page.waitForFunction(() => {
        const a = document.querySelector('#app');
        return a && a.innerText.trim().length > 20;
      }, { timeout: 40000 });
    } catch {
      return { ok: false, motivo: 'tela em branco (o app não desenhou nada em 40 s)' + (erros.length ? `; erro: ${erros[0]}` : '') };
    }
    return { ok: true, avisos: erros };
  } catch (e) {
    return { ok: false, motivo: 'não carregou: ' + String(e.message || e).slice(0, 200) };
  } finally {
    await browser.close();
  }
}

async function cf(caminho, metodo = 'GET') {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_CONTA}/pages${caminho}`,
    { method: metodo, headers: { Authorization: `Bearer ${CF_TOKEN}` } });
  const j = await r.json();
  if (!j.success) throw new Error(`Cloudflare ${metodo} ${caminho}: ${JSON.stringify(j.errors)}`);
  return j.result;
}

async function voltarVersao() {
  if (!CF_TOKEN || !CF_CONTA) { log('Sem a chave do Cloudflare: só consigo avisar.'); return false; }
  const projetos = await cf('/projects');
  const proj = projetos.find((p) => (p.domains || []).includes(DOMINIO)) || projetos[0];
  const atual = proj.canonical_deployment?.id;
  const deps = await cf(`/projects/${proj.name}/deployments?env=production&per_page=15`);
  const candidatas = deps.filter((d) => d.id !== atual && d.latest_stage?.name === 'deploy' && d.latest_stage?.status === 'success');
  for (const d of candidatas.slice(0, 5)) {
    const msg = (d.deployment_trigger?.metadata?.commit_message || '').split('\n')[0];
    const t = await abre(d.url + '/');
    log(`Versão de ${d.created_on.slice(0, 16)} (${msg || d.short_id}): ${t.ok ? 'ABRE' : 'também quebrada'}`);
    if (t.ok) {
      await cf(`/projects/${proj.name}/deployments/${d.id}/rollback`, 'POST');
      log(`>>> VOLTEI o site para a versão de ${d.created_on.slice(0, 16)} UTC: "${msg}".`);
      return true;
    }
  }
  log('Nenhuma das 5 versões anteriores abre: o problema não é o código publicado (provável Supabase, Cloudflare ou internet). Voltar versão não resolve.');
  return false;
}

let r = await abre(SITE);
if (!r.ok) {
  log(`1ª tentativa falhou: ${r.motivo}. Tento de novo em 60 s.`);
  await new Promise((s) => setTimeout(s, 60000));
  r = await abre(SITE);
}

let avisar = false;
if (r.ok) {
  if (estado.fora) { log(`O site VOLTOU a abrir normalmente (estava fora desde ${estado.fora}).`); avisar = true; }
  else console.log('Site abrindo normalmente.' + (r.avisos?.length ? ` Avisos do navegador: ${r.avisos.join(' | ')}` : ''));
  estado.fora = null; estado.tentouVoltar = false;
} else {
  log(`SITE COM PROBLEMA: ${r.motivo}`);
  if (!estado.fora) { estado.fora = new Date().toISOString().slice(0, 16) + ' UTC'; avisar = true; }
  if (!estado.tentouVoltar) {
    estado.tentouVoltar = true; // uma volta por queda, nunca em cascata
    if (await voltarVersao()) {
      await new Promise((s) => setTimeout(s, 30000));
      const depois = await abre(SITE);
      log(depois.ok ? 'Conferido: depois da volta o site ABRE.' : 'Depois da volta o site ainda não abre (pode levar 1 ou 2 minutos).');
      avisar = true;
    }
  }
}
salvar();
if (resumo.length && process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, resumo.map((l) => `- ${l}`).join('\n') + '\n');
// Falhar o job = o GitHub manda e-mail e aviso no app do GitHub. Só quando há novidade.
process.exit(avisar ? 1 : 0);
