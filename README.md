# LoL Build Assistant 0.3.2

## Correção desta versão
- Corrigida a atualização de uma página de runas existente: o LCU recebe diretamente o objeto da página.
- Após salvar, o aplicativo seleciona explicitamente a página como atual e consulta o cliente para confirmar a ativação.
- Se o cliente não confirmar a ativação, o aplicativo retorna uma mensagem de falha em vez de informar sucesso.
- Se o limite de páginas for atingido, o app permite escolher explicitamente uma página editável para substituir.

## Executar no Windows
1. Instale Node.js LTS.
2. Extraia o ZIP.
3. Abra o terminal dentro da pasta do projeto.
4. Execute `npm install`.
5. Para testar: `npm run dev`.
6. Para gerar o instalador: `npm run dist`.
7. O instalador ficará em `release/`.

## Observações
A integração usa a API local não oficial do cliente Riot (LCU), que pode mudar conforme atualizações do League of Legends. A correção do fluxo de runas foi validada por sintaxe, mas precisa ser testada com o cliente LoL aberto para confirmar a criação/ativação na sua conta.

As builds, runas e fragmentos são consultados em uma fonte de dados da comunidade por campeão e rota (região global, Esmeralda+). As rotas Top, Jungle, Mid, ADC e Support são traduzidas para as posições usadas pela fonte. A consulta precisa de conexão com a internet; alterações na página ou no formato dos dados podem exigir atualização do aplicativo.
