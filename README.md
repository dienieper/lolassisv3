# LoL Build Assistant 0.3.2

## Correção desta versão
- Corrigida a atualização de uma página de runas existente: o LCU recebe diretamente o objeto da página.
- Após salvar, o aplicativo seleciona explicitamente a página como atual e consulta o cliente para confirmar a ativação.
- Se o cliente não confirmar a ativação, o aplicativo retorna uma mensagem de falha em vez de informar sucesso.
- Se o limite de páginas for atingido, o app permite escolher explicitamente uma página editável para substituir.

## Executar no Windows
1 clone o projeto
2. Abra o terminal dentro da pasta do projeto.
3. Execute `npm install`.
4. Para testar: `npm run dev`.
5. Para gerar o instalador: `npm run dist`.


## Observações
A integração usa a API local não oficial do cliente Riot (LCU), que pode mudar conforme atualizações do League of Legends. A correção do fluxo de runas foi validada por sintaxe, mas precisa ser testada com o cliente LoL aberto para confirmar a criação/ativação na sua conta.

As builds, runas e fragmentos são consultados em uma fonte de dados da comunidade por campeão e rota (região global, Esmeralda+). As rotas Top, Jungle, Mid, ADC e Support são traduzidas para as posições usadas pela fonte. A consulta precisa de conexão com a internet; alterações na página ou no formato dos dados podem exigir atualização do aplicativo.

## Para visualizar o projeto:
https://dienieper.github.io/lolassisv3/

## Publicar a busca web
A busca de builds no navegador usa a API em `api/builds.js`, hospedada na Vercel. O app desktop continua consultando a fonte diretamente.

1. Importe este repositório na Vercel e mantenha a raiz do projeto como `.`. A configuração `vercel.json` publica o site e a API.
2. Depois do primeiro deploy, copie o domínio da Vercel.
3. No GitHub, abra **Settings → Secrets and variables → Actions → Variables** e crie a variável `VITE_BUILD_API_URL` com o valor `https://SEU-DOMINIO.vercel.app/api/builds`.
4. Execute novamente o workflow **Deploy to GitHub Pages** em **Actions**.

O endereço da Vercel é público e não deve conter tokens ou senhas.
