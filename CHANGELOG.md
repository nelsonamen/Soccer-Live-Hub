# Changelog

<!-- The release workflow copies each version into GitHub and Home Assistant.
     Use the two language sections below for new releases. -->

## v5.2.1

<details>
<summary><strong>Português (Portugal)</strong></summary>

- **Instalação do cartão** — O Hub regista o módulo JavaScript nos recursos do painel antes de consultar a ESPN. Nos painéis com recursos geridos em YAML, continua a carregar o cartão sem alterar os ficheiros.
- **Recursos existentes** — O Hub reutiliza o módulo adicionado à mão e só atualiza ou remove a entrada que criou. As equipas e os cartões existentes mantêm-se.
- **Depois de instalar** — Recarrega a página ou fecha por completo e volta a abrir a aplicação Home Assistant. No painel, escolhe **Editar painel → Adicionar cartão → Soccer Live Hub**.

</details>

<details>
<summary><strong>English</strong></summary>

- **Card installation** — The Hub registers the JavaScript module in dashboard resources before contacting ESPN. If you manage resources in YAML, the card loads without changing your files.
- **Existing resources** — The Hub reuses a manually added module and only updates or removes the entry it created. Your teams and existing cards stay in place.
- **After installation** — Reload the page or fully close and reopen the Home Assistant app. Select **Edit dashboard → Add card → Soccer Live Hub**.

</details>

## v5.2.0

<details>
<summary><strong>Português (Portugal)</strong></summary>

- **Próximo jogo** — A hora e a data aparecem entre os emblemas. Em direto, vês o resultado e o minuto de jogo. Ao intervalo, aparece apenas o texto **INTERVALO** sobre fundo amarelo. Toca em qualquer ponto do cartão para abrires os detalhes.
- **Detalhes do jogo** — Antes e durante o jogo, a posição e os pontos aparecem por baixo do nome de cada equipa quando há dados de classificação.
- **Canais de TV** — Removemos os canais do cartão e as opções de TV do editor. Os sensores do Hub deixam de incluir o campo `broadcasts` nos dados dos jogos. Se usas este campo em modelos ou automatizações, revê essas referências.
- **Cartões existentes** — O cartão ignora as antigas opções de TV. Ao guardares uma alteração no editor, essas opções são removidas. As equipas, as competições e os limites de jogos mantêm-se.

</details>

<details>
<summary><strong>English</strong></summary>

- **Next match** — The kickoff time and date appear between the team badges. During a live match, you see the score and match minute. At half-time, a yellow **HALFTIME** label replaces the minute and live indicator. Tap anywhere on the fixture to open its details.
- **Match details** — Before and during the match, each team’s position and points appear below its name when standings are available.
- **TV channels** — We removed TV channels from the card and TV settings from the editor. Hub sensors now omit the `broadcasts` field from match data. If your templates or automations use this field, review those references.
- **Existing cards** — The card ignores old TV settings and removes them when you save a change in the editor. Your teams, competitions and match limits stay the same.

</details>

## v5.1.1

<details>
<summary><strong>Português (Portugal)</strong></summary>

- **Primeira configuração** — O ecrã de boas-vindas sugere **Adicionar a primeira equipa** e explica como o Hub encontra as competições na ESPN. Podes também acompanhar apenas uma competição ou introduzir o ID da equipa. Nada vem pré-selecionado.
- **Cartão no painel** — Ao concluir a configuração, vês como adicionar o cartão ao painel.
- **Se já usas o Hub** — Manténs as tuas escolhas e o menu da roda dentada. Não precisas de repetir a configuração.

</details>

<details>
<summary><strong>English</strong></summary>

- **First setup** — The welcome screen suggests **Add your first team** and explains how the Hub finds competitions on ESPN. You can also follow just a competition or enter a team ID. Nothing is preselected.
- **Dashboard card** — When setup finishes, you’ll see how to add the card to your dashboard.
- **Already using the Hub?** Your selections and the settings menu stay the same. You don’t need to repeat setup.

</details>

## v5.1.0

<details>
<summary><strong>Português (Portugal)</strong></summary>

