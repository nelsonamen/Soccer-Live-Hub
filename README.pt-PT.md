# Soccer Live Hub

[English](README.md) · **Português (Portugal)**

[![Versão mais recente](https://img.shields.io/github/v/release/nelsonamen/Soccer-Live-Hub?label=Vers%C3%A3o&color=168447)](https://github.com/nelsonamen/Soccer-Live-Hub/releases/latest)
[![Home Assistant 2026.6 ou posterior](https://img.shields.io/badge/Home%20Assistant-2026.6%2B-049cdb?logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)

Acompanha os resultados em direto, os próximos jogos e as classificações da ESPN no Home Assistant. A integração e o cartão instalam-se em conjunto. Não precisas de uma chave de API.

## Instalação

1. **Instala pelo HACS (Marketplace).** Descarrega o **Soccer Live Hub** e reinicia o Home Assistant.

   [![Abrir o Soccer Live Hub no Marketplace do Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=nelsonamen&repository=Soccer-Live-Hub&category=integration)

2. **Adiciona a integração.** Escolhe **Equipa** para acompanhar um clube ou uma seleção, ou **Competição** para seguir uma liga ou taça.

   [![Adicionar o Soccer Live Hub ao Home Assistant](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=soccer_live_hub)

3. **Adiciona o cartão.** Atualiza a página, edita o painel e escolhe **Adicionar cartão → Soccer Live Hub**.

## Competições por equipa

Por predefinição, o Soccer Live Hub acompanha todas as competições que a ESPN disponibiliza para a tua equipa. Para escolheres quais queres seguir, abre **Soccer Live Hub → Configurar → Gerir competições por equipa**.

Por exemplo, escolhe **Portugal**, desativa o **Modo automático**, marca apenas **Liga das Nações** e guarda. As novas competições ficam por selecionar.

## No teu painel

- **Jogos** — Toca num jogo para veres os alinhamentos, os eventos e as estatísticas disponíveis.
- **Classificação** — Consulta tabelas, grupos e eliminatórias. Toca numa equipa para veres a forma recente e os próximos jogos.

No editor visual, podes organizar os módulos por separadores ou em pilha. O cartão está disponível em português de Portugal e inglês.

<p align="center">
  <img src="https://raw.githubusercontent.com/nelsonamen/Soccer-Live-Hub/main/images/card-preview-pt-PT.png" width="320" alt="Exemplo do cartão de Portugal com a Liga das Nações selecionada, os resultados recentes e o próximo jogo">
</p>

[Exemplos YAML](CARDS.yaml) · [Notas de atualização](CHANGELOG.md) · [Comunicar um problema](https://github.com/nelsonamen/Soccer-Live-Hub/issues) · [Créditos](NOTICE.md) · [GPL-3.0](LICENSE) · [Oferece-me um café](https://www.buymeacoffee.com/nelsonamen)
