# Horários e bloqueios por profissional — v0.8

Entrega do item OPE-02: expediente semanal e ausências, isolados por estabelecimento. O módulo está em `/app/horarios`, no menu e no cartão do profissional. Mantém o tema publicado da empresa.

## Comportamento

- Proprietário e gestor editam o expediente de profissionais ativos. Recepção e profissionais consultam; profissionais inativos ficam disponíveis para consulta histórica.
- Cada dia aceita vários intervalos, permitindo manhã, almoço e tarde. Dia sem intervalos é folga. A cópia para dias úteis altera apenas o formulário até salvar.
- O fim pode ser `24:00`. Um turno que atravessa meia-noite precisa ser dividido em dois dias. O expediente se repete semanalmente; não há vigência por data nesta entrega.
- Bloqueios têm motivo e período. Dias inteiros incluem o último dia escolhido e terminam à meia-noite do dia seguinte. Datas e horas são convertidas no servidor usando o fuso do estabelecimento; horários ambíguos ou inexistentes em transições de horário de verão são recusados.
- A consulta de bloqueios aceita até 366 dias de diferença entre as datas e exibe até 200 registros. Bloqueios gerais já existentes aparecem como consulta; sua criação e edição não fazem parte deste formulário.
- Alterações que deixariam reservas ativas em andamento ou futuras fora do expediente são recusadas. O atendimento e o intervalo configurado precisam caber no mesmo período de trabalho. Bloqueios não podem sobrepor reservas ativas, seus intervalos ou outros bloqueios.
- Uma chamada ou atendimento da fila em andamento impede retirar o expediente atual ou bloqueá-lo. Esta entrega não calcula a duração futura da fila de espera.
- A revisão lida ao abrir é exigida ao salvar/remover. Outra alteração no mesmo profissional invalida a revisão; alterações de bloqueios gerais invalidam as revisões de toda a equipe. Não ocorre sobrescrita silenciosa.
- Gravações confirmadas pelo servidor geram histórico privado. Remoção de bloqueio mantém o registro de auditoria. O formulário evita duplo envio e reaproveita o ID do bloqueio ao tentar novamente.

A instalação não reescreve nem cancela reservas. Uma reserva legada ativa que não mude profissional, início ou fim pode continuar a receber alterações de status. Novas reservas ou remarcações passam pela proteção de expediente, bloqueios e conflitos no banco; é necessário configurar o expediente antes dessas operações. O botão de novo agendamento continua indisponível: operação completa da agenda e da fila pertence às próximas entregas.

## Ativação

1. Executar integralmente [12_horarios_e_bloqueios.sql](sql/12_horarios_e_bloqueios.sql) no SQL Editor do projeto usado pelo aplicativo, após a fundação existente. Não repetir os SQLs anteriores.
2. Executar [13_verificar_horarios.sql](sql/13_verificar_horarios.sql). As quatro colunas devem retornar `OK`.
3. No Lovable, aguardar a sincronização da branch principal e usar **Publish → Update**.
4. Entrar como gestor e acessar **Horários e bloqueios**. Configurar manhã/tarde de um profissional, salvar e recarregar. Criar um bloqueio em período livre, editá-lo e removê-lo; conferir o histórico.
5. Com uma reserva ativa de teste, tentar bloquear o período ou retirar seu expediente: deve ocorrer recusa e a reserva deve permanecer intacta. Conferir também acesso somente leitura e isolamento entre duas empresas.

O SQL verifica as colunas e a presença de RLS antes de instalar, preserva as políticas de consulta existentes e restringe a escrita às funções específicas. Remove apenas uma eventual restrição UNIQUE exatamente sobre profissional/dia (com ou sem empresa) para permitir múltiplos intervalos. Nenhum intervalo é apagado na instalação; as demais restrições permanecem. Se houver dependência incompatível, toda a transação falha para revisão.

O schema `gs_private` permanece fora da Data API. Revisões e auditoria têm RLS e acesso direto negado aos usuários. Bloqueios, expediente e reservas compartilham uma trava transacional por empresa. Mudanças privilegiadas em expediente/bloqueios também atualizam a revisão.

O projeto Supabase de produção não está acessível pela conexão desta sessão. Por isso a ativação hospedada e a publicação pública precisam das etapas acima. Sem o SQL, a tela informa a ativação pendente e não apresenta gravação como concluída.

## Verificação executada

- 65 testes de componente e regras de interface aprovados, incluindo cópia de expediente, validação antes do envio, versão/empresa/profissional enviados, conservação do rascunho em conflito, acesso somente leitura, bloqueio de duplo envio e edição no fuso da empresa.
- 73 verificações em PostgreSQL/PGlite com fixtures locais: instalação repetida, expansão do limite de um intervalo/dia, preservação dos IDs, permissões, empresas distintas, revisões obsoletas, almoço, buffer, reservas, bloqueios gerais, fila em andamento, meia-noite, fuso e transições de horário de verão, auditoria e diagnóstico SQL.
- TypeScript, build e lint verificados. Lint mantém os avisos preexistentes de Fast Refresh, sem erros.

As fixtures são isoladas; não acessam produção. Não houve validação visual em navegador nem teste com duas conexões PostgreSQL simultâneas nesta sessão. A ativação e os testes autenticados no projeto real continuam necessários.
