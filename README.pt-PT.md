<img src="icon.png" align="right" width="100" alt="Soccer Live Hub">

# Soccer Live Hub

[English](README.md) · **Português (Portugal)**

[![Versão mais recente](https://img.shields.io/github/v/release/nelsonamen/Soccer-Live-Hub?label=Vers%C3%A3o&color=168447)](https://github.com/nelsonamen/Soccer-Live-Hub/releases/latest)
[![Home Assistant 2026.6 ou posterior](https://img.shields.io/badge/Home%20Assistant-2026.6%2B-049cdb?logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)

Acompanha os resultados em direto, os próximos jogos e as classificações da ESPN no Home Assistant. A integração e o cartão instalam-se em conjunto. Não precisas de uma chave de API.

O Hub gere as equipas, as competições e os dados partilhados. O cartão define o que aparece em cada painel. A cobertura da ESPN varia conforme a prova e a fase.

**Requisitos** — Home Assistant 2026.6 ou posterior, HACS (Marketplace) e acesso à Internet para consultar a ESPN. A integração regista o cartão automaticamente.

## Instalação

1. **Instala o Soccer Live Hub.** Usa o **Marketplace** no Home Assistant 2026.11 ou posterior, ou o HACS nas versões anteriores. O Marketplace abre normalmente a configuração após a primeira instalação. Reinicia o Home Assistant se te for pedido.

   [![Abrir o Soccer Live Hub no Marketplace do Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=nelsonamen&repository=Soccer-Live-Hub&category=integration)

2. **Escolhe o que acompanhar.** Seleciona **Adicionar a primeira equipa** para procurar um clube ou uma seleção. O Hub identifica automaticamente as competições da equipa na ESPN. Também podes selecionar **Seguir uma competição** sem adicionar uma equipa ou escolher **Usar ID da equipa na ESPN**. Nada vem pré-selecionado.

   Se fechaste a configuração, usa o botão abaixo ou acede a **Definições → Dispositivos e serviços → Adicionar integração → Soccer Live Hub**.

   [![Adicionar o Soccer Live Hub ao Home Assistant](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=soccer_live_hub)

3. **Adiciona o cartão.** Atualiza a página, edita o painel e escolhe **Adicionar cartão → Soccer Live Hub**.

## Encontrar uma equipa ou competição

Após a configuração inicial, abre **Configurar** (a roda dentada) no Soccer Live Hub. Nos menus **Equipa** e **Competição** podes adicionar mais equipas e provas.

- **Equipa → Pesquisar equipa** procura um clube ou uma seleção pelo nome na ESPN. Confirma a equipa na lista de resultados. Equipas com o mesmo nome aparecem com uma indicação adicional.
- **Equipa → Clubes → Europa → Portugal** mostra os clubes da Primeira Liga. Para outras equipas, usa a pesquisa ou **Escolher equipa por competição**.
- **Equipa → Seleções nacionais → Europa** permite distinguir a seleção masculina da feminina. As listas regionais dependem das provas que a ESPN disponibiliza.
- **Competição** permite pesquisar por nome ou código da ESPN, navegar por região ou abrir **Todas as competições**. Em **Europa**, escolhe **Portugal** para as provas nacionais ou **UEFA** para as europeias.

A pesquisa de competições usa o catálogo do Hub e aceita nomes sem acentos. Por exemplo, experimenta **Liga dos Campeoes**, **Champions League** ou o código exato da ESPN `uefa.champions`.

A pesquisa de equipas envia o nome à ESPN quando carregas em **Pesquisar**. Para voltar atrás, deixa a pesquisa em branco ou escolhe **Voltar** na lista.

## Competições por equipa

Por predefinição, o Soccer Live Hub acompanha todas as competições que a ESPN disponibiliza para a tua equipa. Para escolheres quais queres seguir, abre **Soccer Live Hub → Configurar → Gerir competições por equipa**.

Por exemplo, escolhe **Portugal**, desativa o **Modo automático**, marca apenas **Liga das Nações** e guarda. As novas competições ficam por selecionar.

## Configurar cada cartão

Um cartão novo começa com todas as equipas do Hub. Em **Equipas do cartão**, usa as setas para mudar a ordem e o caixote do lixo para retirar uma equipa deste cartão. **Adicionar equipa** só mostra as equipas do Hub que ainda não estão no cartão.

Expande uma equipa para acederes aos três separadores.

| Separador | O que podes alterar |
| --- | --- |
| **Jogos** | Mostrar ou ocultar jogos e escolher quantos jogos anteriores e próximos apresentar. Cada lista permite escolher entre 0 e 5 jogos, com 5 por predefinição. |
| **Classificação** | Destacar a tua equipa, ver a forma recente e mostrar os golos por equipa. Podes escolher um grupo quando a prova tem vários. |
| **Competições** | Ordenar as provas fornecidas pelo Hub. A classificação e as eliminatórias aparecem automaticamente quando há dados. |

Abre **Configurações gerais** para definires o título, o subtítulo, a aparência do Home Assistant, clara ou escura, e os logótipos na navegação. Em **Cor da linha superior**, escolhe a cor do tema, a cor da equipa ativa ou uma cor HEX como `#008ABD`. Também podes ocultar a linha. Se a ESPN não fornecer uma cor válida para a equipa, a linha usa a cor do tema. Os resultados, os botões e as tabelas mantêm as suas cores.

## Um Hub, cartões independentes

Podes ter um cartão com o FC Porto e Portugal no painel da sala e outro só com Portugal no telemóvel. Cada um mantém a sua ordem, preferências e cores. Ambos usam os mesmos sensores.

- **Ao adicionares uma equipa no Hub**, ela fica disponível em **Adicionar equipa** nos cartões existentes.
- **Ao removeres uma equipa no Hub**, ela desaparece de todos os cartões. Se a retirares no editor, só alteras esse cartão.
- **Ao mudares as competições no Hub**, os separadores acompanham a alteração. As falhas temporárias mantêm as escolhas guardadas. O estado junto à lista de equipas indica quando faltam alguns ou todos os dados.

## No painel

Em **Próximo jogo**, a hora aparece entre os emblemas, no fuso horário do Home Assistant. Por baixo vês **Hoje**, **Amanhã** ou o dia da semana e a data. Em direto, vês o resultado e o minuto de jogo. Ao intervalo, o minuto dá lugar à palavra **INTERVALO** sobre fundo amarelo.

Toca em qualquer ponto do cartão do jogo para abrires os **Detalhes do jogo**. Quando há dados de classificação, a posição e os pontos aparecem por baixo do nome de cada equipa. Também podes consultar os alinhamentos, eventos e estatísticas disponíveis.

Abre o calendário para consultares os jogos da competição. Na classificação, toca numa equipa para veres a forma recente e os próximos jogos.

<p align="center">
  <img src="docs/images/matches-pt-PT.png" width="300" alt="Resultados do FC Porto, próximo adversário, hora de início e jogos seguintes">
  <img src="docs/images/standings-pt-PT.png" width="300" alt="Classificação da Primeira Liga com o FC Porto em destaque e a forma recente de cada equipa">
</p>

<p align="center">
  <img src="docs/images/editor-pt-PT.png" width="400" alt="Editor com configurações gerais, cor automática da equipa, emblemas, botões de ordenação e remoção, separadores Jogos, Classificação e Competições e botão Adicionar equipa">
</p>

As capturas usam uma amostra guardada de dados da ESPN. O cartão acompanha o idioma do Home Assistant em português de Portugal e inglês. Usa o inglês como idioma de reserva.

## Cartões existentes

O cartão lê automaticamente as configurações anteriores por módulos. A navegação passa a usar separadores, incluindo nos cartões que estavam em pilha. Se tinhas preferências diferentes por competição, estas mantêm-se. Ao alterares uma opção da equipa, só essa opção passa a ser comum a todas as provas. A nova configuração é guardada quando gravas uma alteração no editor visual. Abrir o painel não reescreve a configuração.

[Exemplos YAML](CARDS.yaml) · [Notas de atualização](CHANGELOG.md) · [Comunicar um problema](https://github.com/nelsonamen/Soccer-Live-Hub/issues) · [Créditos](NOTICE.md) · [GPL-3.0](LICENSE) · [Oferece-me um café](https://www.buymeacoffee.com/nelsonamen)
