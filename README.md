# Gestor de Salão

Gestão para barbearias e salões, com autenticação por e-mail e senha e consultas ao Supabase.

## Acessos

- `/admin/login`: entrada exclusiva dos administradores da plataforma; exige permissão administrativa.
- `/login`: entrada dos gestores/equipes, sempre direcionada a `/app`, com login real, botão mostrar/ocultar senha e recuperação por e-mail com Supabase Auth. O papel administrativo é verificado por `gs_is_platform_admin`.
- `/redefinir-senha`: nova senha e confirmação após abrir o link recebido por e-mail.
- `/admin` e `/admin/empresas`: área restrita ao administrador da plataforma, listagem real e criação transacional por `gs_create_organization`.
- `/admin/marcas`: ADMIN de identidade por empresa, rascunho, publicação e recursos por plano (SQL 10).
- `/app/marca`: personalização pelo proprietário/gestor quando liberada.
- `/entrar/:slug`: login com marca publicada e verificação de vínculo com a empresa.
- `/app`: empresas ativas vinculadas ao usuário; troca explícita quando houver mais de um vínculo.
- `/app/clientes`: busca paginada, cadastro, edição e histórico básico para proprietário, gestor e recepção.
- `/app/profissionais` e `/app/servicos`: cadastro, edição, inativação e habilitações, restritos ao proprietário/gestor.
- `/app/configuracoes`: edição dos dados comerciais e das regras em formulários separados, restrita ao proprietário/gestor.
- `/app/agenda` e `/app/fila`: consulta dos registros da empresa selecionada, atualizada a cada 30 segundos.
- `/estabelecimento/:slug`: catálogo da função `gs_public_catalog`; depende de a página pública estar ativada no banco.
- `/aplicativos`, `/app/aplicativos` e `/estabelecimento/demo`: prévias identificadas com dados fictícios.

Os painéis reais não usam dados fictícios como fallback. Empresas sem registros mostram estados vazios; erros de consulta mostram opção de tentar novamente.

## Recuperação de senha

Em **Supabase → Authentication → URL Configuration**, configure:

- **Site URL**: `https://gestordesalao.lovable.app`
- **Redirect URLs**: `https://gestordesalao.lovable.app/redefinir-senha`

Adicione separadamente os endereços de desenvolvimento/preview se precisar recuperar senhas nesses ambientes. O envio usa `resetPasswordForEmail` com a origem atual e a rota `/redefinir-senha`. O usuário define e confirma a nova senha com `updateUser`; não são criadas senhas pelo administrador. Links inválidos/expirados permitem solicitar outro envio. A resposta ao envio não confirma se existe uma conta com aquele e-mail.

Os testes automatizados usam serviços simulados: não enviam e-mails e não alteram senhas reais. A entrega do e-mail e o fluxo completo precisam ser homologados com a configuração do projeto e a versão publicada.

## Cadastro de empresas

O administrador cadastra nome, slug, plano e e-mail de um gestor que já exista e esteja confirmado no Supabase Auth. A função cria a empresa, vínculo, configurações e assinatura em uma transação. O cadastro não cria usuários nem envia convites. Não há cobrança implementada.

Agenda e fila continuam somente leitura nesta etapa; reservas, chamadas e convites ainda precisam ser implementados.

## Ativação do pacote de cadastros

1. Revisar e aplicar [SQL 6 — cadastros](docs/sql/06_cadastros.sql), após os SQLs 1 e 2, no projeto Supabase correspondente. Os SQLs 1 e 2 não devem ser repetidos em uma instalação existente.
2. Usar [verificação de instalação](docs/sql/07_verificar_cadastros.sql) para conferir funções e permissões, sem alterar dados.
3. Publicar a versão atual no Lovable e homologar com usuários de duas empresas. O teste local não comprova a implantação na conta hospedada.

A conexão administrativa disponível durante esta entrega não tem permissão no projeto `hqluhoibwemluotgryur`. O SQL complementar foi preparado e testado localmente; não foi aplicado ao banco hospedado. Sem ele, a edição de dados/configurações usa os grants anteriores, mas os novos cadastros por RPC mostram erro de ativação em vez de simular sucesso.

O SQL 6 não muda a estrutura das tabelas nem libera escrita direta em `customers`: adiciona funções específicas de gravação, com autorização por empresa/papel, validação, comparação de versão e salvamento transacional das habilitações. Repetições com o mesmo ID e conteúdo não criam duplicatas. Nomes, telefone, preço e duração não alteram snapshots históricos. Inativação preserva registros referenciados.

O cadastro de profissional não cria nem altera seu usuário de login; contas e convites continuam separados. Identificador público e janela de chamada são editáveis após aplicar o SQL 8, preservando o isolamento por empresa. A janela aceita de 1 a 60 minutos. Alterar o identificador exige confirmação, pois muda o link público. Telefones compartilhados são permitidos após alerta na interface; não foi criada unicidade que impeça famílias de compartilharem um número.

Todos os formulários mantêm a versão lida ao abrir. Se outro operador alterar o registro, a gravação é rejeitada para reabrir com dados atuais. Trocar de empresa desmonta os formulários abertos.

## Edição completa das configurações

