# Vigia do Tutor Chess

A cada 10 minutos o GitHub abre https://tutorchess.com.br num Chrome de verdade.
Se o site não abrir (duas tentativas), o vigia testa as versões anteriores publicadas no Cloudflare
e volta o site para a mais recente que abre. Uma volta por queda, nunca em cascata.
Se nenhuma versão anterior abre, o problema não é o código (Supabase/Cloudflare): só avisa.

Aviso: quando acontece algo novo (caiu, voltou versão, voltou a abrir) o job aparece como "falhou"
de propósito, e o GitHub manda e-mail para o dono do repositório.

Segredos (Settings > Secrets and variables > Actions):
- CF_TOKEN: chave do Cloudflare com permissão "Cloudflare Pages: Edit"
- CF_CONTA: Account ID do Cloudflare
