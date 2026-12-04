# White label v0.7 — marca por empresa

## Entrega

- ADMIN: `/admin/marcas`, com seleção de empresa e acesso pelo card de Empresas.
- Gestor/proprietário: `/app/marca`, respeitando liberação do ADMIN e recursos do plano.
- Nome de exibição, logo principal, alternativa para fundo escuro, ícone, capa, apresentação e contatos.
- Cor principal com contraste validado; apoios derivados automaticamente; fontes editorial e de sistema.
- Prévia em largura de celular/computador. A prévia é ilustrativa e não cria reservas.
- Rascunho privado; publicação explícita da versão salva; restaurar padrão publica uma nova versão.
- Histórico: carregar uma versão anterior gera rascunho, que precisa ser publicado depois da revisão.
- Liberação de edição ao proprietário/gestor por empresa; recursos configuráveis por plano.
- Auditoria de envio de imagem, rascunho, publicação, restauração, permissões e regras de plano.
- Marca publicada aplicada ao painel do salão, à página pública e a `/entrar/:slug`.
- Entrada por marca verifica vínculo ativo e direciona à empresa do link. Marca não concede acesso.
- Favicon da marca é restaurado ao sair do contexto. ADMIN e login genérico mantêm a marca da plataforma.

## Ativação

1. Aplicar [SQL 10](sql/10_white_label.sql) inteiro no projeto Supabase correto, após os SQLs de fundação existentes. Não repetir SQLs 1 e 2.
2. Executar [SQL 11](sql/11_verificar_white_label.sql). Ele retorna uma linha: `resultado=OK` e `verificacoes_com_erro=[]`.
3. Publicar/atualizar no Lovable.
4. Entrar no ADMIN → Marca e experiência → selecionar empresa.
5. Revisar os recursos do plano e, se desejado, liberar edição para proprietário/gestor.
6. Personalizar, salvar rascunho, conferir a prévia e publicar.
7. Conferir painel, página pública habilitada e link de entrada `/entrar/:slug` em outra sessão.

A conexão administrativa disponível não inclui o projeto hospedado. O SQL foi preparado e testado com fixtures locais; não foi aplicado em produção nesta entrega.

## Padrões iniciais dos planos

Na primeira aplicação, o plano Profissional recebe identidade, tema e apresentação/contatos liberados. Essencial começa sem personalização. Remover assinatura e domínio próprio começam desabilitados em todos os planos. O ADMIN pode ajustar essas permissões; isso não muda preços, cobranças nem a assinatura da empresa. Reaplicar o SQL não sobrescreve regras já cadastradas.

A edição pelos gestores começa bloqueada por empresa até o ADMIN liberá-la. Os recursos efetivos combinam plano e permissão; cores/identidade publicadas deixam de ser aplicadas se o plano perder a liberação. O rascunho e o histórico permanecem preservados. O ADMIN pode preparar conteúdo, mas a experiência publicada sempre respeita as liberações do plano.

## Imagens, proteção e limites

- PNG/JPEG/WebP até 5 MB na seleção; imagem normalizada no navegador para até 256 KB. SVG e URLs arbitrárias não são aceitos como arquivos de marca.
- Versão inicial guarda imagens raster em registros privados de banco por empresa, com MIME, limite de bytes e assinatura de arquivo conferidos no servidor. Não requer bucket público, chave privilegiada no cliente ou Edge Function.
- Acesso direto às cinco tabelas é revogado e todas têm RLS. Escritas e leituras são feitas por funções específicas autorizadas por empresa e perfil.
- O público só recebe configuração e imagens da versão publicada, filtradas pelos recursos do plano; não recebe rascunhos, histórico, permissões ou imagens de outras empresas.
- Remover uma imagem do rascunho remove sua associação, preservando as versões históricas. Não há exclusão física automática de imagens nesta entrega.
- Limite inicial de 500 imagens por empresa; histórico apresenta as 20 últimas versões e eventos. Registros históricos continuam preservados no banco. Limpeza/retencão física precisa de política administrativa antes de expansão em volume.
- A marca publicada é consultada com cache curto e atualizada após publicação na sessão, nova consulta ou retorno à janela quando o cache estiver vencido. Não há polling contínuo de imagens.
- Publicações e alterações de acesso verificam revisão e serializam mudanças por empresa. Operações repetidas com a revisão antiga são rejeitadas; o usuário deve atualizar para conferir o resultado antes de reenviar.

## Limites de escopo

Não há marketplace. O campo de domínio próprio é uma liberação preparada para a etapa APP; não configura DNS nem ativa domínio nesta entrega. Ícone personalizado ainda não significa PWA ou aplicativo de loja. Recuperação de senha continua usando a rota global previamente autorizada no Supabase; identidade de remetente/templates de e-mail não foi alterada.

Nome de exibição e contatos de apresentação não alteram razão/nome cadastral, identificador público, cadastro financeiro ou login de usuários. A página pública continua condicionada à configuração existente; a entrada da equipe por slug expõe apenas a marca publicada de uma empresa ativa.

## Validação

Testes de componentes cobrem rascunho sem publicação, publicação da versão salva, conflitos, restrições de plano/perfil, ausência do complemento SQL, limpeza de identidade/favicon e entrada por vínculo. Testes PostgreSQL usam fixtures efêmeras de duas empresas e múltiplos perfis, incluindo chamadas diretas de API, imagens e versões de outra empresa, downgrade de recursos, restauração, permissões de tabelas/helpers, repetição do SQL e o verificador SQL 11.

A homologação visual e o envio real de imagens precisam ser conferidos na versão publicada. O ambiente desta sessão segue sem permitir servidor local/Chrome headless. A validação visual anterior foi confirmada pelo usuário; isso não homologa automaticamente os novos formulários deste pacote.

## Acompanhamento

Os pacotes visuais foram confirmados pelo usuário e os dois cards principais foram marcados como shipped. O pacote white label foi iniciado no ClickUp. A conexão ClickUp atingiu o limite diário de 100 chamadas durante as atualizações de subtarefas; a atualização final deste pacote e parte das subtarefas visuais ficou pendente. Não foram criadas tarefas duplicadas.

Resultados desta entrega: build e TypeScript passaram; 54 testes da aplicação e 57 verificações de banco em fixtures locais passaram. Lint sem erros, com avisos de Fast Refresh. Esses resultados não afirmam que o SQL já foi aplicado no projeto hospedado.