Proprietários (`owner`) e gestores (`manager`) editam três seções independentes: estabelecimento, modalidades e políticas comerciais/operacionais. Recepção e profissionais consultam sem editar. Cada formulário salva apenas seus campos e verifica a versão para impedir sobrescrita concorrente.

Os botões usam ícones com nome acessível e descrição: lápis para editar, disquete para salvar e X para cancelar. Durante o salvamento o botão apresenta um indicador de progresso.

Para liberar identificador público e tempo de resposta à chamada, aplicar [SQL 8](docs/sql/08_configuracoes_gestor.sql) e conferir [SQL 9](docs/sql/09_verificar_configuracoes.sql). O SQL 8 mantém as políticas RLS e os vínculos existentes, altera somente a regra fixa de cinco minutos reconhecida e permite a faixa de 1 a 60. Se encontrar uma regra diferente, aborta integralmente para revisão. Os demais campos continuam compatíveis com os grants anteriores. Não se alteram permissões de plano, assinatura, status ou membros.

A conexão disponível não inclui o projeto hospedado: este complemento precisa ser aplicado nele. A interface não simula sucesso se faltar permissão no banco. Testes de componente e de SQL com fixtures locais não comprovam a implantação no projeto real.

## Configuração e desenvolvimento

O `.env` contém apenas a URL e a chave **pública** do projeto. Pode ser sobrescrito por variáveis do ambiente de implantação ou por `.env.local`. Nunca usar `service_role`, senha ou chave secreta em uma variável `VITE_*`.

O banco precisa ter a estrutura, RLS e funções dos SQLs 1 e 2 já instaladas. O schema `gs_private` deve permanecer fora dos schemas expostos pela Data API. A autorização final de todas as consultas e do cadastro ocorre no banco via RLS/RPC; o guard de interface não substitui essas verificações.

```sh
npm install
npm run dev
```

Validação:

```sh
npx tsc --noEmit
npm run build
npm test
npm run lint
```

Os testes de componente cobrem gravação de cadastros, formatos de preço/telefone, falhas sem falso sucesso, telefone compartilhado, duplo envio, colunas permitidas, troca de empresa e erros sem fallback.

O teste local de PostgreSQL está em `scripts/test-cadastros.mjs`. Ele usa PGlite (`@electric-sql/pglite`), exige `GS_FOUNDATION_SQL_DIR` apontando para os SQLs 1 e 2 entregues e aceita módulos locais por `PGLITE_MODULE_PATH` / `PGLITE_BTREE_GIST_PATH`. As fixtures rodam em banco efêmero, nunca conectado à produção. Cobre papéis, duas empresas, reenvio, validação, versões obsoletas, atomicidade e preservação de vínculos ao inativar.

Esses testes Eles não substituem testes autenticados de isolamento entre duas empresas reais. A sessão não é acessada no servidor; conteúdo privado é carregado no navegador com o JWT do usuário, sem credenciais privilegiadas.

## Tipografia

O padrão visual usa Source Serif 4 nos títulos e Archivo nos textos/controles, carregadas por stylesheet do Google Fonts com `display=swap` e fontes alternativas locais. Paleta marfim, creme, carvão e bordô, superfícies planas e bordas finas. A configuração anterior com fontes Apple foi substituída por decisão de identidade visual.

A base de temas (`brand-theme.ts` e `BrandThemeScope`) valida cores/fontes permitidas e aplica estilos dentro da empresa selecionada. Diálogos e os demais portais compartilhados recebem o contexto. Ela não grava em `documentElement` ou `localStorage` e descarta configuração de outra empresa. O ADMIN e os acessos genéricos continuam no tema padrão.

O pacote white label conecta a base visual à persistência, envio de imagens, recursos por plano, liberação ao gestor, rascunho/publicação e histórico. Consulte a [entrega v0.7](docs/entrega-white-label-v0.7.md) e aplique os [SQLs 10](docs/sql/10_white_label.sql) e [11](docs/sql/11_verificar_white_label.sql) para ativar. Sem o complemento, o editor explica a ativação pendente e as telas existentes mantêm a identidade padrão. Domínio próprio e aplicativos seguem em etapa futura.

## Lovable

[Aplicação](https://gestordesalao.lovable.app) · [Editor](https://lovable.dev/projects/618b6f41-10b3-4d41-a902-8dd355b2fca4).

As alterações na branch conectada sincronizam com o editor. A versão pública depende da publicação pelo Lovable.

## Horários e bloqueios por profissional

O menu **Horários e bloqueios** permite configurar vários períodos de expediente por dia e ausências por intervalo ou dias inteiros. Gestores/proprietários editam; os demais perfis internos consultam. A operação usa o fuso da empresa e recusa alterações incompatíveis com reservas ativas, buffer ou atendimentos de fila em andamento.

Ativar com os [SQLs 12](docs/sql/12_horarios_e_bloqueios.sql) e [13](docs/sql/13_verificar_horarios.sql) e publicar a versão no Lovable. Consulte a [entrega v0.8](docs/entrega-horarios-v0.8.md) para regras, implantação e limites. A agenda operacional completa continua na próxima etapa.

O teste local `scripts/test-horarios.mjs` usa `@electric-sql/pglite`, com caminho opcional em `PGLITE_MODULE_PATH`. Cria somente fixtures efêmeras, sem conexão com o projeto hospedado.
