# Soccer Live Hub

## Colaboração

- Comunica com o utilizador em português de Portugal. Mantém o idioma dos ficheiros de documentação existentes e usa português europeu nas traduções PT.
- Começa por consultar `git status -sb` e as diferenças relevantes. Preserva alterações locais de outras sessões. Respeita pedidos de análise sem escrita, incluindo os ficheiros gerados por testes e compilações.
- Trabalha neste repositório. Só altera o Home Assistant com autorização expressa para a operação concreta. Uma autorização para publicar no GitHub não inclui instalar a versão, atualizar o HACS, recarregar integrações ou reiniciar serviços.
- Quando a tarefa incluir diagnóstico da instalação real, usa as ferramentas MCP do Home Assistant em modo de consulta. Usa o Spook para diagnósticos disponíveis. Não uses comandos de consola para contornar restrições. Não guardes credenciais, identificadores privados ou exportações da instalação no Git.

## Arquitetura e âmbito

- `src/soccer-live-hub.js` é a entrada do cartão Lovelace e do editor. O tipo principal é `custom:soccer-live-hub`. Preserva os nomes de compatibilidade e configurações existentes.
- Os dois módulos ativos são Jogos (`team`) e Classificação (`standings`). Mantém as vistas por separadores e em pilha. Preserva os alinhamentos, eventos, classificações por grupos, eliminatórias e calendário integrados. Os identificadores antigos são apenas para migração.
- Foram retirados módulos independentes de notícias, marcadores, contagem decrescente, calendário, competições da equipa, arquivo, clube, diagnóstico, várias equipas, ticker, centro de jogo, alinhamentos e cronologia, bem como opções de previsões, odds e lesões. Só os reintroduzas se o utilizador o pedir.
- A integração em `custom_components/soccer_live_hub` fornece os sensores da ESPN. `upstream` aponta para `rononline/soccerlive-card`. Avalia as alterações de origem individualmente e evita sincronizações integrais que recuperem módulos removidos.

## Dados e interface

- Para erros desportivos, começa pelos dados brutos disponíveis e identifica a camada responsável. Explica a causa e o plano de correção antes de editar. Quando faltarem dados reais, distingue as simulações dos resultados observados.
- Centraliza regras em `src/cards/shared-*.js` e `src/cards/Bracket/bracket-model.js`. Evita exceções por clube, seleção, jogo, grupo ou competição. Usa exemplos concretos nos testes.
- Prefere identificadores oficiais e intervalos da época. Separa edições, competições, play-offs e jogos de classificação. Nunca deduzas uma ronda pelo tamanho ou posição da lista.
- Respeita posições oficiais coerentes. Mantém a mesma interpretação dos desempates, resultados, prolongamentos e penáltis em todas as vistas. Distingue vencedores inferidos dos oficiais. Não inventes encontros, participantes ou marcadores.
- Confirma o contexto dos sensores e da cache. Mantém a configuração explícita do utilizador. Evita reconstruir componentes ou percorrer todos os estados sem necessidade.
- Usa `src/i18n.js` e os auxiliares de localização. Mantém o português europeu e o inglês, a navegação por teclado, o contraste e a legibilidade em ecrãs estreitos.

## Verificação e publicação

- A integração contínua usa Node.js 24. Usa `npm ci` numa instalação limpa. Para os testes visuais instala Chromium com `npx playwright install chromium` se necessário.
- Acrescenta testes de regressão. Executa `npm run build`, `npm test`, `npm run smoke:preview`, `npm run check:playwright-sync` e `npm run test:visual` para alterações funcionais. Confirma `git diff --check`. Reporta falhas ou verificações não realizadas.
- O Webpack gera `dist/soccer-live-hub.bundle.js`. Nunca edites o bundle à mão. Verifica a dimensão e mantém a documentação e os exemplos YAML coerentes com o editor.
- Só faças commits e publicações com autorização do utilizador. Confirma o destino `origin` em `nelsonamen/Soccer-Live-Hub` e o ramo `main`. Uma alteração a `package.json` enviada para `main` pode iniciar a publicação automática.
- Ao publicar uma versão, alinha `package.json`, `package-lock.json` e `CHANGELOG.md` antes de compilar. Acompanha os testes, a validação HACS e o workflow Auto Release. Confirma a tag, a versão pública e o SHA-256 do ficheiro publicado face ao bundle local.
