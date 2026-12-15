# Time em Campo

Plataforma SaaS em português para auxiliar gestores na geração e administração de escalas de trabalho.

## Desenvolvimento

1. Use Node.js 24: `nvm use`.
2. Copie `.env.example` para `.env` e preencha as variáveis do Neon e do administrador.
3. Instale as dependências: `npm install`.
4. Gere o Prisma Client: `npm run db:generate`.
5. Implante as migrations: `npm run db:deploy`.
6. Crie o administrador inicial: `npm run db:seed`.
7. Inicie o servidor: `npm run dev`.

## Validação

- `npm run lint`
- `npm test`
- `npm run build`

## Banco de dados

O projeto usa PostgreSQL no Neon, Prisma 7 e migrations versionadas em `prisma/migrations`.
O `npm run build` gera novamente o Prisma Client antes de compilar; configure `DATABASE_URL_UNPOOLED` também no ambiente de build do Vercel.

## Uso como visitante

- Informe os dias em que o estabelecimento abre, os horários gerais ou por dia e o fluxo por dia da semana, semana do calendário e mês. Campos de fluxo podem ficar como “Não informado”.
- A escala mostra se há pelo menos um funcionário em cada dia aberto. As propostas de contratação, freelancer, fechamento de dia de baixo fluxo ou abertura adicional só aparecem após uma simulação confirmar que funcionam. Clique na proposta para gerar imediatamente a escala de teste; a confirmação fica bloqueada enquanto houver falta.
- É possível cadastrar funcionários individualmente ou informar apenas a quantidade e a carga horária semanal. Funcionários sem idade informada não recebem turno noturno.
- A escala garante ao menos um domingo de folga mensal por funcionário. Para contas com escala no mês anterior, o gestor pode manter o padrão de folgas ou refazê-lo.
- Cadastre funcionários individualmente ou importe o modelo CSV; a importação mostra erros por linha e só adiciona os registros após confirmação.
- O servidor valida os dados e gera uma prévia mensal. A prévia não consome cota; a confirmação sim.
- Visitantes têm até 3 confirmações por 365 dias. Os registros de uso pseudonimizados são mantidos para aplicar essa cota; dados de empresa e funcionários não são persistidos até o cadastro.
- Ao criar conta, a empresa e o quadro de funcionários são salvos, e as gerações anônimas recentes são associadas à empresa. A conta FREE libera uma geração adicional uma única vez, além da cota de 3 por 365 dias.
- As rotas de visitante limitam o corpo a aproximadamente 2 MB e aplicam limite de requisições. A identificação usa cookie assinado e hashes com `JWT_SECRET`; o IP bruto não é persistido.
- Visitantes não podem salvar escalas ou consultar histórico. O cadastro inicia uma sessão de 7 dias com cookie assinado; o login volta a validar e-mail e senha, sem expor o hash.
- Gestores cadastrados podem confirmar e salvar escalas. A gravação dos itens, a cota e a versão mensal são realizadas em uma transação.
- O calendário e o histórico são consultados sempre com filtro pela empresa da sessão; as datas civis são armazenadas como `DATE` e o status considera o fuso da empresa.
