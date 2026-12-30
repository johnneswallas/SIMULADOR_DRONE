/* Atualização pelo GitHub (no app do celular e no .exe do PC).
   O repositório tem um versao.json com o número da última versão publicada, o commit dela e a lista de arquivos.
   "Procurar atualização" compara com a versão que está rodando; "Atualizar" baixa os arquivos daquele commit
   (sempre os de um commit fixo: nunca mistura arquivos de versões diferentes), entrega para a parte nativa do app
   (window.UpdNative) gravar, e reabre o jogo já na versão nova. Fotos, pilotos e ajustes continuam. */
(function () {
  'use strict';
  const REPO = 'johnneswallas/SIMULADOR_DRONE';
  const RAW = 'https://raw.githubusercontent.com/' + REPO + '/';
  const N = window.UpdNative || null;
  const local = window.VERSAO || { n: 0, nome: '?' };
  let remote = null, busy = false;

  const can = () => !!N;
  async function check() {
    const r = await fetch(RAW + 'main/versao.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 404 ? 'não achei o versao.json no GitHub (o repositório está público?)' : 'GitHub respondeu ' + r.status);
    remote = await r.json();
    return { local, remote, nova: remote.n > local.n, precisaApp: (remote.nativo || 1) > (N ? N.shell() : 0) };
  }
  // baixa todos os arquivos e só troca a versão no fim (se algo falhar, nada muda)
  async function install(prog) {
    if (!N) throw new Error('só funciona no app (APK) ou no .exe');
    if (busy) return; busy = true;
    try {
      if (!remote) await check();
      if ((remote.nativo || 1) > N.shell()) throw new Error('esta versão precisa do app novo: baixe o APK/.exe novo');
      const files = remote.arquivos, base = RAW + remote.commit + '/';
      if (!N.begin()) throw new Error('não consegui preparar a pasta');
      for (let i = 0; i < files.length; i++) {
        prog && prog(i / files.length, files[i]);
        let txt = null;
        for (let tent = 0; tent < 3 && txt == null; tent++) {
          try { const r = await fetch(base + files[i], { cache: 'no-store' }); if (r.ok) txt = await r.text(); } catch (e) { /* tenta de novo */ }
        }
        if (txt == null) throw new Error('falhou ao baixar ' + files[i]);
        if (!N.put(files[i], txt)) throw new Error('falhou ao gravar ' + files[i]);
      }
      prog && prog(1, 'pronto');
      if (!N.finish('v' + remote.n)) throw new Error('falhou ao trocar de versão');
      setTimeout(reload, 600);
      return true;
    } finally { busy = false; }
  }
  function reload() { if (N && N.reload) N.reload(); else location.reload(); }
  function original() { if (N) { N.reset(); setTimeout(reload, 300); } }
  // o jogo abriu até o fim: a versão baixada está boa (senão, depois de 2 tentativas, o app volta para a dele)
  function ok() { try { if (N) N.ok(); } catch (e) { /* ignora */ } }
  const info = () => ({ local, baixada: N ? N.active() : '', app: !!N, voltou: N && N.rolledBack ? N.rolledBack() : false });

  window.Upd = { can, check, install, original, ok, info, get remote() { return remote; } };
})();