- **Equipas** — Pesquisa um clube ou uma seleção pelo nome na ESPN. Também podes escolher um clube por região e país, procurar uma seleção por região ou encontrar uma equipa pela competição em que participa.
- **Competições** — Pesquisa por nome ou código da ESPN, com ou sem acentos. Por exemplo, procura «Liga dos Campeões», «Champions League» ou `uefa.champions`. Também podes escolher um país ou uma confederação, consultar as provas internacionais ou abrir a lista completa.
- **Listas regionais** — As listas dão prioridade às principais ligas e dependem da cobertura da ESPN. Se não encontrares a tua equipa, usa a pesquisa, a escolha por competição ou o ID da ESPN.
- **Após a atualização** — As tuas equipas, sensores e cartões mantêm-se. Cada equipa conserva a configuração que escolheste, seja a descoberta automática de competições ou a seleção manual.

</details>

<details>
<summary><strong>English</strong></summary>

- **Teams** — Search ESPN for a club or national team by name. You can also browse clubs by region and country, browse national teams by region or find a team through a competition it plays in.
- **Competitions** — Search by name or ESPN code, with or without accents. For example, try “Champions League”, “Liga dos Campeões” or `uefa.champions`. You can also browse by country or confederation, explore international competitions or open the full list.
- **Regional lists** — The lists prioritise the main leagues and depend on ESPN coverage. If your team is missing, use the search, find it by competition or enter its ESPN ID.
- **After updating** — Your teams, sensors and cards stay in place. Each team keeps your choice of automatic competition discovery or manual selection.

</details>

## v5.0.0

<details>
<summary><strong>Português (Portugal)</strong></summary>

- **Editor por equipas** — Os cartões novos começam com todas as equipas do Hub. Escolhe as que queres apresentar, ordena as equipas e as competições e ajusta as opções de Jogos e Classificação.
- **Sincronização** — As provas, classificações e eliminatórias acompanham os dados da integração. Vários cartões partilham os mesmos sensores. As cores e os emblemas usam os dados que o Hub já recebe da ESPN.
- **Aparência** — Escolhe a cor do tema, a cor da equipa ativa ou uma cor HEX para a linha superior. Também podes ocultá-la.
- **Compatibilidade** — Os cartões anteriores abrem por separadores, incluindo os que usavam a vista em pilha. As preferências específicas de cada prova mantêm-se até alterares a respetiva opção para a equipa.

</details>

<details>
<summary><strong>English</strong></summary>

- **Team editor** — New cards start with all Hub teams. Choose which teams to show, reorder teams and competitions, and adjust Matches and Standings for each team.
- **Sync** — Competitions, tables and knockout rounds follow the integration. Multiple cards share the same sensors. Team colours and logos come from ESPN data the Hub already receives.
- **Appearance** — Use the theme colour, active team colour or a custom HEX colour for the top line, or hide it.
- **Compatibility** — Existing cards open in tabs, including cards that previously used a stacked layout. Competition-specific settings are retained until you change the corresponding option for the team.

</details>

## v4.3.0

<details>
<summary><strong>Português (Portugal)</strong></summary>

O Soccer Live Hub reúne a integração e o cartão do Home Assistant numa única instalação pelo HACS. Os dados vêm da ESPN, sem necessidade de chave de API.

- **Equipas e competições** — Segue clubes, seleções, ligas ou taças. Em **Configurar → Gerir competições por equipa**, podes manter a descoberta automática ou escolher apenas as provas que queres acompanhar.
- **Jogos** — Acompanha resultados em direto e consulta o calendário. Abre a ficha de um jogo para veres os alinhamentos, eventos e estatísticas disponíveis.
- **Classificação** — Consulta tabelas, grupos e eliminatórias. Seleciona uma equipa para veres a forma recente e os próximos jogos.
- **Cartão** — Usa o editor visual para organizar os módulos por separadores ou em pilha. O cartão acompanha o idioma do Home Assistant, com suporte para português de Portugal e inglês.

</details>

<details>
<summary><strong>English</strong></summary>

Soccer Live Hub includes the Home Assistant integration and dashboard card in one HACS installation. ESPN supplies the data without requiring an API key.

- **Teams and competitions** — Follow clubs, national teams, leagues or cups. Under **Configure → Manage competitions by team**, keep automatic discovery on or choose the competitions you want to follow.
- **Matches** — Follow live scores and browse the calendar. Open a match to see available lineups, events and statistics.
- **Standings** — Browse tables, groups and knockout rounds. Select a team to see its recent form and upcoming fixtures.
- **Card** — Use the visual editor to arrange modules in tabs or a stack. The card follows your Home Assistant language and supports English and European Portuguese.

</details>
