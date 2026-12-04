# Entrega visual v0.6 — padrão Figma e base de temas

## Entrega implementada

- Padrão visual marfim, creme, carvão e bordô da referência Figma, adaptado ao painel web existente.
- Source Serif 4 nos títulos e Archivo nos textos/controles, com carregamento assíncrono e alternativas locais.
- Superfícies planas, cards de 16px, controles de 14px, bordas finas, foco visível e ações de toque de pelo menos 44px nos controles compartilhados revisados.
- Menu do salão, ADMIN e acessos preservam contextos próprios. Seletor de empresa se adapta a larguras menores; sidebar tem rolagem independente.
- Campos, botões, abas, janelas, cartões, mensagens e estados vazios compartilhados atualizados. Páginas existentes e prévias herdam o novo sistema.
- Ações recorrentes de edição, histórico, paginação, salvar e cancelar usam ícones com nomes acessíveis. Ações principais de criação mantêm texto quando necessário.
- Cores semânticas de erro, atenção e sucesso são independentes da cor comercial.
- Favicon e marca padrão atualizados para a nova paleta.

## Preparação para white label

`brand-theme.ts` valida configuração vinculada à empresa ativa e descarta dados de outra empresa. Aceita apenas campos previstos, cores hexadecimais com contraste suficiente e fontes de uma seleção controlada. Não aceita CSS arbitrário.

`BrandThemeScope` mantém o tema no contexto do estabelecimento, sem alterar documentElement ou persistir no navegador. Os diálogos, menus, popovers, tooltips e seletores portados recebem o tema pelo contexto React. Trocar de empresa desmonta o escopo e seus formulários. O ADMIN usa o padrão da plataforma.

Essa estrutura é uma base de código, ainda sem cadastro de marcas por empresa no servidor. Uploads, autorização por plano, rascunhos, publicação, versões, entrada por domínio e apps próprios continuam no pacote WL/APP. Não há controles que simulem persistência desses recursos.

## Referência e adaptação

Figma: https://www.figma.com/design/NNnr2XFofR17MrvqnsgnHT/AI-Barber-Booking---Style-Advisor

O contexto de design e a captura da tela de descoberta foram consultados. A linguagem visual foi adaptada ao produto de gestão por estabelecimento. Não foi copiada a jornada de marketplace, o scan facial, a barra de sistema do telefone ou avaliações e imagens de empresas fictícias. As prévias existentes continuam identificadas como fictícias.

## Validação e limites

- Build de cliente e servidor passou.
- TypeScript passou.
- 41 testes da aplicação passaram, incluindo 5 novos testes de tema: dados de outra empresa, rejeição de CSS/cores ilegíveis, proteção de cores semânticas, herança e limpeza de tema em diálogo portado, nome acessível de ação por ícone.
- Lint sem erros; avisos de Fast Refresh em módulos compartilhados.
- Foi tentado iniciar o servidor local e executar Chrome headless: o ambiente bloqueou a porta local (EPERM) e a execução do navegador. Não há capturas da implementação nem homologação visual desktop/mobile nesta entrega.
- Os testes não comprovam entrega das fontes pela rede, aparência final no navegador publicado ou homologação autenticada de produção.

## Ativação e sequência

1. Atualizar a publicação no Lovable a partir da branch conectada. Nenhum SQL novo nesta entrega visual.
2. Conferir login genérico e ADMIN, recuperação, todos os cadastros, configurações, agenda/fila, página pública e prévias em desktop/mobile.
3. Homologar visualmente formulários e janelas, teclado, contraste, seleção de empresa e recarga. Conferir versões com fontes remotas carregadas e bloqueadas.
4. Seguir para persistência/ADMIN de marca e conclusão da operação, conforme dependências do ClickUp. Ativação dos SQLs anteriores e testes reais entre empresas continuam separados.
