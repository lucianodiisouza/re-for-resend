// Documentation copy, PT-BR and English. Same slugs and h2 ids in both languages.
import { v } from './content.mjs';

export default (c) => ({
  pt: {
    label: 'Documentação',
    groups: [
      { t: 'Começo', pages: ['index', 'getting-started', 'sign-in'] },
      { t: 'Recursos', pages: ['alerts', 'inbox', 'domains', 'widgets'] },
      { t: 'Referência', pages: ['rate-limits', 'security', 'self-host', 'troubleshooting'] },
    ],
    pages: {
      index: {
        title: 'Introdução',
        description: 'O que é o re:, o app pra iOS e Android que gerencia sua conta Resend com login OAuth, push em tempo real, inbox, domínios e DNS.',
        lead: 'Um cliente mobile pra sua conta Resend: métricas, emails, inbox, domínios e alertas no celular.',
        body: `
<h2 id="what-it-is">O que é o re:</h2>
<p>O re: é um app pra iOS e Android que gerencia uma conta Resend. Você entra com a própria Resend (OAuth), sem colar API key, e o app fala direto com a API pública da Resend a partir do seu aparelho.</p>
<p>No dia a dia, ele serve pra três coisas:</p>
<ul>
  <li><strong>Saber na hora</strong> quando algo dá errado: push pra <code>email.bounced</code>, <code>email.complained</code>, <code>email.failed</code>, <code>inbox.email.received</code> e <code>domain.updated</code>.</li>
  <li><strong>Agir de onde estiver</strong>: ver o detalhe de um email, suprimir um endereço, revogar uma API key, responder o suporte@ pela Inbox.</li>
  <li><strong>Resolver DNS</strong>: copiar os registros de um domínio pendente e pedir a verificação sem abrir o notebook.</li>
</ul>
<p>Além das cinco abas (Início, Emails, Inbox, Domínios e Mais), a aba Mais reúne Broadcasts, Templates, Automações, Contatos, Segmentos e tópicos, Supressões, Logs da API, API keys, Webhooks, Uso da API e Alertas.</p>

<h2 id="what-it-is-not">O que o re: não é</h2>
<ul>
  <li><strong>Não é um app oficial da Resend.</strong> É independente e não tem relação comercial com a empresa. Problemas com a conta Resend em si vão pra <a href="https://resend.com/help">resend.com/help</a>.</li>
  <li><strong>Não é um proxy.</strong> As chamadas à API saem do seu celular, com o seu token, direto pra <code>api.resend.com</code>. Nenhum servidor nosso fica no meio.</li>
  <li><strong>Não guarda seus emails.</strong> O único backend é o relay de notificações, que recebe webhooks pra montar o push. Ele nunca recebe o seu token, e os eventos de alerta passam por ele só até a notificação sair.</li>
</ul>

<h2 id="platforms">Plataformas</h2>
<p>iPhone (App Store) e Android (Google Play), com o mesmo layout nas duas. O app está em português e inglês, troca de idioma na hora em <strong>Ajustes › Idioma</strong> e tem tema escuro (padrão), claro ou do sistema. O beta está aberto (TestFlight no iPhone, teste fechado do Google Play no Android); as lojas ainda não estão no ar.</p>

<h2 id="free-and-open">Grátis e open source</h2>
<p>O re: é grátis, com tudo liberado pra todo mundo: vários times, widgets e Live Activity, regras avançadas de alerta, ações na notificação, Siri e Atalhos e ícones alternativos. Sem conta, sem assinatura e sem compra. O código é aberto, e dá pra rodar o seu próprio relay. Veja <a href="/docs/self-host">Rodar o seu próprio</a>.</p>

<h2 id="next-steps">Próximos passos</h2>
<div class="cards">
  <a class="card" href="/docs/getting-started"><b>Primeiros passos</b><span>Instalar, entrar com a Resend e configurar os alertas</span></a>
  <a class="card" href="/docs/sign-in"><b>Autenticação e acesso</b><span>OAuth 2.1 + PKCE, escopos e onde o token fica</span></a>
  <a class="card" href="/docs/alerts"><b>Alertas e push</b><span>Os cinco eventos, o relay e as regras</span></a>
  <a class="card" href="/docs/inbox"><b>Inbox</b><span>Inboxes da Resend, em beta privado</span></a>
  <a class="card" href="/docs/domains"><b>Domínios e DNS</b><span>Status, registros e verificação</span></a>
  <a class="card" href="/docs/widgets"><b>Widgets e Live Activity</b><span>Métricas na tela inicial e de bloqueio</span></a>
  <a class="card" href="/docs/rate-limits"><b>Rate limits</b><span>Como o re: divide o limite com a sua produção</span></a>
  <a class="card" href="/docs/security"><b>Segurança e privacidade</b><span>Pra onde vai cada dado</span></a>
  <a class="card" href="/docs/self-host"><b>Rodar o seu próprio</b><span>Build próprio do app e relay seu</span></a>
  <a class="card" href="/docs/troubleshooting"><b>Solução de problemas</b><span>Sintoma, causa e o que fazer</span></a>
</div>
`,
      },

      'getting-started': {
        title: 'Primeiros passos',
        description: 'Instale o re:, entre com a sua conta Resend pelo OAuth, escolha o acesso na tela de consentimento e ative os alertas no onboarding.',
        lead: 'Da instalação ao primeiro push em poucos minutos.',
        body: `
<h2 id="install">Instalar</h2>
<p>O re: vai estar na App Store e no Google Play. As páginas das lojas ainda não estão no ar: os links aparecem aqui e em <a href="/">tryre.dev</a> quando forem publicadas.</p>
${c.testflightUrl ? `<p><strong>iPhone, agora:</strong> o beta está aberto no TestFlight. Instale o app <a href="https://apps.apple.com/app/testflight/id899247664">TestFlight</a> e abra <a href="${c.testflightUrl}">${c.testflightUrl.replace(/^https?:\/\//, '')}</a> no iPhone. Não precisa de convite.</p>` : ''}
${c.androidBetaFormUrl ? `<p><strong>Android, agora:</strong> o app está num teste fechado do Google Play. <a href="${c.androidBetaFormUrl}">Peça o convite</a> com o email da conta Google do seu Android, e o link de entrada chega por email.</p>` : ''}
<!-- TODO: trocar por links reais quando c.appStoreUrl e c.playStoreUrl existirem -->
<p>Você precisa de uma conta Resend com pelo menos um time. Não precisa criar conta no re:.</p>

<h2 id="sign-in">Entrar com a Resend</h2>
<ol class="steps">
  <li><h3>Toque em Entrar com a Resend</h3><p>O app abre a página de autorização da Resend num navegador seguro do sistema. A senha você digita na Resend, nunca no re:.</p></li>
  <li><h3>Escolha o time</h3><p>A tela de consentimento é da Resend. Ela mostra o seletor de time e o host do cliente (<code>tryre.dev</code>). Cada autorização vale pra um time.</p></li>
  <li><h3>Escolha o tipo de acesso</h3><p>Marque <strong>Full access</strong>. Com <strong>Sending access</strong> (<code>emails:send</code>) o app só consegue enviar email e mostra a tela <strong>Acesso só de envio</strong>. Veja <a href="/docs/sign-in#scopes">escopos</a>.</p></li>
  <li><h3>Confirme na Resend</h3><p>Ao autorizar, a Resend devolve você pro app, que troca o código pelo token e guarda tudo no armazenamento seguro do aparelho.</p></li>
</ol>
<p>O idioma do app segue o do sistema. Dá pra trocar no seletor PT · EN da tela de login ou depois em <strong>Ajustes › Idioma</strong>.</p>

<h2 id="onboarding">Onboarding</h2>
<p>São quatro telas, todas puláveis:</p>
<ol>
  <li><strong>O que encontramos.</strong> Domínios verificados e pendentes, envios dos últimos 7 dias e se a conta tem inbox.</li>
  <li><strong>Notificações.</strong> O app pede permissão de notificação e cria na sua conta um webhook que aponta pro relay (<code>${c.relayHost}</code>).</li>
  <li><strong>Eventos.</strong> Os eventos recomendados já vêm marcados. As regras (limite de bounce, não perturbe) ficam em <strong>Mais › Alertas</strong>.</li>
  <li><strong>Tudo pronto.</strong> Um tour rápido por regras de alerta, widgets e vários times, e o botão <strong>Abrir o re:</strong>.</li>
</ol>

<h2 id="notification-permission">Permissão de notificação</h2>
<p>É a única permissão pedida no onboarding. O re: não usa rastreamento, então não aparece o pedido de ATT no iOS. Face ID só é pedido quando você liga o desbloqueio em <strong>Ajustes › Segurança</strong>.</p>
<p>Se tocar em <strong>Agora não</strong>, nada é criado na sua conta. Pra ativar depois, abra <strong>Mais › Alertas</strong> e toque em <strong>Ativar notificações</strong>. Se a permissão foi negada no sistema, o app mostra <strong>Notificações desligadas no aparelho</strong> e um atalho pra <strong>Abrir Ajustes</strong>.</p>
<div class="callout"><p>Dá pra mandar um push de teste a qualquer momento em <strong>Mais › Alertas › Testar alerta agora</strong>.</p></div>
`,
      },

      'sign-in': {
        title: 'Autenticação e acesso',
        description: 'Como o re: autentica: OAuth 2.1 com PKCE, cliente público via CIMD, escopos full_access e emails:send, armazenamento do token e revogação.',
        lead: 'OAuth oficial da Resend. Nenhuma API key no celular.',
        body: `
<h2 id="oauth">OAuth 2.1 + PKCE</h2>
<p>O re: usa o fluxo de autorização da Resend (“Sign in with Resend”) com PKCE. É um cliente público: não existe segredo de cliente embutido no app. Cada login gera um <code>code_verifier</code> novo, e só o app que começou o fluxo consegue trocar o código pelo token. O retorno pro app usa o scheme próprio <code>re://oauth/callback</code>.</p>

<h2 id="client-id">Client ID (CIMD)</h2>
<p>O cliente é identificado por um documento de metadados (CIMD) hospedado no nosso domínio. A URL do documento é o próprio <code>client_id</code>:</p>
<pre data-title="client_id"><code>${c.siteUrl}/oauth/client.json</code></pre>
<p>É por isso que a tela de consentimento da Resend mostra o host <code>tryre.dev</code>. O documento é público e contém o nome do cliente, os redirects permitidos e os escopos.</p>
<!-- TODO: o app ainda usa um client_id de desenvolvimento registrado por DCR; confirmar que o build de lançamento usa a URL do CIMD -->

<h2 id="scopes">Escopos</h2>
<table>
  <thead><tr><th>Escopo</th><th>Na Resend</th><th>No re:</th></tr></thead>
  <tbody>
    <tr><td><code>full_access</code></td><td>Full access</td><td>Tudo: métricas, emails, Inbox, domínios, alertas, broadcasts, contatos, templates, logs, webhooks e API keys.</td></tr>
    <tr><td><code>emails:send</code></td><td>Sending access</td><td>Só enviar email. O app mostra <strong>Acesso só de envio</strong> e um botão pra <strong>Entrar de novo com acesso total</strong>.</td></tr>
  </tbody>
</table>
<p>Com <code>full_access</code> o app lê o mesmo que o dashboard, mas só muda algo quando você toca. Ações destrutivas pedem confirmação, e Face ID se você ligar <strong>Pedir Face ID em ações destrutivas</strong>. O resumo fica no app em <strong>Ajustes › O que o re: acessa?</strong>.</p>

<h2 id="token-storage">Onde o token fica</h2>
<p>Access token e refresh token ficam só no aparelho, no armazenamento seguro do sistema: Keychain no iOS e Keystore no Android. No iOS o item é marcado como “só este aparelho”, então não vai pra backup nem pra outro iPhone. O token nunca é enviado ao relay nem a qualquer servidor nosso.</p>

<h2 id="token-lifetime">Validade e renovação</h2>
<ul>
  <li>O access token dura 15 minutos e é renovado sozinho.</li>
  <li>O refresh token troca a cada renovação. Enquanto o app for usado, a sessão continua.</li>
  <li>As renovações de um mesmo time passam por uma fila única. Reusar um refresh token antigo faz a Resend revogar a autorização inteira, e o app evita isso.</li>
  <li>Widgets nunca renovam o token. Veja <a href="/docs/widgets#how-data-gets-there">Widgets</a>.</li>
</ul>
<p>Se a Resend recusar a renovação, a sessão expira e o app pede pra entrar de novo. Alertas e preferências continuam salvos.</p>

<h2 id="revoke">Revogar o acesso</h2>
<p>Pelo app: <strong>Ajustes › Sair da conta</strong> revoga o acesso na Resend na hora e apaga o token do aparelho. Com vários times, <strong>Sair deste time</strong> revoga só o time ativo.</p>
<p>Pelo dashboard da Resend: remova a autorização do re: na lista de aplicativos conectados. Na próxima chamada, o app recebe a recusa e volta pra tela de login.</p>
<!-- TODO: confirmar o caminho exato no dashboard da Resend onde aparecem os apps OAuth autorizados -->
<div class="callout warn"><p>Sair do time pelo app remove o webhook dos alertas antes de revogar o acesso. Revogar pelo dashboard da Resend não remove: pra isso, veja <a href="/docs/alerts#remove">remover tudo</a>.</p></div>
`,
      },

      alerts: {
        title: 'Alertas e push',
        description: 'Como o re: transforma webhooks da Resend em push: os cinco eventos, o relay, verificação svix, regras avançadas e como remover tudo.',
        lead: 'A Resend não manda push. O re: cria um webhook na sua conta e um relay transforma cada evento em notificação.',
        body: `
<h2 id="events">Eventos</h2>
<table>
  <thead><tr><th>Evento</th><th>No app</th><th>Quando chega</th></tr></thead>
  <tbody>
    <tr><td><code>email.bounced</code></td><td>Bounce</td><td>O servidor do destinatário rejeitou o email de forma permanente.</td></tr>
    <tr><td><code>email.complained</code></td><td>Marcado como spam</td><td>O destinatário marcou o email como spam.</td></tr>
    <tr><td><code>email.failed</code></td><td>Falha no envio</td><td>A Resend não conseguiu enviar o email.</td></tr>
    <tr><td><code>inbox.email.received</code></td><td>Email recebido</td><td>Chegou mensagem numa inbox (Inboxes, beta).</td></tr>
    <tr><td><code>domain.updated</code></td><td>Domínio alterado</td><td>O status de um domínio mudou, por exemplo de pendente pra verificado.</td></tr>
    <tr><td><code>email.delivery_delayed</code></td><td>Entrega atrasada</td><td>O servidor do destinatário ainda não aceitou o email e a Resend segue tentando.</td></tr>
    <tr><td><code>email.suppressed</code></td><td>Envio suprimido</td><td>O destinatário está na lista de supressão da conta, então o email não saiu.</td></tr>
    <tr><td><code>domain.deleted</code></td><td>Domínio removido</td><td>Um domínio foi apagado da conta.</td></tr>
    <tr><td><code>inbox.thread.assigned</code></td><td>Conversa atribuída</td><td>Uma conversa de inbox foi atribuída a alguém do time (Inboxes, beta).</td></tr>
  </tbody>
</table>
<p>Ligue e desligue cada um em <strong>Mais › Alertas</strong>. Os quatro últimos vêm desligados.</p>

<h2 id="how-it-works">Como funciona</h2>
<ol class="steps">
  <li><h3>O app cria o webhook</h3><p>Com o seu token, o app cria na sua conta Resend um webhook com URL única do seu time em <code>https://${c.relayHost}/hook/…</code>. Ao relay ele manda o ID do webhook, o signing secret, um código do time (SHA-256 do ID), o nome do time e suas preferências.</p></li>
  <li><h3>A Resend chama o relay</h3><p>Cada evento chega assinado. O relay confere os headers <code>svix-id</code>, <code>svix-timestamp</code> e <code>svix-signature</code> com o signing secret, grava o evento e responde 200.</p></li>
  <li><h3>As regras rodam numa fila</h3><p>Fora do caminho do webhook, o relay aplica suas regras: eventos ligados, limite de bounce, não perturbe e agrupamento. Se o envio falhar, o evento continua guardado e é reprocessado.</p></li>
  <li><h3>O push sai</h3><p>O relay monta o texto no idioma do aparelho e entrega pelo Expo Push, que usa APNs (Apple) e FCM (Google).</p></li>
</ol>

<h2 id="relay-data">O que o relay guarda</h2>
<ul>
  <li>Token de push do aparelho e idioma.</li>
  <li>Código do time (SHA-256 do ID do time), nome do time como aparece no app, ID do webhook e signing secret.</li>
  <li>Preferências de alerta (eventos, limite, não perturbe, fuso, endereços VIP, domínios silenciados por até 7 dias) e contadores pras regras.</li>
  <li>De cada evento de alerta, só destinatário, remetente, assunto, IDs, o nome e status do domínio, a classe do bounce (como Permanent/General, sem a mensagem do servidor) e, numa conversa atribuída, o email de quem a recebeu, até a notificação sair. Do <code>email.sent</code>, só a contagem.</li>
</ul>
<p><strong>Nunca recebe</strong> o seu token da Resend nem corpo ou anexos de email. A notificação mostra o nome do time, o destinatário ou remetente e o assunto (ou o domínio), e leva o código do time e os IDs do email pras ações. Ela passa pelo Expo, pela Apple e pelo Google. Um aparelho que não abre o app há 180 dias é apagado do relay.</p>

<h2 id="rules">Regras avançadas</h2>
<ul>
  <li><strong>Limite de bounce.</strong> Alerta quando a taxa de bounce da última hora passa do valor escolhido, com pelo menos 20 envios na janela.</li>
  <li><strong>Não perturbe.</strong> Silencia por horário e dias da semana. Os eventos do período viram um resumo num horário fixo. Bounce acima do limite pode furar o silêncio, e email recebido de endereços VIP avisa na hora.</li>
  <li><strong>Agrupamento.</strong> Vários eventos parecidos viram uma notificação só.</li>
  <li><strong>Modo plantão.</strong> Ignora o não perturbe e manda na hora, sem esperar o agrupamento, com prioridade alta: Time Sensitive no iOS e canal “oncall” no Android.</li>
</ul>

<h2 id="disconnected">Alertas desconectados</h2>
<p>Se o webhook do re: for apagado na sua conta (pelo dashboard ou pela API), nenhum push chega. O app detecta e mostra <strong>Alertas desconectados</strong>. Toque em <strong>Reconectar</strong>: o app cria um webhook novo, com signing secret novo, e manda pro relay.</p>

<h2 id="remove">Remover tudo</h2>
<ul>
  <li><strong>Desativar neste aparelho</strong> (em <strong>Mais › Alertas</strong>): o webhook do re: sai da sua conta e o push para.</li>
  <li><strong>Apagar meus dados do relay</strong>: remove os webhooks do re: de todos os times conectados no app e apaga tudo que o relay tem deste aparelho. É imediato.</li>
  <li>Pelo dashboard: apague o webhook que aponta pra <code>${c.relayHost}</code>.</li>
</ul>
`,
      },

      inbox: {
        title: 'Inbox',
        description: 'Leia e responda emails da sua conta pelo re: usando Inboxes da Resend, em beta privado: threads, labels, rascunhos, resposta e encaminhamento.',
        lead: 'O cliente de email da sua conta Resend, em cima do Inboxes.',
        body: `
<h2 id="beta">Inboxes está em beta privado</h2>
<p>A Inbox do re: usa o Inboxes, uma API da Resend que ainda está em beta privado. A liberação é por conta e decidida pela Resend. A forma da API pode mudar antes do lançamento geral, e o app é atualizado pra acompanhar.</p>

<h2 id="get-access">Como pedir acesso</h2>
<ol class="steps">
  <li><h3>Abra a aba Inbox</h3><p>Sem acesso, ela mostra <strong>Sem acesso a Inboxes</strong> e o que muda quando liberar.</p></li>
  <li><h3>Toque em Pedir acesso na Resend</h3><p>Abre o dashboard da Resend em Settings › Labs, onde você pede o early access.</p></li>
  <li><h3>Espere a liberação</h3><p>O re: checa o acesso sempre que você abre o app. Quando a Resend liberar, a Inbox aparece sem atualizar o app.</p></li>
</ol>
<p>Com acesso mas sem nenhuma inbox criada, o app mostra <strong>Nenhuma inbox criada na conta</strong>. Crie a primeira no dashboard da Resend.</p>

<h2 id="what-you-can-do">O que dá pra fazer</h2>
<ul>
  <li><strong>Threads.</strong> Conversas agrupadas, com contagem de não lidas. Pastas Entrada, Rascunhos, Enviados, Arquivo, Spam e Lixeira.</li>
  <li><strong>Várias inboxes.</strong> Troque entre elas pelo topo da tela (<strong>Trocar de inbox</strong>).</li>
  <li><strong>Organizar.</strong> Arquivar, mover para a entrada, marcar como não lida e aplicar labels.</li>
  <li><strong>Responder e encaminhar.</strong> Resposta dentro da thread, com anexos visíveis na conversa.</li>
  <li><strong>Rascunhos.</strong> Salvos na Resend, então continuam de onde pararam em outro aparelho.</li>
</ul>
<p>Labels são suas, criadas por inbox, e não se confundem com as cores de status do app.</p>

<h2 id="notifications">Push e resposta pela notificação</h2>
<p>Ligue o evento <code>inbox.email.received</code> em <strong>Mais › Alertas</strong> pra receber push quando chegar email. Dá pra responder direto da notificação, sem abrir o app.</p>
<p>Durante o não perturbe, email de endereços VIP continua avisando na hora.</p>

<h2 id="without-access">Sem acesso</h2>
<p>Sem Inboxes liberado, a aba continua visível com a tela de beta. O resto do app funciona normalmente, e o evento <code>inbox.email.received</code> simplesmente não dispara.</p>
<div class="callout"><p>Recursos em beta da Resend podem mudar ou sair do ar por decisão da Resend. Veja os <a href="/terms">Termos</a>.</p></div>
`,
      },

      domains: {
        title: 'Domínios e DNS',
        description: 'Status de domínio da Resend no re:, como ler e copiar os registros DNS, usar Verificar agora e resolver problemas comuns de propagação.',
        lead: 'Veja o status de cada domínio, copie os registros e peça a verificação pelo celular.',
        body: `
<h2 id="statuses">Status</h2>
<table>
  <thead><tr><th>Na API</th><th>No app</th><th>O que significa</th></tr></thead>
  <tbody>
    <tr><td><code>not_started</code></td><td>Não iniciado</td><td>O domínio foi adicionado, mas a verificação ainda não foi pedida.</td></tr>
    <tr><td><code>pending</code></td><td>Pendente</td><td>A Resend está procurando os registros.</td></tr>
    <tr><td><code>verified</code></td><td>Verificado</td><td>Pronto pra enviar.</td></tr>
    <tr><td><code>partially_verified</code></td><td>Parcial</td><td>Parte dos recursos (envio ou recebimento) ou um dos registros de envio verificou, o outro não.</td></tr>
    <tr><td><code>partially_failed</code></td><td>Parcial</td><td>Verificado, mas envio ou recebimento falhou.</td></tr>
    <tr><td><code>failed</code></td><td>Falhou</td><td>A Resend não encontrou os registros em 72 horas.</td></tr>
    <tr><td><code>temporary_failure</code></td><td>Falha temporária</td><td>Um domínio já verificado deixou de responder. A Resend tenta de novo por 72 horas antes de marcar falha.</td></tr>
  </tbody>
</table>
<p>Ligue <code>domain.updated</code> em <strong>Mais › Alertas</strong> pra saber quando o status mudar.</p>

<h2 id="dns-records">Registros DNS</h2>
<p>Toque num domínio pra ver os <strong>Registros DNS</strong>. O app mostra exatamente o que a Resend pede pra esse domínio, com tipo, nome, valor, prioridade (no MX) e o status de cada registro.</p>
<ul>
  <li><strong>SPF</strong>: um TXT com os servidores autorizados e um MX que recebe bounces e reclamações, normalmente no subdomínio <code>send</code>.</li>
  <li><strong>DKIM</strong>: um TXT com a chave pública, em <code>resend._domainkey</code>.</li>
  <li><strong>DMARC</strong>: recomendado pela Resend, não obrigatório pra verificar.</li>
  <li><strong>Recebimento</strong>: um MX extra, se o domínio recebe email.</li>
</ul>
<p>Domínios novos podem receber CNAMEs no lugar do par TXT/MX de SPF. Siga sempre o que aparece na tela.</p>

<h2 id="copy">Copiar valores</h2>
<p>Cada registro tem dois botões: copiar o nome e copiar o valor. Cole no painel do seu provedor de DNS exatamente como veio, sem aspas nem espaços a mais.</p>
<div class="callout"><p>Alguns provedores adicionam o domínio no final do nome. Se o seu faz isso, cole só a parte antes do domínio.</p></div>

<h2 id="verify">Verificar agora</h2>
<p>Depois de criar os registros, toque em <strong>Verificar agora</strong>. A Resend checa o DNS e o status atualiza sozinho. Se falhou, o botão vira <strong>Verificar de novo</strong>.</p>
<p>Na mesma tela dá pra ligar o rastreamento de aberturas e cliques e apagar o domínio. Apagar faz os envios desse domínio falharem na hora. Os registros continuam no seu provedor.</p>

<h2 id="propagation">Problemas comuns</h2>
<ul>
  <li><strong>Demora.</strong> Costuma verificar em uns 15 minutos, mas a propagação pode levar até 72 horas.</li>
  <li><strong>Registro no lugar errado.</strong> Os registros de SPF vão no subdomínio indicado (ex.: <code>send</code>), não na raiz.</li>
  <li><strong>Proxy da Cloudflare.</strong> Deixe os registros como “DNS only”.</li>
  <li><strong>Conflito de CNAME.</strong> Um CNAME não divide o nome com A, TXT ou MX.</li>
  <li><strong>DNS em dois provedores.</strong> Crie os registros no provedor que responde pelos nameservers.</li>
  <li><strong>Região do MX.</strong> A região no valor do MX tem que ser a mesma do domínio.</li>
</ul>
<p>Mais casos no <a href="https://resend.com/docs/knowledge-base/what-if-my-domain-is-not-verifying">guia da Resend</a>.</p>
`,
      },

      widgets: {
        title: 'Widgets e Live Activity',
        description: 'Widgets, Live Activity e tela de bloqueio do re:: o que mostram, como recebem dados sem renovar o token e como adicionar no iOS e Android.',
        lead: 'Métricas da conta na tela inicial e na tela de bloqueio.',
        body: `
<h2 id="what-they-show">O que mostram</h2>
<p>Os widgets mostram as métricas do dia do time ativo, como enviados hoje e a taxa de bounce, com o horário da última atualização. A Live Activity e a Dynamic Island acompanham um evento em andamento na tela de bloqueio.</p>
<!-- TODO: definir tamanhos, métricas de cada widget e o que dispara/encerra a Live Activity -->
<p>Abaixo de um certo tamanho, o widget usa só o “:” da marca no lugar do logo.</p>

<h2 id="how-data-gets-there">Como os dados chegam</h2>
<p>O widget nunca fala com a API da Resend e nunca renova o token OAuth. O refresh token troca a cada uso, e duas renovações em paralelo podem fazer a Resend revogar a autorização inteira.</p>
<p>Por isso o fluxo é de mão única:</p>
<ol>
  <li>O app, quando está aberto, grava um resumo das métricas num espaço compartilhado com o widget (App Group no iOS).</li>
  <li>O widget só lê esse resumo, incluindo o idioma escolhido no app.</li>
</ol>
<!-- TODO: atualização em segundo plano por push silencioso do relay está planejada; documentar quando entrar -->
<div class="callout"><p>Se o widget parecer desatualizado, abra o app. Isso grava um resumo novo.</p></div>

<h2 id="add-ios">Adicionar no iPhone</h2>
<ol class="steps">
  <li><h3>Tela inicial</h3><p>Toque e segure num espaço vazio, toque em <strong>Editar › Adicionar Widget</strong>, busque “re:” e escolha o tamanho.</p></li>
  <li><h3>Tela de bloqueio</h3><p>Toque e segure na tela de bloqueio, toque em <strong>Personalizar › Tela de Bloqueio</strong> e adicione o widget do re: na área de widgets.</p></li>
  <li><h3>Live Activity</h3><p>Confira se <strong>Atividades ao Vivo</strong> está ligado pro re: em <strong>Ajustes do iOS › re:</strong>.</p></li>
</ol>

<h2 id="add-android">Adicionar no Android</h2>
<ol class="steps">
  <li><h3>Abra a lista de widgets</h3><p>Toque e segure num espaço vazio da tela inicial e toque em <strong>Widgets</strong>. O nome exato varia por fabricante.</p></li>
  <li><h3>Escolha o re:</h3><p>Arraste o widget pra tela inicial e ajuste o tamanho.</p></li>
</ol>
`,
      },

      'rate-limits': {
        title: 'Rate limits',
        description: 'O limite de 10 req/s da Resend é por time e dividido com a sua produção. Veja como o re: evita causar 429 e o que aparece quando o time é limitado.',
        lead: 'O limite da API é do time, não do app. O re: usa pouco dele de propósito.',
        body: `
<h2 id="shared-limit">Um limite dividido com a sua produção</h2>
<p>A Resend limita a API a 10 requisições por segundo por time (padrão, pode ser aumentado pedindo à Resend). O limite soma todas as API keys e o acesso OAuth do time. Ou seja, o re: e o seu backend tiram do mesmo balde.</p>
<p>Se um cliente gasta o limite, quem leva o 429 pode ser o seu sistema de produção. O re: foi feito pra não ser esse cliente.</p>

<h2 id="how-re-behaves">Como o re: se comporta</h2>
<ul>
  <li><strong>Teto próprio de 4 req/s.</strong> O app espaça as requisições em 250 ms, bem abaixo do limite.</li>
  <li><strong>Pausa antes do limite.</strong> O app lê <code>ratelimit-remaining</code> e <code>ratelimit-reset</code> de cada resposta. Quando sobram 2 requisições ou menos, ele pausa até a janela renovar.</li>
  <li><strong>Respeita <code>retry-after</code>.</strong> Num 429, espera o tempo pedido e tenta de novo no máximo 2 vezes.</li>
  <li><strong>Cache.</strong> Listas ficam em cache por 30 a 60 segundos e não são recarregadas a cada troca de tela. Os dados de métricas já vêm com cache de até 15 minutos da própria Resend.</li>
  <li><strong>Sem polling agressivo.</strong> Os alertas chegam por webhook, então o app não fica consultando a API em segundo plano.</li>
</ul>
<pre data-title="Headers lidos em cada resposta"><code>ratelimit-limit
ratelimit-remaining
ratelimit-reset
retry-after
x-resend-daily-quota
x-resend-monthly-quota</code></pre>

<h2 id="usage-screen">Uso da API</h2>
<p>Em <strong>Mais › Uso da API</strong> você vê o que as últimas respostas disseram: requisições restantes na janela, quando ela renova, quantas requisições o re: fez no último minuto e as cotas de envio do dia e do mês. A cota diária só existe no plano grátis da Resend.</p>
<p>Com vários times, cada time tem o próprio limite e a própria cota.</p>

<h2 id="cost">Quem paga pelas chamadas</h2>
<p>As chamadas saem do seu celular, com o seu token, direto pra Resend. Não passam por servidor nosso, então o volume de API não tem custo pra gente e não existe limite artificial do re: em cima do da Resend.</p>

<h2 id="when-limited">Quando o time está limitado</h2>
<p>Se o seu backend já estiver usando o limite, o re: vai esperar mais. Você vê:</p>
<ul>
  <li>Um banner <strong>Limite da API atingido. Tentando de novo em …</strong> com a contagem.</li>
  <li>Se as tentativas acabarem, a tela de erro: <strong>A Resend limitou as requisições do seu time por alguns segundos</strong>, com <strong>Tentar de novo</strong>.</li>
</ul>
<div class="callout"><p>Seus envios não são afetados pelo app. Se o 429 for frequente na sua produção, peça à Resend um limite maior pro time.</p></div>
`,
      },

      security: {
        title: 'Segurança e privacidade',
        description: 'Pra onde vai cada dado no re:: aparelho, relay de notificações, Resend, analytics sem dados de email e widget de feedback. Como apagar seus dados.',
        lead: 'O que fica no aparelho, o que passa pelo relay e o que nunca sai da Resend.',
        body: `
<h2 id="data-flow">Fluxo de dados</h2>
<table>
  <thead><tr><th>Onde</th><th>O que fica lá</th><th>O que nunca fica</th></tr></thead>
  <tbody>
    <tr><td>Seu aparelho</td><td>Tokens OAuth (Keychain/Keystore), cache de listas e métricas e preferências do app.</td><td>API keys. O re: não pede nenhuma.</td></tr>
    <tr><td>Relay (<code>${c.relayHost}</code>)</td><td>Token de push, idioma, código do time (hash), nome do time, ID do webhook, signing secret, preferências de alerta e contadores. Destinatário, remetente, assunto, classe do bounce e responsável pela conversa dos eventos de alerta só até o push sair.</td><td>Token da Resend, corpo e anexos de email.</td></tr>
    <tr><td>Resend</td><td>Sua conta, como sempre: emails, domínios, inboxes e o webhook que o re: cria.</td><td>Nada do re: além do que a API recebe.</td></tr>
    <tr><td>Analytics (PostHog)</td><td>Eventos de uso (tela aberta, filtro trocado, alerta ligado) com ID aleatório do aparelho e hash do time.</td><td>Conteúdo de email, endereços, assuntos, domínios, tokens e identificador de publicidade.</td></tr>
    <tr><td>fdbk.online</td><td>O que você escreve no widget de sugestões e bugs, e o email se você informar.</td><td>Qualquer dado da sua conta Resend.</td></tr>
  </tbody>
</table>
<p>A versão completa está na <a href="/privacy">Política de Privacidade</a>.</p>

<h2 id="api-calls">Chamadas à API</h2>
<p>O app fala direto com <code>api.resend.com</code>, com o token do aparelho. Nenhum servidor nosso fica no meio, então emails, threads e contatos nunca passam por nós.</p>

<h2 id="relay-security">Relay</h2>
<p>O relay só aceita eventos com assinatura <code>svix-*</code> válida pro signing secret daquele webhook. Ele roda num servidor próprio na Hetzner, não faz proxy da API e só guarda o necessário pra mandar o push. Detalhes em <a href="/docs/alerts#how-it-works">Alertas</a>.</p>

<h2 id="app-lock">Bloqueio do app</h2>
<p>Em <strong>Ajustes › Segurança</strong>:</p>
<ul>
  <li><strong>Abrir com Face ID</strong> (ou Touch ID e digital) pede biometria pra abrir o app.</li>
  <li><strong>Pedir Face ID em ações destrutivas</strong> confirma antes de apagar, revogar ou suprimir.</li>
</ul>
<p>Com o bloqueio ligado, o seletor de apps mostra uma capa em vez do conteúdo. As ações da notificação também respeitam o bloqueio: no iPhone, o sistema pede o desbloqueio antes; no Android, o botão abre o app, atrás do bloqueio.</p>

<h2 id="email-content">Conteúdo dos emails</h2>
<p>O HTML de um email é tratado como não confiável. Ele abre sem JavaScript, sem formulários e sem redirecionamento, e só um link que você toca sai do app, no navegador interno. Imagens externas ficam bloqueadas, porque contam ao remetente que o email foi aberto e de onde. Toque em <strong>Carregar imagens</strong> pra ver uma vez, ou em <strong>Sempre deste remetente</strong>. Essa lista fica só no aparelho.</p>

<h2 id="analytics">Analytics</h2>
<p>Pra desligar: <strong>Ajustes › Privacidade › Compartilhar dados de uso</strong>. O re: não tem SDK de publicidade, não rastreia entre apps e não usa localização.</p>

<h2 id="delete-data">Apagar seus dados</h2>
<ul>
  <li><strong>Dados do relay</strong>: <strong>Mais › Alertas › Apagar meus dados do relay</strong>. Remove os webhooks do re: dos times conectados e apaga tudo do aparelho no relay, na hora.</li>
  <li><strong>Acesso à Resend</strong>: <strong>Ajustes › Sair da conta</strong> revoga o token na Resend e apaga do aparelho.</li>
  <li><strong>Cache local</strong>: sair da conta ou desinstalar o app apaga.</li>
  <li><strong>Pedidos pela LGPD</strong>: escreva pra ${v(c.contactEmail)}. Respondemos em até 15 dias.</li>
</ul>
`,
      },

      'self-host': {
        title: 'Rodar o seu próprio',
        description: 'O re: é open source. Como compilar o seu próprio build do app, registrar o seu cliente OAuth com um CIMD e rodar o seu relay com Node e Postgres.',
        lead: 'O código é aberto. Dá pra compilar o app com a sua conta de desenvolvedor e apontar pra um relay seu.',
        body: `
<h2 id="source">O código</h2>
<p>O app e o relay são open source, sob a licença publicada no repositório. ${c.repoUrl ? `O código está em <a href="${c.repoUrl}">${c.repoUrl.replace(/^https?:\/\//, '')}</a>.` : 'O link do repositório aparece aqui quando ele for publicado.'}</p>
${c.repoUrl ? '' : '<!-- TODO: repoUrl em site.config.mjs -->'}
<p>Você não precisa de nada disso pra usar o re:. O app das lojas já é grátis e completo. Esta página é pra quem quer o próprio build ou o próprio relay.</p>

<h2 id="app-build">Build do app</h2>
<p>O app é Expo (React Native). O build publicado usa o identificador e o time da Apple do OPrimoDev, que você não consegue assinar. Pra compilar o seu:</p>
<ul>
  <li>Em <code>app.json</code>, troque o <code>bundleIdentifier</code> (iOS), o <code>package</code> (Android) e o <code>appleTeamId</code>.</li>
  <li>Em <code>eas.json</code>, troque o <code>appleTeamId</code> do envio e os dados da sua conta da Play.</li>
</ul>

<h2 id="env">Variáveis de ambiente</h2>
<table>
  <thead><tr><th>Variável</th><th>O que é</th></tr></thead>
  <tbody>
    <tr><td><code>EXPO_PUBLIC_RELAY_URL</code></td><td>URL do relay que recebe os webhooks e manda o push.</td></tr>
    <tr><td><code>EXPO_PUBLIC_WEB_URL</code></td><td>Site com termos, privacidade e suporte, aberto pelos links do app.</td></tr>
    <tr><td><code>EXPO_PUBLIC_OAUTH_CLIENT_ID</code></td><td>URL do seu documento de cliente OAuth (CIMD). Veja abaixo.</td></tr>
    <tr><td><code>EXPO_PUBLIC_POSTHOG_KEY</code></td><td>Chave do PostHog. Vazia, o app não manda analytics.</td></tr>
  </tbody>
</table>

<h2 id="oauth-client">Cliente OAuth próprio</h2>
<p>O <code>client_id</code> do re: é a URL de um documento de metadados (CIMD), como o deste site em <code>/oauth/client.json</code>. Com outro bundle id ou outro scheme, você precisa do seu:</p>
<ol>
  <li>Hospede um JSON em HTTPS, com até 5 KB, cujo <code>client_id</code> seja exatamente a URL onde ele está.</li>
  <li>Liste em <code>redirect_uris</code> os redirects do seu app.</li>
  <li>Use essa URL em <code>EXPO_PUBLIC_OAUTH_CLIENT_ID</code>.</li>
</ol>
<pre data-title="client.json"><code>{
  "client_id": "https://example.com/oauth/client.json",
  "client_name": "meu re:",
  "client_uri": "https://example.com",
  "redirect_uris": ["meuapp://oauth/callback"],
  "grant_types": ["authorization_code", "refresh_token"],
  "response_types": ["code"],
  "token_endpoint_auth_method": "none",
  "scope": "full_access emails:send"
}</code></pre>
<p>A tela de consentimento da Resend passa a mostrar o seu host no lugar de <code>tryre.dev</code>.</p>

<h2 id="relay">Relay próprio</h2>
<p>O relay é Node com Postgres. O <code>docker-compose.yml</code> do repositório sobe o Postgres. Depois, rode o relay com Node:</p>
<pre data-title="Terminal"><code>cp .env.example .env
npm install
npm run db:up
npm run build
npm start</code></pre>
<table>
  <thead><tr><th>Variável</th><th>O que é</th></tr></thead>
  <tbody>
    <tr><td><code>DATABASE_URL</code></td><td>Conexão com o Postgres.</td></tr>
    <tr><td><code>PUBLIC_URL</code></td><td>URL pública do relay. A Resend manda os webhooks pra <code>/hook/…</code> nela, então precisa ser HTTPS e acessível da internet.</td></tr>
    <tr><td><code>PORT</code></td><td>Porta HTTP.</td></tr>
    <tr><td><code>EXPO_ACCESS_TOKEN</code></td><td>Opcional. Token de acesso do Expo, se o seu projeto exige push autenticado.</td></tr>
  </tbody>
</table>
<p>Aponte <code>EXPO_PUBLIC_RELAY_URL</code> do app pra <code>PUBLIC_URL</code>. O healthcheck fica em <code>/health</code>.</p>
<div class="callout"><p>O relay nunca recebe token OAuth nem corpo de email. Ele recebe do app o ID do webhook, o signing secret, o código do time (hash), o nome do time e as preferências de alerta. Veja <a href="/docs/alerts#how-it-works">Alertas</a>.</p></div>
`,
      },

      troubleshooting: {
        title: 'Solução de problemas',
        description: 'Sintoma, causa e solução pros problemas mais comuns no re:: push que não chega, sessão expirada, Inbox ausente, domínio pendente e rate limit.',
        lead: 'Sintoma, causa e o que fazer.',
        body: `
<h2 id="no-push">Não recebo notificações</h2>
<p><strong>Causas prováveis:</strong> o evento está desligado, a permissão de notificação foi negada no sistema ou o webhook do re: foi apagado da sua conta.</p>
<ol>
  <li>Abra <strong>Mais › Alertas</strong> e confira se o evento está ligado.</li>
  <li>Se aparecer <strong>Notificações desligadas no aparelho</strong>, toque em <strong>Abrir Ajustes</strong> e permita notificações do re:.</li>
  <li>Se aparecer <strong>Alertas desconectados</strong>, toque em <strong>Reconectar</strong>.</li>
  <li>Toque em <strong>Testar alerta agora</strong>. Se o teste chega e o evento real não, confira o não perturbe e o limite de bounce.</li>
</ol>

<h2 id="session-expired">Sua sessão expirou</h2>
<p><strong>Causa:</strong> a Resend recusou a renovação do token. Normalmente porque o acesso do re: foi revogado no dashboard ou a sessão ficou sem uso por muito tempo.</p>
<p><strong>O que fazer:</strong> entre de novo com a Resend. Alertas e preferências continuam salvos.</p>

<h2 id="inbox-missing">A Inbox não aparece</h2>
<p><strong>Causa:</strong> Inboxes está em beta privado e a sua conta ainda não tem acesso, ou não existe nenhuma inbox criada.</p>
<p><strong>O que fazer:</strong> na aba Inbox, toque em <strong>Pedir acesso na Resend</strong>. Se a tela diz <strong>Nenhuma inbox criada na conta</strong>, crie uma no dashboard. Veja <a href="/docs/inbox">Inbox</a>.</p>

<h2 id="domain-pending">Domínio parado em pendente</h2>
<p><strong>Causa:</strong> a Resend ainda não encontrou todos os registros. Pode ser propagação, registro no nome errado, valor alterado pelo provedor ou proxy ligado.</p>
<p><strong>O que fazer:</strong> abra o domínio e veja qual registro está como <strong>Não encontrado</strong>. Copie o valor de novo, confira o nome e toque em <strong>Verificar agora</strong>. Passadas 72 horas sem os registros, o status vira <strong>Falhou</strong>. Veja <a href="/docs/domains#propagation">problemas comuns</a>.</p>

<h2 id="send-only">“Acesso só de envio”</h2>
<p><strong>Causa:</strong> no login você escolheu <strong>Sending access</strong>, que dá ao app só o escopo <code>emails:send</code>.</p>
<p><strong>O que fazer:</strong> toque em <strong>Entrar de novo com acesso total</strong> e marque <strong>Full access</strong> na tela da Resend.</p>

<h2 id="rate-limited">Limite da API atingido</h2>
<p><strong>Causa:</strong> o time chegou no limite de requisições por segundo da Resend, quase sempre pelo tráfego da sua produção.</p>
<p><strong>O que fazer:</strong> espere a contagem do banner. O app tenta de novo sozinho. Se a tela de erro aparecer, toque em <strong>Tentar de novo</strong>. Veja <a href="/docs/rate-limits">Rate limits</a>.</p>

<h2 id="still-stuck">Ainda com problema</h2>
<p>Veja a página de <a href="/support">Suporte</a> ou <a href="${c.repoUrl}/issues/new/choose">abra uma issue no GitHub</a> com a versão do app (<strong>Ajustes › Sobre</strong>) e, se for sobre um email, o ID dele. Nunca cole tokens nem conteúdo de email. Ideias e votos vão no <a href="${c.feedbackBoardUrl}">quadro de feedback</a>.</p>
`,
      },
    },
  },

  en: {
    label: 'Documentation',
    groups: [
      { t: 'Start', pages: ['index', 'getting-started', 'sign-in'] },
      { t: 'Features', pages: ['alerts', 'inbox', 'domains', 'widgets'] },
      { t: 'Reference', pages: ['rate-limits', 'security', 'self-host', 'troubleshooting'] },
    ],
    pages: {
      index: {
        title: 'Introduction',
        description: 'What re: is: an iOS and Android app for your Resend account, with OAuth sign-in, real-time push, inbox, domains and DNS.',
        lead: 'A mobile client for your Resend account: metrics, emails, inbox, domains and alerts on your phone.',
        body: `
<h2 id="what-it-is">What re: is</h2>
<p>re: is an iOS and Android app for managing a Resend account. You sign in with Resend itself (OAuth), with no API key to paste, and the app talks to Resend’s public API straight from your device.</p>
<p>Day to day, it does three things:</p>
<ul>
  <li><strong>Tells you right away</strong> when something goes wrong: push for <code>email.bounced</code>, <code>email.complained</code>, <code>email.failed</code>, <code>inbox.email.received</code> and <code>domain.updated</code>.</li>
  <li><strong>Lets you act from anywhere</strong>: open an email’s details, suppress an address, revoke an API key, answer support@ from the Inbox.</li>
  <li><strong>Fixes DNS</strong>: copy a pending domain’s records and request verification without opening a laptop.</li>
</ul>
<p>Besides the five tabs (Home, Emails, Inbox, Domains and More), the More tab holds Broadcasts, Templates, Automations, Contacts, Segments and topics, Suppressions, API logs, API keys, Webhooks, API usage and Alerts.</p>

<h2 id="what-it-is-not">What re: is not</h2>
<ul>
  <li><strong>Not an official Resend app.</strong> It’s independent, with no commercial relationship with the company. Problems with your Resend account itself go to <a href="https://resend.com/help">resend.com/help</a>.</li>
  <li><strong>Not a proxy.</strong> API calls leave your phone, with your token, straight to <code>api.resend.com</code>. No server of ours sits in between.</li>
  <li><strong>Not a store for your email.</strong> The only backend is the notification relay, which receives webhooks to build push notifications. It never receives your token, and alert events pass through it only until their notification goes out.</li>
</ul>

<h2 id="platforms">Platforms</h2>
<p>iPhone (App Store) and Android (Google Play), with the same layout on both. The app is in English and Portuguese, switches language instantly in <strong>Settings › Language</strong>, and has a dark (default), light or system theme. The beta is open (TestFlight on iPhone, a Google Play closed test on Android); the store listings are not live yet.</p>

<h2 id="free-and-open">Free and open source</h2>
<p>re: is free, with everything unlocked for everyone: multiple teams, widgets and Live Activity, advanced alert rules, notification actions, Siri and Shortcuts, and alternate icons. No account, no subscription and no purchase. The code is open, and you can run your own relay. See <a href="/en/docs/self-host">Self-hosting</a>.</p>

<h2 id="next-steps">Next steps</h2>
<div class="cards">
  <a class="card" href="/en/docs/getting-started"><b>Getting started</b><span>Install, sign in with Resend and set up alerts</span></a>
  <a class="card" href="/en/docs/sign-in"><b>Authentication and access</b><span>OAuth 2.1 + PKCE, scopes and where the token lives</span></a>
  <a class="card" href="/en/docs/alerts"><b>Alerts and push</b><span>The five events, the relay and the rules</span></a>
  <a class="card" href="/en/docs/inbox"><b>Inbox</b><span>Resend Inboxes, in private beta</span></a>
  <a class="card" href="/en/docs/domains"><b>Domains and DNS</b><span>Statuses, records and verification</span></a>
  <a class="card" href="/en/docs/widgets"><b>Widgets and Live Activity</b><span>Metrics on the home and lock screens</span></a>
  <a class="card" href="/en/docs/rate-limits"><b>Rate limits</b><span>How re: shares the limit with your production</span></a>
  <a class="card" href="/en/docs/security"><b>Security and privacy</b><span>Where each piece of data goes</span></a>
  <a class="card" href="/en/docs/self-host"><b>Self-hosting</b><span>Your own app build and your own relay</span></a>
  <a class="card" href="/en/docs/troubleshooting"><b>Troubleshooting</b><span>Symptom, cause and what to do</span></a>
</div>
`,
      },

      'getting-started': {
        title: 'Getting started',
        description: 'Install re:, sign in with your Resend account through OAuth, pick the access level on the consent screen and turn on alerts during onboarding.',
        lead: 'From install to your first push in a few minutes.',
        body: `
<h2 id="install">Install</h2>
<p>re: will be on the App Store and Google Play. The store listings are not live yet: the links will show up here and on <a href="/en">tryre.dev</a> once they’re published.</p>
${c.testflightUrl ? `<p><strong>iPhone, now:</strong> the beta is open on TestFlight. Install the <a href="https://apps.apple.com/app/testflight/id899247664">TestFlight</a> app and open <a href="${c.testflightUrl}">${c.testflightUrl.replace(/^https?:\/\//, '')}</a> on your iPhone. No invite needed.</p>` : ''}
${c.androidBetaFormUrl ? `<p><strong>Android, now:</strong> the app is in a Google Play closed test. <a href="${c.androidBetaFormUrl}">Request an invite</a> with the Google account email on your Android, and the link to join arrives by email.</p>` : ''}
<!-- TODO: replace with real links once c.appStoreUrl and c.playStoreUrl exist -->
<p>You need a Resend account with at least one team. There’s no re: account to create.</p>

<h2 id="sign-in">Sign in with Resend</h2>
<ol class="steps">
  <li><h3>Tap Sign in with Resend</h3><p>The app opens Resend’s authorization page in the system’s secure browser. You type your password on Resend, never in re:.</p></li>
  <li><h3>Pick the team</h3><p>The consent screen is Resend’s. It shows the team picker and the client host (<code>tryre.dev</code>). Each authorization covers one team.</p></li>
  <li><h3>Pick the access level</h3><p>Choose <strong>Full access</strong>. With <strong>Sending access</strong> (<code>emails:send</code>) the app can only send email and shows the <strong>Sending access only</strong> screen. See <a href="/en/docs/sign-in#scopes">scopes</a>.</p></li>
  <li><h3>Confirm on Resend</h3><p>Once you authorize, Resend sends you back to the app, which exchanges the code for a token and keeps it in the device’s secure storage.</p></li>
</ol>
<p>The app follows the system language. You can switch with the PT · EN picker on the sign-in screen or later in <strong>Settings › Language</strong>.</p>

<h2 id="onboarding">Onboarding</h2>
<p>Four screens, all skippable:</p>
<ol>
  <li><strong>What we found.</strong> Verified and pending domains, sends over the last 7 days and whether the account has an inbox.</li>
  <li><strong>Notifications.</strong> The app asks for notification permission and creates a webhook on your account pointing to the relay (<code>${c.relayHost}</code>).</li>
  <li><strong>Events.</strong> The recommended events come checked. Rules (bounce limit, do not disturb) live in <strong>More › Alerts</strong>.</li>
  <li><strong>All set.</strong> A quick tour of alert rules, widgets and multiple teams, and the <strong>Open re:</strong> button.</li>
</ol>

<h2 id="notification-permission">Notification permission</h2>
<p>It’s the only permission requested during onboarding. re: does no tracking, so there’s no ATT prompt on iOS. Face ID is only requested when you turn on the lock in <strong>Settings › Security</strong>.</p>
<p>If you tap <strong>Not now</strong>, nothing is created on your account. To turn it on later, open <strong>More › Alerts</strong> and tap <strong>Turn on notifications</strong>. If the permission was denied in the system, the app shows <strong>Notifications are off on this device</strong> with a shortcut to <strong>Open Settings</strong>.</p>
<div class="callout"><p>You can send yourself a test push anytime from <strong>More › Alerts › Send a test alert</strong>.</p></div>
`,
      },

      'sign-in': {
        title: 'Authentication and access',
        description: 'How re: authenticates: OAuth 2.1 with PKCE, a public client identified by CIMD, the full_access and emails:send scopes, token storage and revocation.',
        lead: 'Resend’s official OAuth. No API key on your phone.',
        body: `
<h2 id="oauth">OAuth 2.1 + PKCE</h2>
<p>re: uses Resend’s authorization flow (“Sign in with Resend”) with PKCE. It’s a public client: there’s no client secret shipped in the app. Every sign-in generates a fresh <code>code_verifier</code>, so only the app that started the flow can exchange the code for a token. The redirect back to the app uses its own scheme, <code>re://oauth/callback</code>.</p>

<h2 id="client-id">Client ID (CIMD)</h2>
<p>The client is identified by a metadata document (CIMD) hosted on our domain. The document’s URL is the <code>client_id</code> itself:</p>
<pre data-title="client_id"><code>${c.siteUrl}/oauth/client.json</code></pre>
<p>That’s why Resend’s consent screen shows the host <code>tryre.dev</code>. The document is public and lists the client name, the allowed redirects and the scopes.</p>
<!-- TODO: the app still uses a development client_id registered via DCR; confirm the launch build uses the CIMD URL -->

<h2 id="scopes">Scopes</h2>
<table>
  <thead><tr><th>Scope</th><th>On Resend</th><th>In re:</th></tr></thead>
  <tbody>
    <tr><td><code>full_access</code></td><td>Full access</td><td>Everything: metrics, emails, Inbox, domains, alerts, broadcasts, contacts, templates, logs, webhooks and API keys.</td></tr>
    <tr><td><code>emails:send</code></td><td>Sending access</td><td>Sending email only. The app shows <strong>Sending access only</strong> and a <strong>Sign in again with full access</strong> button.</td></tr>
  </tbody>
</table>
<p>With <code>full_access</code> the app reads what the dashboard sees, but only changes something when you tap. Destructive actions ask for confirmation, and Face ID if you turn on <strong>Ask for Face ID on destructive actions</strong>. The app sums this up in <strong>Settings › What can re: access?</strong>.</p>

<h2 id="token-storage">Where the token lives</h2>
<p>The access and refresh tokens stay on the device only, in the system’s secure storage: the Keychain on iOS and the Keystore on Android. On iOS the item is marked “this device only”, so it’s not included in backups or moved to another iPhone. The token is never sent to the relay or to any server of ours.</p>

<h2 id="token-lifetime">Lifetime and refresh</h2>
<ul>
  <li>The access token lasts 15 minutes and renews on its own.</li>
  <li>The refresh token rotates on every renewal. As long as you use the app, the session stays alive.</li>
  <li>Renewals for the same team go through a single queue. Reusing an old refresh token makes Resend revoke the whole authorization, and the app prevents that.</li>
  <li>Widgets never refresh the token. See <a href="/en/docs/widgets#how-data-gets-there">Widgets</a>.</li>
</ul>
<p>If Resend refuses a renewal, the session expires and the app asks you to sign in again. Alerts and preferences stay saved.</p>

<h2 id="revoke">Revoke access</h2>
<p>From the app: <strong>Settings › Sign out</strong> revokes access on Resend right away and deletes the token from the device. With multiple teams, <strong>Sign out of this team</strong> revokes only the active team.</p>
<p>From the Resend dashboard: remove re:’s authorization from the list of connected applications. On the next call, the app gets the refusal and goes back to the sign-in screen.</p>
<!-- TODO: confirm the exact path in the Resend dashboard where authorized OAuth apps are listed -->
<div class="callout warn"><p>Leaving a team in the app removes its alerts webhook before revoking access. Revoking from the Resend dashboard doesn’t: for that, see <a href="/en/docs/alerts#remove">removing everything</a>.</p></div>
`,
      },

      alerts: {
        title: 'Alerts and push',
        description: 'How re: turns Resend webhooks into push notifications: the five events, the relay, svix verification, advanced rules and how to remove everything.',
        lead: 'Resend doesn’t send push. re: creates a webhook on your account and a relay turns each event into a notification.',
        body: `
<h2 id="events">Events</h2>
<table>
  <thead><tr><th>Event</th><th>In the app</th><th>When it fires</th></tr></thead>
  <tbody>
    <tr><td><code>email.bounced</code></td><td>Bounce</td><td>The recipient’s server permanently rejected the email.</td></tr>
    <tr><td><code>email.complained</code></td><td>Marked as spam</td><td>The recipient marked the email as spam.</td></tr>
    <tr><td><code>email.failed</code></td><td>Send failed</td><td>Resend couldn’t send the email.</td></tr>
    <tr><td><code>inbox.email.received</code></td><td>Email received</td><td>A message arrived in an inbox (Inboxes, beta).</td></tr>
    <tr><td><code>domain.updated</code></td><td>Domain changed</td><td>A domain’s status changed, for example from pending to verified.</td></tr>
    <tr><td><code>email.delivery_delayed</code></td><td>Delivery delayed</td><td>The recipient’s server hasn’t accepted the email yet and Resend keeps retrying.</td></tr>
    <tr><td><code>email.suppressed</code></td><td>Send suppressed</td><td>The recipient is on the account’s suppression list, so the email didn’t go out.</td></tr>
    <tr><td><code>domain.deleted</code></td><td>Domain removed</td><td>A domain was deleted from the account.</td></tr>
    <tr><td><code>inbox.thread.assigned</code></td><td>Thread assigned</td><td>An inbox thread was assigned to someone on the team (Inboxes, beta).</td></tr>
  </tbody>
</table>
<p>Turn each one on or off in <strong>More › Alerts</strong>. The last four start off.</p>

<h2 id="how-it-works">How it works</h2>
<ol class="steps">
  <li><h3>The app creates the webhook</h3><p>Using your token, the app creates a webhook on your Resend account with a URL unique to your team at <code>https://${c.relayHost}/hook/…</code>. It sends the relay the webhook ID, its signing secret, a team code (SHA-256 of the ID), the team name and your preferences.</p></li>
  <li><h3>Resend calls the relay</h3><p>Every event arrives signed. The relay checks the <code>svix-id</code>, <code>svix-timestamp</code> and <code>svix-signature</code> headers against the signing secret, stores the event and answers 200.</p></li>
  <li><h3>Rules run in a queue</h3><p>Off the webhook’s path, the relay applies your rules: enabled events, bounce limit, do not disturb and grouping. If sending fails, the event stays stored and is retried.</p></li>
  <li><h3>The push goes out</h3><p>The relay writes the text in the device’s language and delivers it through Expo Push, which uses APNs (Apple) and FCM (Google).</p></li>
</ol>

<h2 id="relay-data">What the relay stores</h2>
<ul>
  <li>The device push token and language.</li>
  <li>A team code (SHA-256 of the team ID), the team name as shown in the app, the webhook ID and the signing secret.</li>
  <li>Alert preferences (events, limit, do not disturb, time zone, VIP addresses, domains muted for up to 7 days) and counters for the rules.</li>
  <li>From each alert event, only recipient, sender, subject, IDs, domain name and status, the bounce class (such as Permanent/General, without the server’s message) and, for an assigned thread, the assignee’s address, until the notification goes out. Of <code>email.sent</code>, only the count.</li>
</ul>
<p>It <strong>never receives</strong> your Resend token or email bodies and attachments. The notification shows the team name, the recipient or sender and the subject (or the domain), and carries the team code and email IDs for its actions. It passes through Expo, Apple and Google. A device that hasn’t opened the app in 180 days is deleted from the relay.</p>

<h2 id="rules">Advanced rules</h2>
<ul>
  <li><strong>Bounce limit.</strong> Alerts when the last hour’s bounce rate goes over the value you pick, with at least 20 sends in the window.</li>
  <li><strong>Do not disturb.</strong> Silences by time and weekday. Events from that period become a summary at a set time. Bounces over the limit can break through, and email from VIP addresses alerts right away.</li>
  <li><strong>Grouping.</strong> Several similar events become one notification.</li>
  <li><strong>On-call mode.</strong> Ignores do not disturb and sends right away, without waiting for grouping, at high priority: Time Sensitive on iOS and the “oncall” channel on Android.</li>
</ul>

<h2 id="disconnected">Alerts disconnected</h2>
<p>If re:’s webhook is deleted from your account (in the dashboard or through the API), no push arrives. The app detects it and shows <strong>Alerts disconnected</strong>. Tap <strong>Reconnect</strong>: the app creates a new webhook, with a new signing secret, and sends it to the relay.</p>

<h2 id="remove">Remove everything</h2>
<ul>
  <li><strong>Turn off on this device</strong> (in <strong>More › Alerts</strong>): re:’s webhook leaves your account and the push stops.</li>
  <li><strong>Erase my relay data</strong>: removes re:’s webhooks from every team connected in the app and deletes everything the relay has for this device. It’s immediate.</li>
  <li>From the dashboard: delete the webhook pointing to <code>${c.relayHost}</code>.</li>
</ul>
`,
      },

      inbox: {
        title: 'Inbox',
        description: 'Read and reply to your account’s email in re: with Resend Inboxes, in private beta: threads, labels, drafts, replies and forwarding.',
        lead: 'The email client for your Resend account, built on Inboxes.',
        body: `
<h2 id="beta">Inboxes is in private beta</h2>
<p>re:’s Inbox runs on Inboxes, a Resend API that is still in private beta. Access is granted per account, at Resend’s discretion. The API may change before general availability, and the app is updated to keep up.</p>

<h2 id="get-access">How to get access</h2>
<ol class="steps">
  <li><h3>Open the Inbox tab</h3><p>Without access, it shows <strong>No access to Inboxes</strong> and what changes once it’s enabled.</p></li>
  <li><h3>Tap Request access at Resend</h3><p>It opens the Resend dashboard at Settings › Labs, where you request early access.</p></li>
  <li><h3>Wait for it to be enabled</h3><p>re: checks access every time you open the app. Once Resend enables it, the Inbox shows up without an app update.</p></li>
</ol>
<p>With access but no inbox created, the app shows <strong>No inboxes in this account</strong>. Create the first one in the Resend dashboard.</p>

<h2 id="what-you-can-do">What you can do</h2>
<ul>
  <li><strong>Threads.</strong> Grouped conversations with unread counts. Inbox, Drafts, Sent, Archive, Spam and Trash folders.</li>
  <li><strong>Multiple inboxes.</strong> Switch between them at the top of the screen (<strong>Switch inbox</strong>).</li>
  <li><strong>Organize.</strong> Archive, move to inbox, mark as unread and apply labels.</li>
  <li><strong>Reply and forward.</strong> Replies stay in the thread, with attachments shown in the conversation.</li>
  <li><strong>Drafts.</strong> Saved on Resend, so you pick up where you left off on another device.</li>
</ul>
<p>Labels are yours, created per inbox, and don’t reuse the app’s status colors.</p>

<h2 id="notifications">Push and replying from the notification</h2>
<p>Turn on <code>inbox.email.received</code> in <strong>More › Alerts</strong> to get a push when email arrives. You can reply straight from the notification without opening the app.</p>
<p>During do not disturb, email from VIP addresses still alerts right away.</p>

<h2 id="without-access">Without access</h2>
<p>Without Inboxes enabled, the tab stays visible with the beta screen. The rest of the app works normally, and <code>inbox.email.received</code> simply never fires.</p>
<div class="callout"><p>Resend beta features may change or go away at Resend’s discretion. See the <a href="/en/terms">Terms</a>.</p></div>
`,
      },

      domains: {
        title: 'Domains and DNS',
        description: 'Resend domain statuses in re:, how to read and copy DNS records, using Verify now, and fixing common DNS propagation problems.',
        lead: 'See each domain’s status, copy the records and request verification from your phone.',
        body: `
<h2 id="statuses">Statuses</h2>
<table>
  <thead><tr><th>In the API</th><th>In the app</th><th>What it means</th></tr></thead>
  <tbody>
    <tr><td><code>not_started</code></td><td>Not started</td><td>The domain was added, but verification hasn’t been requested.</td></tr>
    <tr><td><code>pending</code></td><td>Pending</td><td>Resend is looking for the records.</td></tr>
    <tr><td><code>verified</code></td><td>Verified</td><td>Ready to send.</td></tr>
    <tr><td><code>partially_verified</code></td><td>Partial</td><td>One capability (sending or receiving), or one of the sending records, verified and the other didn’t.</td></tr>
    <tr><td><code>partially_failed</code></td><td>Partial</td><td>Verified, but sending or receiving failed.</td></tr>
    <tr><td><code>failed</code></td><td>Failed</td><td>Resend didn’t find the records within 72 hours.</td></tr>
    <tr><td><code>temporary_failure</code></td><td>Temporary failure</td><td>A previously verified domain stopped answering. Resend keeps checking for 72 hours before marking it failed.</td></tr>
  </tbody>
</table>
<p>Turn on <code>domain.updated</code> in <strong>More › Alerts</strong> to know when the status changes.</p>

<h2 id="dns-records">DNS records</h2>
<p>Tap a domain to see its <strong>DNS records</strong>. The app shows exactly what Resend asks for on that domain: type, name, value, priority (for MX) and each record’s status.</p>
<ul>
  <li><strong>SPF</strong>: a TXT listing the authorized servers and an MX that receives bounces and complaints, usually on the <code>send</code> subdomain.</li>
  <li><strong>DKIM</strong>: a TXT with the public key, at <code>resend._domainkey</code>.</li>
  <li><strong>DMARC</strong>: recommended by Resend, not required to verify.</li>
  <li><strong>Receiving</strong>: an extra MX, if the domain receives email.</li>
</ul>
<p>Newer domains may get CNAMEs instead of the SPF TXT/MX pair. Always follow what the screen shows.</p>

<h2 id="copy">Copy values</h2>
<p>Each record has two buttons: copy name and copy value. Paste into your DNS provider exactly as copied, with no extra quotes or spaces.</p>
<div class="callout"><p>Some DNS providers append the domain to the name. If yours does, paste only the part before the domain.</p></div>

<h2 id="verify">Verify now</h2>
<p>After creating the records, tap <strong>Verify now</strong>. Resend checks DNS and the status updates on its own. If it failed, the button becomes <strong>Verify again</strong>.</p>
<p>The same screen lets you turn open and click tracking on or off and delete the domain. Deleting makes sends from that domain fail right away. The records stay at your provider.</p>

<h2 id="propagation">Common problems</h2>
<ul>
  <li><strong>It takes time.</strong> It usually verifies in about 15 minutes, but propagation can take up to 72 hours.</li>
  <li><strong>Record in the wrong place.</strong> SPF records go on the subdomain shown (e.g. <code>send</code>), not the root.</li>
  <li><strong>Cloudflare proxy.</strong> Set the records to “DNS only”.</li>
  <li><strong>CNAME conflict.</strong> A CNAME can’t share a name with an A, TXT or MX record.</li>
  <li><strong>DNS split across providers.</strong> Create the records at the provider that serves your nameservers.</li>
  <li><strong>MX region.</strong> The region in the MX value must match the domain’s region.</li>
</ul>
<p>More cases in <a href="https://resend.com/docs/knowledge-base/what-if-my-domain-is-not-verifying">Resend’s guide</a>.</p>
`,
      },

      widgets: {
        title: 'Widgets and Live Activity',
        description: 're: widgets, Live Activity and lock screen: what they show, how they get data without refreshing the token, and how to add them on iOS and Android.',
        lead: 'Account metrics on your home and lock screens.',
        body: `
<h2 id="what-they-show">What they show</h2>
<p>Widgets show the active team’s metrics for the day, such as sent today and bounce rate, with the time of the last update. The Live Activity and Dynamic Island follow an ongoing event on the lock screen.</p>
<!-- TODO: define sizes, each widget’s metrics, and what starts and ends the Live Activity -->
<p>Below a certain size, the widget uses only the brand’s “:” instead of the logo.</p>

<h2 id="how-data-gets-there">How data gets there</h2>
<p>The widget never talks to the Resend API and never refreshes the OAuth token. The refresh token rotates on every use, and two renewals in parallel can make Resend revoke the whole authorization.</p>
<p>So the flow is one-way:</p>
<ol>
  <li>The app, while open, writes a summary of the metrics to a space shared with the widget (an App Group on iOS).</li>
  <li>The widget only reads that summary, including the language picked in the app.</li>
</ol>
<!-- TODO: background refresh via silent push from the relay is planned; document it once it ships -->
<div class="callout"><p>If a widget looks stale, open the app. That writes a fresh summary.</p></div>

<h2 id="add-ios">Add on iPhone</h2>
<ol class="steps">
  <li><h3>Home screen</h3><p>Touch and hold an empty area, tap <strong>Edit › Add Widget</strong>, search for “re:” and pick a size.</p></li>
  <li><h3>Lock screen</h3><p>Touch and hold the lock screen, tap <strong>Customize › Lock Screen</strong> and add the re: widget to the widget area.</p></li>
  <li><h3>Live Activity</h3><p>Make sure <strong>Live Activities</strong> is on for re: in <strong>iOS Settings › re:</strong>.</p></li>
</ol>

<h2 id="add-android">Add on Android</h2>
<ol class="steps">
  <li><h3>Open the widget list</h3><p>Touch and hold an empty area of the home screen and tap <strong>Widgets</strong>. The exact name varies by manufacturer.</p></li>
  <li><h3>Pick re:</h3><p>Drag the widget to the home screen and resize it.</p></li>
</ol>
`,
      },

      'rate-limits': {
        title: 'Rate limits',
        description: 'Resend’s 10 req/s limit is per team and shared with your production. How re: avoids causing 429s and what you see when the team is rate-limited.',
        lead: 'The API limit belongs to the team, not the app. re: uses little of it on purpose.',
        body: `
<h2 id="shared-limit">A limit shared with your production</h2>
<p>Resend limits the API to 10 requests per second per team (the default; Resend can raise it on request). The limit covers every API key and OAuth grant on the team. In other words, re: and your backend draw from the same bucket.</p>
<p>If one client burns through the limit, the one that gets the 429 may be your production system. re: is built not to be that client.</p>

<h2 id="how-re-behaves">How re: behaves</h2>
<ul>
  <li><strong>Its own 4 req/s ceiling.</strong> The app spaces requests 250 ms apart, well under the limit.</li>
  <li><strong>Pauses before the limit.</strong> The app reads <code>ratelimit-remaining</code> and <code>ratelimit-reset</code> on every response. When 2 or fewer requests are left, it pauses until the window resets.</li>
  <li><strong>Honors <code>retry-after</code>.</strong> On a 429, it waits the requested time and retries at most 2 times.</li>
  <li><strong>Caching.</strong> Lists are cached for 30 to 60 seconds and aren’t reloaded on every screen change. Metrics already come with up to 15 minutes of caching from Resend itself.</li>
  <li><strong>No aggressive polling.</strong> Alerts arrive by webhook, so the app doesn’t query the API in the background.</li>
</ul>
<pre data-title="Headers read on every response"><code>ratelimit-limit
ratelimit-remaining
ratelimit-reset
retry-after
x-resend-daily-quota
x-resend-monthly-quota</code></pre>

<h2 id="usage-screen">API usage</h2>
<p>In <strong>More › API usage</strong> you see what the latest responses reported: requests left in the window, when it resets, how many requests re: made in the last minute, and the daily and monthly sending quotas. The daily quota only exists on Resend’s free plan.</p>
<p>With multiple teams, each team has its own limit and quota.</p>

<h2 id="cost">Who pays for the calls</h2>
<p>Calls leave your phone, with your token, straight to Resend. They don’t go through any server of ours, so API volume costs us nothing and re: adds no artificial limit on top of Resend’s.</p>

<h2 id="when-limited">When the team is rate-limited</h2>
<p>If your backend is already using up the limit, re: waits longer. You’ll see:</p>
<ul>
  <li>A banner, <strong>API limit reached. Retrying in …</strong>, with a countdown.</li>
  <li>If retries run out, the error screen: <strong>Resend is limiting your team requests for a few seconds</strong>, with <strong>Try again</strong>.</li>
</ul>
<div class="callout"><p>Your sending isn’t affected by the app. If 429s are frequent in production, ask Resend for a higher limit for the team.</p></div>
`,
      },

      security: {
        title: 'Security and privacy',
        description: 'Where each piece of data goes in re:: your device, the notification relay, Resend, analytics without email data and the feedback widget. How to delete it.',
        lead: 'What stays on your device, what goes through the relay and what never leaves Resend.',
        body: `
<h2 id="data-flow">Data flow</h2>
<table>
  <thead><tr><th>Where</th><th>What’s there</th><th>What’s never there</th></tr></thead>
  <tbody>
    <tr><td>Your device</td><td>OAuth tokens (Keychain/Keystore), cached lists and metrics, and app preferences.</td><td>API keys. re: never asks for one.</td></tr>
    <tr><td>Relay (<code>${c.relayHost}</code>)</td><td>Push token, language, team code (hash), team name, webhook ID, signing secret, alert preferences and counters. Recipient, sender, subject, bounce class and thread assignee of alert events only until the push goes out.</td><td>Your Resend token, email bodies and attachments.</td></tr>
    <tr><td>Resend</td><td>Your account, as always: emails, domains, inboxes and the webhook re: creates.</td><td>Nothing from re: beyond what the API receives.</td></tr>
    <tr><td>Analytics (PostHog)</td><td>Usage events (screen opened, filter changed, alert enabled) with a random device ID and a hashed team code.</td><td>Email content, addresses, subjects, domains, tokens and advertising identifiers.</td></tr>
    <tr><td>fdbk.online</td><td>What you write in the feedback and bug widget, and your email if you provide it.</td><td>Any data from your Resend account.</td></tr>
  </tbody>
</table>
<p>The full version is in the <a href="/en/privacy">Privacy Policy</a>.</p>

<h2 id="api-calls">API calls</h2>
<p>The app talks straight to <code>api.resend.com</code> with the device’s token. No server of ours sits in between, so emails, threads and contacts never pass through us.</p>

<h2 id="relay-security">Relay</h2>
<p>The relay only accepts events with a valid <code>svix-*</code> signature for that webhook’s signing secret. It runs on our own server at Hetzner, doesn’t proxy the API and keeps only what it needs to send the push. Details in <a href="/en/docs/alerts#how-it-works">Alerts</a>.</p>

<h2 id="app-lock">App lock</h2>
<p>In <strong>Settings › Security</strong>:</p>
<ul>
  <li><strong>Open with Face ID</strong> (or Touch ID and fingerprint) requires biometrics to open the app.</li>
  <li><strong>Ask for Face ID on destructive actions</strong> confirms before deleting, revoking or suppressing.</li>
</ul>
<p>With the lock on, the app switcher shows a cover instead of your data. Notification actions follow the lock too: on iPhone the system asks you to unlock first; on Android the button opens the app, behind the lock.</p>

<h2 id="email-content">Email content</h2>
<p>An email’s HTML is treated as untrusted. It opens with no JavaScript, no forms and no redirects, and only a link you tap leaves the app, in the in-app browser. Remote images stay blocked, because they tell the sender the email was opened and from where. Tap <strong>Load images</strong> to see them once, or <strong>Always from this sender</strong>. That list stays on your device.</p>

<h2 id="analytics">Analytics</h2>
<p>To turn it off: <strong>Settings › Privacy › Share usage data</strong>. re: has no advertising SDKs, does no cross-app tracking and doesn’t use location.</p>

<h2 id="delete-data">Delete your data</h2>
<ul>
  <li><strong>Relay data</strong>: <strong>More › Alerts › Erase my relay data</strong>. Removes re:’s webhooks from the connected teams and deletes everything the relay has for the device, immediately.</li>
  <li><strong>Resend access</strong>: <strong>Settings › Sign out</strong> revokes the token on Resend and deletes it from the device.</li>
  <li><strong>Local cache</strong>: signing out or uninstalling the app deletes it.</li>
  <li><strong>LGPD and GDPR requests</strong>: write to ${v(c.contactEmail)}. We answer within 15 days.</li>
</ul>
`,
      },

      'self-host': {
        title: 'Self-hosting',
        description: 're: is open source. How to compile your own build of the app, register your own OAuth client with a CIMD and run your own relay with Node and Postgres.',
        lead: 'The code is open. You can build the app with your own developer account and point it at a relay of your own.',
        body: `
<h2 id="source">The code</h2>
<p>The app and the relay are open source, under the license published in the repository. ${c.repoUrl ? `The code is at <a href="${c.repoUrl}">${c.repoUrl.replace(/^https?:\/\//, '')}</a>.` : 'The repository link shows up here once it’s published.'}</p>
${c.repoUrl ? '' : '<!-- TODO: repoUrl in site.config.mjs -->'}
<p>You don’t need any of this to use re:. The store app is already free and complete. This page is for whoever wants their own build or their own relay.</p>

<h2 id="app-build">App build</h2>
<p>The app is Expo (React Native). The published build uses OPrimoDev’s identifier and Apple team, which you can’t sign with. To build your own:</p>
<ul>
  <li>In <code>app.json</code>, change the <code>bundleIdentifier</code> (iOS), the <code>package</code> (Android) and the <code>appleTeamId</code>.</li>
  <li>In <code>eas.json</code>, change the submit <code>appleTeamId</code> and your Play account details.</li>
</ul>

<h2 id="env">Environment variables</h2>
<table>
  <thead><tr><th>Variable</th><th>What it is</th></tr></thead>
  <tbody>
    <tr><td><code>EXPO_PUBLIC_RELAY_URL</code></td><td>URL of the relay that receives the webhooks and sends the push.</td></tr>
    <tr><td><code>EXPO_PUBLIC_WEB_URL</code></td><td>Site with the terms, privacy policy and support, opened by the app’s links.</td></tr>
    <tr><td><code>EXPO_PUBLIC_OAUTH_CLIENT_ID</code></td><td>URL of your OAuth client document (CIMD). See below.</td></tr>
    <tr><td><code>EXPO_PUBLIC_POSTHOG_KEY</code></td><td>PostHog key. Left empty, the app sends no analytics.</td></tr>
  </tbody>
</table>

<h2 id="oauth-client">Your own OAuth client</h2>
<p>re:’s <code>client_id</code> is the URL of a metadata document (CIMD), like this site’s at <code>/oauth/client.json</code>. With a different bundle id or scheme, you need your own:</p>
<ol>
  <li>Host a JSON file over HTTPS, up to 5 KB, whose <code>client_id</code> is exactly the URL it’s served from.</li>
  <li>List your app’s redirects in <code>redirect_uris</code>.</li>
  <li>Use that URL as <code>EXPO_PUBLIC_OAUTH_CLIENT_ID</code>.</li>
</ol>
<pre data-title="client.json"><code>{
  "client_id": "https://example.com/oauth/client.json",
  "client_name": "my re:",
  "client_uri": "https://example.com",
  "redirect_uris": ["myapp://oauth/callback"],
  "grant_types": ["authorization_code", "refresh_token"],
  "response_types": ["code"],
  "token_endpoint_auth_method": "none",
  "scope": "full_access emails:send"
}</code></pre>
<p>Resend’s consent screen then shows your host instead of <code>tryre.dev</code>.</p>

<h2 id="relay">Your own relay</h2>
<p>The relay is Node with Postgres. The repository’s <code>docker-compose.yml</code> starts Postgres. Then run the relay with Node:</p>
<pre data-title="Terminal"><code>cp .env.example .env
npm install
npm run db:up
npm run build
npm start</code></pre>
<table>
  <thead><tr><th>Variable</th><th>What it is</th></tr></thead>
  <tbody>
    <tr><td><code>DATABASE_URL</code></td><td>Postgres connection string.</td></tr>
    <tr><td><code>PUBLIC_URL</code></td><td>The relay’s public URL. Resend posts webhooks to <code>/hook/…</code> on it, so it must be HTTPS and reachable from the internet.</td></tr>
    <tr><td><code>PORT</code></td><td>HTTP port.</td></tr>
    <tr><td><code>EXPO_ACCESS_TOKEN</code></td><td>Optional. Expo access token, if your project requires authenticated push.</td></tr>
  </tbody>
</table>
<p>Point the app’s <code>EXPO_PUBLIC_RELAY_URL</code> at <code>PUBLIC_URL</code>. The healthcheck is at <code>/health</code>.</p>
<div class="callout"><p>The relay never receives OAuth tokens or email bodies. From the app it gets the webhook ID, the signing secret, the team code (a hash), the team name and the alert preferences. See <a href="/en/docs/alerts#how-it-works">Alerts</a>.</p></div>
`,
      },

      troubleshooting: {
        title: 'Troubleshooting',
        description: 'Symptom, cause and fix for the most common problems in re:: missing push, expired session, missing Inbox, domain stuck pending and rate limits.',
        lead: 'Symptom, cause and what to do.',
        body: `
<h2 id="no-push">I don’t get notifications</h2>
<p><strong>Likely causes:</strong> the event is off, notification permission was denied in the system, or re:’s webhook was deleted from your account.</p>
<ol>
  <li>Open <strong>More › Alerts</strong> and check that the event is on.</li>
  <li>If you see <strong>Notifications are off on this device</strong>, tap <strong>Open Settings</strong> and allow notifications for re:.</li>
  <li>If you see <strong>Alerts disconnected</strong>, tap <strong>Reconnect</strong>.</li>
  <li>Tap <strong>Send a test alert</strong>. If the test arrives and the real event doesn’t, check do not disturb and the bounce limit.</li>
</ol>

<h2 id="session-expired">Your session expired</h2>
<p><strong>Cause:</strong> Resend refused to renew the token. Usually because re:’s access was revoked in the dashboard or the session went unused for too long.</p>
<p><strong>What to do:</strong> sign in with Resend again. Alerts and preferences stay saved.</p>

<h2 id="inbox-missing">The Inbox doesn’t show up</h2>
<p><strong>Cause:</strong> Inboxes is in private beta and your account doesn’t have access yet, or no inbox has been created.</p>
<p><strong>What to do:</strong> in the Inbox tab, tap <strong>Request access at Resend</strong>. If the screen says <strong>No inboxes in this account</strong>, create one in the dashboard. See <a href="/en/docs/inbox">Inbox</a>.</p>

<h2 id="domain-pending">Domain stuck on pending</h2>
<p><strong>Cause:</strong> Resend hasn’t found all the records yet. It may be propagation, a record under the wrong name, a value changed by the provider, or a proxy turned on.</p>
<p><strong>What to do:</strong> open the domain and see which record shows <strong>Not found</strong>. Copy the value again, check the name and tap <strong>Verify now</strong>. After 72 hours without the records, the status becomes <strong>Failed</strong>. See <a href="/en/docs/domains#propagation">common problems</a>.</p>

<h2 id="send-only">“Sending access only”</h2>
<p><strong>Cause:</strong> at sign-in you chose <strong>Sending access</strong>, which gives the app only the <code>emails:send</code> scope.</p>
<p><strong>What to do:</strong> tap <strong>Sign in again with full access</strong> and choose <strong>Full access</strong> on the Resend screen.</p>

<h2 id="rate-limited">API limit reached</h2>
<p><strong>Cause:</strong> the team hit Resend’s requests-per-second limit, almost always because of your production traffic.</p>
<p><strong>What to do:</strong> wait for the banner’s countdown. The app retries on its own. If the error screen shows up, tap <strong>Try again</strong>. See <a href="/en/docs/rate-limits">Rate limits</a>.</p>

<h2 id="still-stuck">Still stuck</h2>
<p>Check the <a href="/en/support">Support</a> page or <a href="${c.repoUrl}/issues/new/choose">open a GitHub issue</a> with the app version (<strong>Settings › About</strong>) and, if it’s about an email, its ID. Never paste tokens or email content. Ideas and votes go on the <a href="${c.feedbackBoardUrl}">feedback board</a>.</p>
`,
      },
    },
  },
});
